import { randomBytes } from 'node:crypto';
import type * as GrapheneTypes from 'graphene-pk11';
import { ecdsaRawToDer, ecPointToSpkiPem } from './ecdsa-encoding.js';

/**
 * Transfer-confirmation signing key kept in a PKCS#11 token (SoftHSM2 in the API container, B-28 / SR-10).
 *
 * The private key is generated inside the token as sensitive and non-extractable, so its value never
 * reaches this process: the API only holds a handle, passes a SHA-256 digest in and gets the signature
 * back. A hardware HSM is used through the same interface by pointing PKCS11_MODULE_PATH at its library.
 */

type Graphene = typeof GrapheneTypes;

export interface Pkcs11Config {
  /** Path to the PKCS#11 library, e.g. /usr/lib/softhsm/libsofthsm2.so. */
  modulePath: string;
  tokenLabel: string;
  /** User PIN of the token (never logged). */
  pin: string;
  keyLabel: string;
}

/** Attributes of the private key that prove it cannot leave the token. */
export interface PrivateKeyProtection {
  sensitive: boolean;
  extractable: boolean;
  alwaysSensitive: boolean;
  neverExtractable: boolean;
}

export const DEFAULT_TOKEN_LABEL = 'sbank-signing';
export const DEFAULT_KEY_LABEL = 'sbank-transfer-signing-p256';

/** Reads the PKCS#11 settings; returns null when PKCS11_MODULE_PATH is not set (software-key mode). */
export function pkcs11ConfigFromEnv(env: NodeJS.ProcessEnv = process.env): Pkcs11Config | null {
  const modulePath = env['PKCS11_MODULE_PATH']?.trim();
  if (!modulePath) return null;

  const pin = env['PKCS11_PIN'];
  if (!pin) {
    throw new Error('PKCS11_MODULE_PATH is set but PKCS11_PIN is missing');
  }

  return {
    modulePath,
    pin,
    tokenLabel: env['PKCS11_TOKEN_LABEL']?.trim() || DEFAULT_TOKEN_LABEL,
    keyLabel: env['PKCS11_KEY_LABEL']?.trim() || DEFAULT_KEY_LABEL,
  };
}

/**
 * PKCS#11 return values after which the session (not the key) is gone: closed by the token, token
 * re-inserted or reset, login state lost. Signing reopens the session once and retries.
 */
const SESSION_LOST_ERRORS = [
  'CKR_SESSION_HANDLE_INVALID',
  'CKR_SESSION_CLOSED',
  'CKR_USER_NOT_LOGGED_IN',
  'CKR_KEY_HANDLE_INVALID',
  'CKR_OBJECT_HANDLE_INVALID',
  'CKR_DEVICE_REMOVED',
  'CKR_TOKEN_NOT_PRESENT',
];

export function isSessionLostError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return SESSION_LOST_ERRORS.some((code) => message.includes(code));
}

export class Pkcs11SigningKey {
  /** How many times the session was reopened after it was lost (diagnostics, tests). */
  sessionReopens = 0;

  private constructor(
    private readonly graphene: Graphene,
    private readonly module: GrapheneTypes.Module,
    private readonly config: Pkcs11Config,
    private session: GrapheneTypes.Session,
    private privateKey: GrapheneTypes.PrivateKey,
    /** SPKI PEM read from the token's public key object. */
    readonly publicKeyPem: string,
    /** True when the key pair was generated during this start (first start on an empty token). */
    readonly generated: boolean,
  ) {}

  /**
   * Opens a session on the token, logs in as the user and finds the signing key; generates the key
   * pair inside the token when it does not exist yet. Refuses a key that could be exported.
   */
  static async open(config: Pkcs11Config): Promise<Pkcs11SigningKey> {
    const graphene = await loadGraphene();

    const module = graphene.Module.load(config.modulePath, 'PKCS11');
    module.initialize();

    let session: GrapheneTypes.Session | undefined;
    try {
      const slot = findSlot(module, config.tokenLabel);
      session = slot.open(graphene.SessionFlag.SERIAL_SESSION | graphene.SessionFlag.RW_SESSION);
      login(session, config.pin, graphene);

      let privateKey = findKey(
        graphene,
        session,
        graphene.ObjectClass.PRIVATE_KEY,
        config.keyLabel,
      )?.toType<GrapheneTypes.PrivateKey>();
      let publicKey = findKey(
        graphene,
        session,
        graphene.ObjectClass.PUBLIC_KEY,
        config.keyLabel,
      )?.toType<GrapheneTypes.PublicKey>();
      let generated = false;

      if (!privateKey || !publicKey) {
        if (privateKey || publicKey) {
          throw new Error(
            `Token holds only half of the key pair "${config.keyLabel}"; refusing to overwrite it`,
          );
        }
        const keys = generateKeyPair(graphene, session, config.keyLabel);
        privateKey = keys.privateKey;
        publicKey = keys.publicKey;
        generated = true;
      }

      const protection = readProtection(privateKey);
      if (!isNonExportable(protection)) {
        throw new Error(
          `Private key "${config.keyLabel}" is exportable (${JSON.stringify(protection)}); refusing to use it`,
        );
      }

      const ecPoint = publicKey.getAttribute({ pointEC: null }).pointEC;
      if (!ecPoint) throw new Error('Public key has no CKA_EC_POINT');

      return new Pkcs11SigningKey(
        graphene,
        module,
        config,
        session,
        privateKey,
        ecPointToSpkiPem(ecPoint),
        generated,
      );
    } catch (error) {
      closeQuietly(module, session);
      throw error;
    }
  }

  /**
   * Signs a SHA-256 digest inside the token (C_SignInit + C_Sign with CKM_ECDSA on the open session) and
   * returns the DER-encoded signature. If the session was lost, it is reopened once and the signature
   * retried; any other PKCS#11 error is thrown to the caller.
   */
  signDigest(digest: Buffer): Buffer {
    if (digest.length !== 32) throw new Error('Expected a 32-byte SHA-256 digest');
    try {
      return this.signOnce(digest);
    } catch (error) {
      if (!isSessionLostError(error)) throw error;
      this.reopenSession();
      return this.signOnce(digest);
    }
  }

  private signOnce(digest: Buffer): Buffer {
    const raw = this.session.createSign('ECDSA', this.privateKey).once(digest);
    return ecdsaRawToDer(raw);
  }

  /**
   * Opens a new session, logs in and finds the same key again. The key must still be non-exportable and
   * must still be the key whose public half the API publishes; otherwise signing is refused.
   */
  private reopenSession(): void {
    const g = this.graphene;
    try {
      this.session.close();
    } catch {
      /* already gone */
    }

    const session = findSlot(this.module, this.config.tokenLabel).open(
      g.SessionFlag.SERIAL_SESSION | g.SessionFlag.RW_SESSION,
    );
    try {
      login(session, this.config.pin, g);
      const privateKey = findKey(g, session, g.ObjectClass.PRIVATE_KEY, this.config.keyLabel);
      const publicKey = findKey(g, session, g.ObjectClass.PUBLIC_KEY, this.config.keyLabel);
      if (!privateKey || !publicKey) {
        throw new Error(`Signing key "${this.config.keyLabel}" is no longer in the token`);
      }

      const typedPrivateKey = privateKey.toType<GrapheneTypes.PrivateKey>();
      if (!isNonExportable(readProtection(typedPrivateKey))) {
        throw new Error(
          `Private key "${this.config.keyLabel}" became exportable; refusing to use it`,
        );
      }

      const ecPoint = publicKey
        .toType<GrapheneTypes.PublicKey>()
        .getAttribute({ pointEC: null }).pointEC;
      if (!ecPoint || ecPointToSpkiPem(ecPoint) !== this.publicKeyPem) {
        throw new Error(
          `Signing key "${this.config.keyLabel}" was replaced in the token; refusing to use it`,
        );
      }

      this.session = session;
      this.privateKey = typedPrivateKey;
      this.sessionReopens++;
    } catch (error) {
      try {
        session.close();
      } catch {
        /* ignore */
      }
      throw error;
    }
  }

  /** Current protection attributes of the private key, read from the token. */
  protection(): PrivateKeyProtection {
    return readProtection(this.privateKey);
  }

  /**
   * Asks the token for the raw private key value (CKA_VALUE). A non-extractable, sensitive key must be
   * refused by the token; returns the PKCS#11 error message, or null if the token handed the value out.
   */
  tryReadPrivateValue(): string | null {
    try {
      this.privateKey.getAttribute({ value: null });
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  /**
   * Tries to export the private key encrypted under a fresh session AES key (C_WrapKey), the other way a
   * key can leave a token. A non-extractable key must be refused; returns the PKCS#11 error message, or
   * null if the token wrapped the key.
   */
  tryWrapPrivateKey(): string | null {
    const g = this.graphene;
    const wrappingKey = this.session.generateKey(g.KeyGenMechanism.AES, {
      keyType: g.KeyType.AES,
      valueLen: 32,
      token: false, // session object, gone when the session closes
      wrap: true,
      encrypt: true,
    });
    try {
      this.session.wrapKey(g.MechanismEnum.AES_KEY_WRAP_PAD, wrappingKey, this.privateKey);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    } finally {
      wrappingKey.destroy();
    }
  }

  close(): void {
    closeQuietly(this.module, this.session);
  }

  /** Graphene namespace, for diagnostics that need PKCS#11 constants. */
  get library(): Graphene {
    return this.graphene;
  }
}

async function loadGraphene(): Promise<Graphene> {
  try {
    const imported = (await import('graphene-pk11')) as Graphene & { default?: Graphene };
    return imported.default ?? imported;
  } catch (error) {
    throw new Error(
      'PKCS11_MODULE_PATH is set but graphene-pk11 (native pkcs11js) is not available. ' +
        'Run the API in its container (api/Dockerfile) or install a C++ toolchain. ' +
        `Cause: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** PKCS#11 login state is per application, so a second session may already be logged in. */
function login(session: GrapheneTypes.Session, pin: string, graphene: Graphene): void {
  try {
    session.login(pin, graphene.UserType.USER);
  } catch (error) {
    if (!(error instanceof Error && error.message.includes('CKR_USER_ALREADY_LOGGED_IN')))
      throw error;
  }
}

function findSlot(module: GrapheneTypes.Module, tokenLabel: string): GrapheneTypes.Slot {
  const slots = module.getSlots(true);
  for (let i = 0; i < slots.length; i++) {
    const slot = slots.items(i);
    if (slot.getToken().label.trim() === tokenLabel) return slot;
  }
  throw new Error(
    `PKCS#11 token "${tokenLabel}" not found; initialise it first (api/docker/softhsm-init.sh)`,
  );
}

function findKey(
  graphene: Graphene,
  session: GrapheneTypes.Session,
  objectClass: GrapheneTypes.ObjectClass,
  label: string,
): GrapheneTypes.SessionObject | undefined {
  const found = session.find({ class: objectClass, keyType: graphene.KeyType.EC, label });
  if (found.length > 1) throw new Error(`More than one key labelled "${label}" in the token`);
  return found.length === 1 ? found.items(0) : undefined;
}

function generateKeyPair(graphene: Graphene, session: GrapheneTypes.Session, label: string) {
  const id = randomBytes(16);
  const p256 = graphene.NamedCurve.getByName('secp256r1').value;

  return session.generateKeyPair(
    graphene.KeyGenMechanism.EC,
    {
      keyType: graphene.KeyType.EC,
      label,
      id,
      token: true,
      verify: true,
      encrypt: false,
      wrap: false,
      paramsEC: p256,
    },
    {
      keyType: graphene.KeyType.EC,
      label,
      id,
      token: true,
      private: true,
      // The two attributes that make the key unusable outside the token:
      sensitive: true, // CKA_SENSITIVE: the value can never be read in plaintext
      extractable: false, // CKA_EXTRACTABLE: the key cannot be wrapped (exported encrypted) either
      sign: true,
      decrypt: false,
      unwrap: false,
      derive: false,
    },
  );
}

function readProtection(privateKey: GrapheneTypes.PrivateKey): PrivateKeyProtection {
  const attrs = privateKey.getAttribute({
    sensitive: null,
    extractable: null,
    alwaysSensitive: null,
    neverExtractable: null,
  });
  return {
    sensitive: attrs.sensitive === true,
    extractable: attrs.extractable === true,
    alwaysSensitive: attrs.alwaysSensitive === true,
    neverExtractable: attrs.neverExtractable === true,
  };
}

/** The key must be sensitive and non-extractable now and must never have been otherwise. */
export function isNonExportable(protection: PrivateKeyProtection): boolean {
  return (
    protection.sensitive &&
    !protection.extractable &&
    protection.alwaysSensitive &&
    protection.neverExtractable
  );
}

function closeQuietly(
  module: GrapheneTypes.Module,
  session: GrapheneTypes.Session | undefined,
): void {
  try {
    session?.logout();
  } catch {
    /* not logged in */
  }
  try {
    session?.close();
  } catch {
    /* already closed */
  }
  try {
    module.finalize();
  } catch {
    /* already finalised */
  }
}

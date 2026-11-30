import { createHash, createSign, createVerify, generateKeyPairSync } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Pkcs11SigningKey, pkcs11ConfigFromEnv, type Pkcs11Config } from './pkcs11-key.js';
import { describePublicKey, type EcPublicJwk, type PublicKeyDetails } from './ecdsa-encoding.js';

export interface TransferConfirmationPayload {
  operationNumber: string;
  senderIban: string;
  receiverIban: string;
  amount: number;
  currency: string;
  executedAt: string;
}

/** A confirmation signature together with the key that made it (stored with the transfer). */
export interface SignedConfirmation {
  /** ECDSA P-256 signature, ASN.1 DER, base64. */
  signature: string;
  /** keyId of the signing key (RFC 7638 thumbprint), as returned by GET /public/keys. */
  keyId: string;
}

/** Builds the signed confirmation of an executed transfer from its stored fields. */
export function buildConfirmationPayload(transfer: {
  operationNumber: string;
  senderIban: string;
  receiverIban: string;
  amount: number | { toString(): string };
  currency: string;
  executedAt: Date;
}): TransferConfirmationPayload {
  return {
    operationNumber: transfer.operationNumber,
    senderIban: transfer.senderIban,
    receiverIban: transfer.receiverIban,
    amount: Number(transfer.amount),
    currency: transfer.currency,
    executedAt: transfer.executedAt.toISOString(),
  };
}

/** Response of GET /public/keys. */
export interface PublicKeyInfo {
  /** RFC 7638 thumbprint of the key; changes when the key is replaced. */
  keyId: string;
  algorithm: string;
  provider: 'SoftHSM2-PKCS11' | 'Software-HSM-Fallback';
  publicKeyPem: string;
  publicKeyJwk: EcPublicJwk;
  fingerprintSha256: string;
  signatureEncoding: string;
  signedFields: string[];
}

/** The confirmation could not be signed (HSM unavailable or refused the operation). */
export class SigningUnavailableError extends Error {
  constructor(operationNumber: string, cause: unknown) {
    super(
      `Confirmation ${operationNumber} could not be signed: ${
        cause instanceof Error ? cause.message : String(cause)
      }`,
      { cause },
    );
    this.name = 'SigningUnavailableError';
  }
}

/**
 * Signs transfer confirmations (FR-11, B-28).
 *
 * With PKCS11_MODULE_PATH set (the API container) the key lives in SoftHSM2 as a non-extractable
 * key and every signature is made inside the token. Without it (unit tests, `pnpm api:dev` on a host
 * without SoftHSM) a throw-away in-memory key is used instead; that fallback is refused in production.
 */
@Injectable()
export class SignatureService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SignatureService.name);
  private readonly algorithm = 'ECDSA-P256-SHA256';
  private describedKey: { pem: string; details: PublicKeyDetails } | null = null;

  private readonly pkcs11Config: Pkcs11Config | null = pkcs11ConfigFromEnv();
  private hsmKey: Pkcs11SigningKey | null = null;
  private softwareKey: { publicKey: string; privateKey: string } | null = null;

  constructor() {
    if (!this.pkcs11Config) {
      if (process.env['NODE_ENV'] === 'production') {
        throw new Error(
          'PKCS11_MODULE_PATH is required in production: confirmations must be signed in the HSM',
        );
      }
      this.softwareKey = generateKeyPairSync('ec', {
        namedCurve: 'P-256',
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });
    }
  }

  async onModuleInit(): Promise<void> {
    if (!this.pkcs11Config) {
      this.logger.warn(
        'PKCS11_MODULE_PATH not set: signing with an in-memory software key (development only)',
      );
      return;
    }
    // Fail closed: if the HSM is configured but unusable, the API does not start.
    this.hsmKey = await Pkcs11SigningKey.open(this.pkcs11Config);
    this.logger.log(
      `${this.hsmKey.generated ? 'Generated' : 'Loaded'} non-extractable signing key ` +
        `"${this.pkcs11Config.keyLabel}" in PKCS#11 token "${this.pkcs11Config.tokenLabel}"`,
    );
  }

  onModuleDestroy(): void {
    this.hsmKey?.close();
    this.hsmKey = null;
  }

  /**
   * Everything a third party needs to verify a confirmation (GET /public/keys): the public key as PEM
   * and as JWK, its identifier and fingerprint, and how the signed bytes are built. Public data only.
   */
  getPublicKeyInfo(): PublicKeyInfo {
    const publicKeyPem = this.publicKeyPem();
    if (this.describedKey?.pem !== publicKeyPem) {
      this.describedKey = { pem: publicKeyPem, details: describePublicKey(publicKeyPem) };
    }
    const { jwk, thumbprint, fingerprintSha256 } = this.describedKey.details;

    return {
      keyId: thumbprint,
      algorithm: this.algorithm,
      provider: this.pkcs11Config ? 'SoftHSM2-PKCS11' : 'Software-HSM-Fallback',
      publicKeyPem,
      publicKeyJwk: jwk,
      fingerprintSha256,
      signatureEncoding: 'ASN.1 DER, base64',
      signedFields: [...CONFIRMATION_FIELDS],
    };
  }

  /** keyId (RFC 7638 thumbprint) of the key that signs now; the same value GET /public/keys returns. */
  currentKeyId(): string {
    return this.getPublicKeyInfo().keyId;
  }

  /**
   * Signs a confirmation and checks the new signature with the published public key before returning
   * it, so a signature that nobody could verify (faulty token, wrong key object) is never stored.
   *
   * In HSM mode only the SHA-256 digest is sent to the token over the open PKCS#11 session; the private
   * key never leaves it. Any failure is raised as SigningUnavailableError, so the caller can abort the
   * transfer (an executed transfer must always have a valid confirmation).
   */
  signTransferConfirmation(payload: TransferConfirmationPayload): SignedConfirmation {
    const canonicalString = canonicalize(payload);
    let signature: string;

    try {
      if (this.pkcs11Config) {
        const digest = createHash('sha256').update(canonicalString).digest();
        signature = this.requireHsmKey().signDigest(digest).toString('base64');
        this.logger.log(
          `Signed confirmation ${payload.operationNumber} in PKCS#11 token ` +
            `"${this.pkcs11Config.tokenLabel}" (sha256 ${digest.toString('hex').slice(0, 16)}…)`,
        );
      } else {
        const signer = createSign('SHA256');
        signer.update(canonicalString);
        signer.end();
        signature = signer.sign(this.requireSoftwareKey().privateKey, 'base64');
      }
    } catch (error) {
      throw new SigningUnavailableError(payload.operationNumber, error);
    }

    if (!this.verifyTransferConfirmation(payload, signature)) {
      throw new SigningUnavailableError(
        payload.operationNumber,
        new Error('the new signature does not verify with the published public key'),
      );
    }

    return { signature, keyId: this.currentKeyId() };
  }

  verifyTransferConfirmation(
    payload: TransferConfirmationPayload,
    signatureBase64: string,
  ): boolean {
    try {
      const verifier = createVerify('SHA256');
      verifier.update(canonicalize(payload));
      verifier.end();
      return verifier.verify(this.publicKeyPem(), signatureBase64, 'base64');
    } catch {
      return false;
    }
  }

  private publicKeyPem(): string {
    return this.pkcs11Config
      ? this.requireHsmKey().publicKeyPem
      : this.requireSoftwareKey().publicKey;
  }

  private requireHsmKey(): Pkcs11SigningKey {
    if (!this.hsmKey) throw new Error('PKCS#11 signing key is not open (module not initialised)');
    return this.hsmKey;
  }

  private requireSoftwareKey() {
    if (!this.softwareKey) throw new Error('Software signing key is not available');
    return this.softwareKey;
  }
}

/**
 * Signed fields in signing order. The signed bytes are JSON.stringify of an object with exactly these
 * keys in this order, so the API and any external verifier sign and check the same bytes.
 */
export const CONFIRMATION_FIELDS = [
  'operationNumber',
  'senderIban',
  'receiverIban',
  'amount',
  'currency',
  'executedAt',
] as const satisfies readonly (keyof TransferConfirmationPayload)[];

function canonicalize(payload: TransferConfirmationPayload): string {
  return JSON.stringify(
    Object.fromEntries(CONFIRMATION_FIELDS.map((field) => [field, payload[field]])),
  );
}

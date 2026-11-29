/**
 * Self-test of transfer-confirmation signing in SoftHSM2 (B-28). Run inside the API container:
 *
 *   docker compose --env-file .env exec api node dist/scripts/hsm-selftest.js
 *
 * Checks that the key is non-extractable (attributes and two real export attempts), that a confirmation
 * signed in the token verifies with the public key, that a tampered one does not, that the API serves
 * the same public key at GET /public/keys and that POST /public/verify-confirmation agrees. Exits with code 1 on the first failed check.
 */
import { createHash, createPublicKey, createVerify } from 'node:crypto';
import { calculateJwkThumbprint } from 'jose';
import { Pkcs11SigningKey, isNonExportable, pkcs11ConfigFromEnv } from '../src/auth/pkcs11-key.js';
import {
  SignatureService,
  type TransferConfirmationPayload,
} from '../src/auth/signature.service.js';

let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `\n      ${detail}` : ''}`);
  if (!ok) failures++;
}

async function main(): Promise<void> {
  const config = pkcs11ConfigFromEnv();
  if (!config) throw new Error('PKCS11_MODULE_PATH is not set; run this inside the API container');

  console.log(`PKCS#11 module: ${config.modulePath}`);
  console.log(`Token: ${config.tokenLabel}   Key: ${config.keyLabel}\n`);

  const key = await Pkcs11SigningKey.open(config);
  try {
    const protection = key.protection();
    check(
      'private key attributes: CKA_SENSITIVE=true, CKA_EXTRACTABLE=false, ALWAYS_SENSITIVE, NEVER_EXTRACTABLE',
      isNonExportable(protection),
      JSON.stringify(protection),
    );

    const readError = key.tryReadPrivateValue();
    check(
      'reading CKA_VALUE (raw private key) is refused by the token',
      readError !== null,
      readError ?? 'value was returned!',
    );

    const wrapError = key.tryWrapPrivateKey();
    check(
      'wrapping (encrypted export, C_WrapKey) is refused by the token',
      wrapError !== null,
      wrapError ?? 'key was wrapped!',
    );
  } finally {
    key.close();
  }

  const service = new SignatureService();
  await service.onModuleInit();
  try {
    const payload: TransferConfirmationPayload = {
      operationNumber: `OP-SELFTEST-${Date.now()}`,
      senderIban: 'PL11102010260000140202736451',
      receiverIban: 'PL99102010260000140202736451',
      amount: 1500,
      currency: 'PLN',
      executedAt: new Date().toISOString(),
    };

    const { signature, keyId: signedKeyId } = service.signTransferConfirmation(payload);
    const info = service.getPublicKeyInfo();
    check(
      'provider reported by the service is SoftHSM2-PKCS11',
      info.provider === 'SoftHSM2-PKCS11',
      info.provider,
    );

    // Signed bytes written out by hand (not via the service), as an external verifier would.
    const canonical = JSON.stringify({
      operationNumber: payload.operationNumber,
      senderIban: payload.senderIban,
      receiverIban: payload.receiverIban,
      amount: payload.amount,
      currency: payload.currency,
      executedAt: payload.executedAt,
    });
    const verifier = createVerify('SHA256');
    verifier.update(canonical);
    check(
      'signature made in the HSM verifies with plain Node.js crypto and the public key',
      verifier.verify(info.publicKeyPem, signature, 'base64'),
      `signature (DER, base64): ${signature.slice(0, 48)}…`,
    );

    check(
      'tampered confirmation (amount 1500 → 15000) is rejected',
      !service.verifyTransferConfirmation({ ...payload, amount: 15000 }, signature),
    );

    const apiUrl = process.env['SELFTEST_API_URL'] ?? 'http://127.0.0.1:3000';
    try {
      // No Authorization header: the endpoint must be public.
      const response = await fetch(`${apiUrl}/public/keys`);
      const served = (await response.json()) as {
        keyId?: string;
        provider?: string;
        publicKeyPem?: string;
        publicKeyJwk?: { kty: string; crv: string; x: string; y: string; kid?: string };
        fingerprintSha256?: string;
      };
      const hsmDer = createPublicKey(info.publicKeyPem).export({ type: 'spki', format: 'der' });
      const same =
        typeof served.publicKeyPem === 'string' &&
        createPublicKey(served.publicKeyPem).export({ type: 'spki', format: 'der' }).equals(hsmDer);
      check(
        `GET ${apiUrl}/public/keys (no token) serves the same HSM public key as PEM`,
        response.status === 200 && same && served.provider === 'SoftHSM2-PKCS11',
        `HTTP ${response.status}, provider: ${served.provider}`,
      );

      const jwk = served.publicKeyJwk;
      const jwkSame =
        !!jwk &&
        createPublicKey({
          key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
          format: 'jwk',
        })
          .export({ type: 'spki', format: 'der' })
          .equals(hsmDer);
      const jwkVerifier = createVerify('SHA256');
      jwkVerifier.update(canonical);
      check(
        'publicKeyJwk is the HSM key and verifies the HSM signature',
        jwkSame &&
          !!jwk &&
          jwkVerifier.verify(
            createPublicKey({
              key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
              format: 'jwk',
            }),
            signature,
            'base64',
          ),
      );

      const expectedKid = jwk
        ? await calculateJwkThumbprint({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, 'sha256')
        : '';
      const expectedFingerprint = createHash('sha256').update(hsmDer).digest('hex');
      check(
        'keyId = RFC 7638 thumbprint (computed by jose), fingerprintSha256 = SHA-256(SPKI DER)',
        served.keyId === expectedKid &&
          jwk?.kid === expectedKid &&
          served.fingerprintSha256 === expectedFingerprint,
        `keyId: ${served.keyId}\n      fingerprintSha256: ${served.fingerprintSha256}`,
      );
      check(
        'keyId returned with the signature (stored with the transfer) = keyId of GET /public/keys',
        signedKeyId === served.keyId,
        `signatureKeyId: ${signedKeyId}`,
      );

      const cacheControl = response.headers.get('cache-control');
      check(
        'Cache-Control: public, max-age=300',
        cacheControl === 'public, max-age=300',
        `${cacheControl}`,
      );

      // The public verification endpoint, as a customer or a third party would use it.
      const verify = async (body: unknown) => {
        const res = await fetch(`${apiUrl}/public/verify-confirmation`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        return JSON.stringify(await res.json());
      };
      const genuine = await verify({ payload, signature });
      check(
        `POST ${apiUrl}/public/verify-confirmation accepts the HSM signature (and names the key)`,
        /"valid":true/.test(genuine) && genuine.includes(`"keyId":"${signedKeyId}"`),
        genuine,
      );
      const forged = await verify({ payload: { ...payload, amount: 15000 }, signature });
      check(
        `POST ${apiUrl}/public/verify-confirmation rejects it for a changed amount`,
        /"valid":false/.test(forged),
        forged,
      );
    } catch (error) {
      check(
        `GET ${apiUrl}/public/keys reachable`,
        false,
        error instanceof Error ? error.message : String(error),
      );
    }
  } finally {
    service.onModuleDestroy();
  }

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((error: unknown) => {
  console.error('FAIL ', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

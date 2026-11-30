import { afterEach, beforeEach } from '@jest/globals';
import { isNonExportable, isSessionLostError, pkcs11ConfigFromEnv } from './pkcs11-key.js';
import { generateKeyPairSync } from 'node:crypto';
import {
  SignatureService,
  SigningUnavailableError,
  buildConfirmationPayload,
  type TransferConfirmationPayload,
} from './signature.service.js';

const payload: TransferConfirmationPayload = {
  operationNumber: 'OP-1795725463000-1234',
  senderIban: 'PL11102010260000140202736451',
  receiverIban: 'PL99102010260000140202736451',
  amount: 1500,
  currency: 'PLN',
  executedAt: '2026-11-29T12:00:00.000Z',
};

describe('pkcs11ConfigFromEnv', () => {
  it('returns null without PKCS11_MODULE_PATH (software-key mode)', () => {
    expect(pkcs11ConfigFromEnv({})).toBeNull();
    expect(pkcs11ConfigFromEnv({ PKCS11_MODULE_PATH: '  ' })).toBeNull();
  });

  it('requires the PIN when the module is configured', () => {
    expect(() =>
      pkcs11ConfigFromEnv({ PKCS11_MODULE_PATH: '/usr/lib/softhsm/libsofthsm2.so' }),
    ).toThrow(/PKCS11_PIN/);
  });

  it('uses default token and key labels', () => {
    expect(
      pkcs11ConfigFromEnv({
        PKCS11_MODULE_PATH: '/usr/lib/softhsm/libsofthsm2.so',
        PKCS11_PIN: '1234',
      }),
    ).toEqual({
      modulePath: '/usr/lib/softhsm/libsofthsm2.so',
      pin: '1234',
      tokenLabel: 'sbank-signing',
      keyLabel: 'sbank-transfer-signing-p256',
    });
  });
});

describe('isNonExportable', () => {
  const safe = {
    sensitive: true,
    extractable: false,
    alwaysSensitive: true,
    neverExtractable: true,
  };

  it('accepts only a key that is and always was sensitive and non-extractable', () => {
    expect(isNonExportable(safe)).toBe(true);
    expect(isNonExportable({ ...safe, sensitive: false })).toBe(false);
    expect(isNonExportable({ ...safe, extractable: true })).toBe(false);
    // Once exportable, always suspect: the key may have been copied before the flag was changed.
    expect(isNonExportable({ ...safe, alwaysSensitive: false })).toBe(false);
    expect(isNonExportable({ ...safe, neverExtractable: false })).toBe(false);
  });
});

describe('SignatureService without an HSM (software fallback)', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    delete process.env['PKCS11_MODULE_PATH'];
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  it('signs and verifies a confirmation and rejects a tampered one', async () => {
    const service = new SignatureService();
    await service.onModuleInit();

    const { signature } = service.signTransferConfirmation(payload);
    expect(service.verifyTransferConfirmation(payload, signature)).toBe(true);
    expect(service.verifyTransferConfirmation({ ...payload, amount: 15000 }, signature)).toBe(
      false,
    );
    expect(service.verifyTransferConfirmation(payload, 'not-a-signature')).toBe(false);
    expect(service.getPublicKeyInfo().provider).toBe('Software-HSM-Fallback');
  });

  it('returns the keyId of the signing key together with the signature', async () => {
    const service = new SignatureService();
    await service.onModuleInit();

    const signed = service.signTransferConfirmation(payload);
    expect(signed.keyId).toBe(service.getPublicKeyInfo().keyId);
    expect(signed.keyId).toBe(service.currentKeyId());
  });

  it('refuses to return a signature that does not verify with the published key', async () => {
    const service = new SignatureService();
    await service.onModuleInit();
    // Publish a different public key than the one that signs (e.g. wrong key object in the token).
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    (service as unknown as { softwareKey: { publicKey: string; privateKey: string } }).softwareKey =
      {
        publicKey: other.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
        privateKey: (service as unknown as { softwareKey: { privateKey: string } }).softwareKey
          .privateKey,
      };

    expect(() => service.signTransferConfirmation(payload)).toThrow(SigningUnavailableError);
    expect(() => service.signTransferConfirmation(payload)).toThrow(/does not verify/);
  });

  it('rebuilds the signed payload from stored fields exactly as it was signed', () => {
    const executedAt = new Date('2026-11-29T12:00:00.123Z');
    expect(
      buildConfirmationPayload({
        operationNumber: 'OP-1',
        senderIban: 'PL11',
        receiverIban: 'PL99',
        amount: { toString: () => '150.50' }, // Prisma Decimal
        currency: 'PLN',
        executedAt,
      }),
    ).toEqual({
      operationNumber: 'OP-1',
      senderIban: 'PL11',
      receiverIban: 'PL99',
      amount: 150.5,
      currency: 'PLN',
      executedAt: '2026-11-29T12:00:00.123Z',
    });
  });

  it('refuses to start in production without an HSM', () => {
    process.env['NODE_ENV'] = 'production';
    expect(() => new SignatureService()).toThrow(/PKCS11_MODULE_PATH is required in production/);
  });

  it('fails closed when the HSM is configured but the token library cannot be used', async () => {
    process.env['PKCS11_MODULE_PATH'] = '/nonexistent/libsofthsm2.so';
    process.env['PKCS11_PIN'] = '1234';
    const service = new SignatureService();

    await expect(service.onModuleInit()).rejects.toThrow();
    expect(() => service.signTransferConfirmation(payload)).toThrow(SigningUnavailableError);
    expect(() => service.signTransferConfirmation(payload)).toThrow(
      /OP-1795725463000-1234.*not open/,
    );
  });
});

describe('isSessionLostError', () => {
  it('recognises PKCS#11 errors after which the session must be reopened', () => {
    for (const code of [
      'CKR_SESSION_HANDLE_INVALID',
      'CKR_SESSION_CLOSED',
      'CKR_USER_NOT_LOGGED_IN',
      'CKR_DEVICE_REMOVED',
      'CKR_TOKEN_NOT_PRESENT',
    ]) {
      expect(isSessionLostError(new Error(code))).toBe(true);
    }
  });

  it('does not retry errors about the key or the data', () => {
    for (const code of [
      'CKR_KEY_FUNCTION_NOT_PERMITTED',
      'CKR_DATA_LEN_RANGE',
      'CKR_PIN_INCORRECT',
    ]) {
      expect(isSessionLostError(new Error(code))).toBe(false);
    }
  });
});

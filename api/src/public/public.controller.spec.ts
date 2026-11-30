import { createPublicKey, createVerify, type KeyObject } from 'node:crypto';
import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SignatureService, type TransferConfirmationPayload } from '../auth/signature.service.js';

// @nestjs/throttler (CommonJS) requires the ESM build of @nestjs/common in a cycle, which Jest's ESM mode
// rejects. Rate limiting is not under test here, so the decorator is replaced by a no-op before the
// controller is loaded.
jest.unstable_mockModule('@nestjs/throttler', () => ({
  Throttle: () => () => undefined,
}));
const { PublicController } = await import('./public.controller.js');
const { PublicService } = await import('./public.service.js');

/**
 * HTTP-level tests of GET /public/keys and POST /public/verify-confirmation. Outside the API container the
 * service signs with a software key; the same checks run against SoftHSM2 in api/scripts/hsm-selftest.ts.
 */
describe('PublicController: public key endpoint (HTTP)', () => {
  let app: INestApplication;
  let signatureService: SignatureService;

  const payload: TransferConfirmationPayload = {
    operationNumber: 'OP-1795725463000-1234',
    senderIban: 'PL11102010260000140202736451',
    receiverIban: 'PL99102010260000140202736451',
    amount: 1500,
    currency: 'PLN',
    executedAt: '2026-11-29T12:00:00.000Z',
  };

  beforeAll(async () => {
    delete process.env['PKCS11_MODULE_PATH'];
    const moduleRef = await Test.createTestingModule({
      controllers: [PublicController],
      providers: [SignatureService, { provide: PublicService, useValue: {} }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    signatureService = moduleRef.get(SignatureService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /public/keys returns the key as PEM and JWK with keyId, fingerprint and signing rules', async () => {
    const res = await request(app.getHttpServer()).get('/public/keys').expect(200);

    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(Object.keys(res.body).sort()).toEqual([
      'algorithm',
      'fingerprintSha256',
      'keyId',
      'provider',
      'publicKeyJwk',
      'publicKeyPem',
      'signatureEncoding',
      'signedFields',
    ]);
    expect(res.body).toMatchObject({
      algorithm: 'ECDSA-P256-SHA256',
      signatureEncoding: 'ASN.1 DER, base64',
      signedFields: [
        'operationNumber',
        'senderIban',
        'receiverIban',
        'amount',
        'currency',
        'executedAt',
      ],
      publicKeyJwk: { kty: 'EC', crv: 'P-256', use: 'sig' },
    });
    expect(res.body.publicKeyPem).toMatch(/^-----BEGIN PUBLIC KEY-----\n/);
    expect(res.body.publicKeyJwk.kid).toBe(res.body.keyId);
    expect(res.body.fingerprintSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('publishes only public data (no private key material)', async () => {
    const res = await request(app.getHttpServer()).get('/public/keys').expect(200);
    expect(JSON.stringify(res.body)).not.toMatch(/PRIVATE KEY/);
    expect(res.body.publicKeyJwk).not.toHaveProperty('d');
  });

  it('is stable between requests while the key does not change', async () => {
    const first = await request(app.getHttpServer()).get('/public/keys');
    const second = await request(app.getHttpServer()).get('/public/keys');
    expect(second.body).toEqual(first.body);
  });

  it('a confirmation verifies with the published PEM, the published JWK and /public/verify-confirmation', async () => {
    const { signature } = signatureService.signTransferConfirmation(payload);
    const { body: keys } = await request(app.getHttpServer()).get('/public/keys').expect(200);

    // Signed bytes built only from the rules the endpoint publishes.
    const signedBytes = JSON.stringify(
      Object.fromEntries(
        (keys.signedFields as (keyof TransferConfirmationPayload)[]).map((f) => [f, payload[f]]),
      ),
    );
    const verifyWith = (key: string | KeyObject) => {
      const verifier = createVerify('SHA256');
      verifier.update(signedBytes);
      return verifier.verify(key, signature, 'base64');
    };
    const { kty, crv, x, y } = keys.publicKeyJwk;
    expect(verifyWith(keys.publicKeyPem)).toBe(true);
    expect(verifyWith(createPublicKey({ key: { kty, crv, x, y }, format: 'jwk' }))).toBe(true);

    const genuine = await request(app.getHttpServer())
      .post('/public/verify-confirmation')
      .send({ payload, signature })
      .expect(201);
    expect(genuine.body).toEqual({ valid: true, keyId: keys.keyId });

    const forged = await request(app.getHttpServer())
      .post('/public/verify-confirmation')
      .send({ payload: { ...payload, amount: 15000 }, signature })
      .expect(201);
    expect(forged.body).toEqual({ valid: false, keyId: keys.keyId });
  });
});

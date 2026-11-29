import { createHash, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { calculateJwkThumbprint } from 'jose';
import { describePublicKey } from './ecdsa-encoding.js';

describe('describePublicKey (GET /public/keys)', () => {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();

  it('computes the RFC 7638 thumbprint exactly like the jose library', async () => {
    const { thumbprint, jwk } = describePublicKey(pem);
    expect(thumbprint).toBe(
      await calculateJwkThumbprint({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, 'sha256'),
    );
    expect(jwk.kid).toBe(thumbprint);
  });

  it('returns a JWK that is the same key as the PEM', () => {
    const { jwk } = describePublicKey(pem);
    expect(jwk).toMatchObject({ kty: 'EC', crv: 'P-256', use: 'sig' });
    const fromJwk = createPublicKey({
      key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
      format: 'jwk',
    });
    expect(fromJwk.export({ type: 'spki', format: 'pem' })).toBe(pem);
  });

  it('fingerprint is SHA-256 of the SPKI DER (same as openssl pkey -pubin -outform DER | sha256sum)', () => {
    const der = publicKey.export({ type: 'spki', format: 'der' });
    const { fingerprintSha256 } = describePublicKey(pem);
    expect(fingerprintSha256).toBe(createHash('sha256').update(der).digest('hex'));
    expect(fingerprintSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gives a different keyId and fingerprint for a different key', () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' })
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString();
    expect(describePublicKey(other).thumbprint).not.toBe(describePublicKey(pem).thumbprint);
    expect(describePublicKey(other).fingerprintSha256).not.toBe(
      describePublicKey(pem).fingerprintSha256,
    );
  });

  it('rejects keys that are not EC P-256', () => {
    const p384 = generateKeyPairSync('ec', { namedCurve: 'P-384' })
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString();
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString();
    expect(() => describePublicKey(p384)).toThrow(/P-256/);
    expect(() => describePublicKey(rsa)).toThrow(/P-256/);
  });
});

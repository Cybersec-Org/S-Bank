import { createVerify, generateKeyPairSync, sign } from 'node:crypto';
import { ecdsaRawToDer, ecPointToSpkiPem } from './ecdsa-encoding.js';

describe('ecdsa-encoding', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const message = Buffer.from('{"operationNumber":"OP-1"}');

  it('converts a raw r||s signature (what CKM_ECDSA returns) into DER that Node.js verifies', () => {
    // Node produces the same raw format as a PKCS#11 token with dsaEncoding ieee-p1363.
    for (let i = 0; i < 20; i++) {
      const raw = sign('sha256', message, { key: privateKey, dsaEncoding: 'ieee-p1363' });
      expect(raw).toHaveLength(64);

      const verifier = createVerify('SHA256');
      verifier.update(message);
      expect(verifier.verify(publicKey, ecdsaRawToDer(raw))).toBe(true);
    }
  });

  it('keeps INTEGERs positive and minimal (leading zero rules)', () => {
    const raw = Buffer.alloc(64);
    raw[0] = 0x80; // r has the high bit set -> needs a 0x00 prefix
    raw[63] = 0x01; // s = 1 -> leading zeros stripped
    expect(ecdsaRawToDer(raw).toString('hex')).toBe(
      '3026' + '0221' + '00' + '80' + '00'.repeat(31) + '020101',
    );
  });

  it('rejects a signature of the wrong length', () => {
    expect(() => ecdsaRawToDer(Buffer.alloc(63))).toThrow(/64-byte/);
  });

  it('turns CKA_EC_POINT (DER OCTET STRING with 04||X||Y) into the same SPKI key', () => {
    const jwk = publicKey.export({ format: 'jwk' });
    const point = Buffer.concat([
      Buffer.from([0x04]),
      Buffer.from(jwk.x!, 'base64url'),
      Buffer.from(jwk.y!, 'base64url'),
    ]);
    const expected = publicKey.export({ type: 'spki', format: 'pem' }).toString();

    expect(ecPointToSpkiPem(Buffer.concat([Buffer.from([0x04, point.length]), point]))).toBe(
      expected,
    );
    expect(ecPointToSpkiPem(point)).toBe(expected); // tokens that return the bare point
  });

  it('rejects a point that is not uncompressed P-256', () => {
    expect(() => ecPointToSpkiPem(Buffer.from([0x04, 0x02, 0x03, 0x01]))).toThrow(
      /uncompressed P-256/,
    );
  });
});

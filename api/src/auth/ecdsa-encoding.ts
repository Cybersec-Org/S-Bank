import { createHash, createPublicKey } from 'node:crypto';

/**
 * Conversions between what a PKCS#11 token returns for an EC P-256 key and what Node.js crypto
 * (and any external verifier) expects. Pure functions, so they are unit-tested without a token.
 */

const P256_COORDINATE_LENGTH = 32;

/** CKM_ECDSA returns the raw signature r || s (2 × 32 bytes); convert it to ASN.1 DER (SEQUENCE of two INTEGERs). */
export function ecdsaRawToDer(raw: Uint8Array): Buffer {
  if (raw.length !== 2 * P256_COORDINATE_LENGTH) {
    throw new Error(
      `Expected a ${2 * P256_COORDINATE_LENGTH}-byte P-256 signature, got ${raw.length} bytes`,
    );
  }
  const r = derInteger(raw.subarray(0, P256_COORDINATE_LENGTH));
  const s = derInteger(raw.subarray(P256_COORDINATE_LENGTH));
  const body = Buffer.concat([r, s]);
  // For P-256 the body is at most 2 × (2 + 33) = 70 bytes, so the short length form is enough.
  return Buffer.concat([Buffer.from([0x30, body.length]), body]);
}

function derInteger(unsigned: Uint8Array): Buffer {
  let start = 0;
  while (start < unsigned.length - 1 && unsigned[start] === 0) start++;
  let value = Buffer.from(unsigned.subarray(start));
  // A leading 1 bit would make the INTEGER negative, so prepend a zero byte.
  if ((value[0] ?? 0) & 0x80) value = Buffer.concat([Buffer.from([0x00]), value]);
  return Buffer.concat([Buffer.from([0x02, value.length]), value]);
}

/**
 * CKA_EC_POINT holds the uncompressed point 04 || X || Y, which SoftHSM2 (like most tokens) wraps in a
 * DER OCTET STRING. Returns the public key as SPKI PEM, the format served by GET /public/keys.
 */
export function ecPointToSpkiPem(ecPoint: Uint8Array): string {
  let point = Buffer.from(ecPoint);
  if (point[0] === 0x04 && point[1] === point.length - 2) point = point.subarray(2);

  if (point.length !== 1 + 2 * P256_COORDINATE_LENGTH || point[0] !== 0x04) {
    throw new Error('CKA_EC_POINT is not an uncompressed P-256 point');
  }

  const x = point.subarray(1, 1 + P256_COORDINATE_LENGTH).toString('base64url');
  const y = point.subarray(1 + P256_COORDINATE_LENGTH).toString('base64url');

  return createPublicKey({ key: { kty: 'EC', crv: 'P-256', x, y }, format: 'jwk' })
    .export({ type: 'spki', format: 'pem' })
    .toString();
}

export interface EcPublicJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
  /** RFC 7638 thumbprint, also the keyId of GET /public/keys. */
  kid: string;
  use: 'sig';
}

export interface PublicKeyDetails {
  jwk: EcPublicJwk;
  /** RFC 7638 JWK thumbprint (SHA-256, base64url): changes whenever the key changes. */
  thumbprint: string;
  /** SHA-256 of the SPKI DER, lowercase hex: for comparing the key over another channel. */
  fingerprintSha256: string;
}

/** JWK, RFC 7638 thumbprint and SPKI fingerprint of a P-256 public key given as SPKI PEM. */
export function describePublicKey(spkiPem: string): PublicKeyDetails {
  const key = createPublicKey(spkiPem);
  const exported = key.export({ format: 'jwk' });
  if (exported.kty !== 'EC' || exported.crv !== 'P-256' || !exported.x || !exported.y) {
    throw new Error('Expected an EC P-256 public key');
  }

  // RFC 7638: required members only, in lexicographic order, no whitespace.
  const canonical = JSON.stringify({ crv: 'P-256', kty: 'EC', x: exported.x, y: exported.y });
  const thumbprint = createHash('sha256').update(canonical).digest('base64url');
  const fingerprintSha256 = createHash('sha256')
    .update(key.export({ type: 'spki', format: 'der' }))
    .digest('hex');

  return {
    jwk: { kty: 'EC', crv: 'P-256', x: exported.x, y: exported.y, kid: thumbprint, use: 'sig' },
    thumbprint,
    fingerprintSha256,
  };
}

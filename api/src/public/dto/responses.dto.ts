import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Response bodies of the public (unauthenticated) endpoints. */

export class ExchangeRateDto {
  @ApiProperty({ example: 'Euro' })
  currency!: string;

  @ApiProperty({ example: 'EUR' })
  code!: string;

  @ApiProperty({ example: 4.2645, description: 'NBP table A mid rate in PLN' })
  mid!: number;
}

export class RatesDto {
  @ApiProperty({ example: 'nbp_api', description: 'nbp_api, cache or stale_cache' })
  source!: string;

  @ApiProperty({ example: '2026-11-26' })
  effectiveDate!: string;

  @ApiProperty({ type: [ExchangeRateDto] })
  rates!: ExchangeRateDto[];
}

export class ConversionDto {
  @ApiProperty({ example: 100 })
  amount!: number;

  @ApiProperty({ example: 'PLN' })
  fromCurrency!: string;

  @ApiProperty({ example: 'EUR' })
  toCurrency!: string;

  @ApiProperty({ example: 23.45 })
  convertedAmount!: number;

  @ApiProperty({ example: 0.2345 })
  exchangeRate!: number;

  @ApiProperty({ example: '2026-11-26' })
  effectiveDate!: string;
}

export class AtmDto {
  @ApiProperty({ example: 'atm-ktw-1' })
  id!: string;

  @ApiProperty({ example: 'S-Bankomat Galeria Katowicka' })
  name!: string;

  @ApiProperty({ example: 'S-Bank' })
  operator!: string;

  @ApiProperty({ example: 'Katowice' })
  city!: string;

  @ApiProperty({ example: '3 Maja 30' })
  street!: string;

  @ApiProperty({ example: 50.2599 })
  lat!: number;

  @ApiProperty({ example: 19.0216 })
  lng!: number;

  @ApiProperty({ example: true })
  cashAvailable!: boolean;
}

export class AtmsDto {
  @ApiProperty({
    example: 'osm_nominatim_api',
    description: 'sbank_directory, osm_cache, osm_nominatim_api, osm_nominatim_near (search around a point) or fallback',
  })
  source!: string;

  @ApiProperty({ example: 'Katowice', description: 'Resolved city, ALL when no city was given, NEAR for a search around a point' })
  city!: string;

  @ApiProperty({ type: [AtmDto] })
  atms!: AtmDto[];
}

export class TermsDto {
  @ApiProperty({ example: '2026.11' })
  version!: string;

  @ApiProperty({ example: '2026-11-17' })
  updatedAt!: string;

  @ApiProperty({ description: 'Static HTML document; render in a sandbox without JavaScript' })
  html!: string;
}

export class PublicKeyJwkDto {
  @ApiProperty({ enum: ['EC'], example: 'EC' })
  kty!: string;

  @ApiProperty({ enum: ['P-256'], example: 'P-256' })
  crv!: string;

  @ApiProperty({
    description: 'X coordinate, base64url',
    example: 'ZMqq9Ke2dZyVz5hYHqXUi_xHJ3MPrJXzCjSnNCRlxjc',
  })
  x!: string;

  @ApiProperty({
    description: 'Y coordinate, base64url',
    example: '5LxF3mExuK0R2LYEsHlNs5nbjRvL7JHOEx8yjCjTZKY',
  })
  y!: string;

  @ApiProperty({ description: 'Same as keyId (RFC 7638 thumbprint)' })
  kid!: string;

  @ApiProperty({ enum: ['sig'], example: 'sig' })
  use!: string;
}

export class PublicKeyDto {
  @ApiProperty({
    description:
      'RFC 7638 JWK thumbprint (SHA-256, base64url) of the signing key; changes when the key is replaced',
    example: 'fRCPj0QmT4Rh0-1bH2Ny6zP9Vb6w0Z4tq3u9H1pDqYk',
  })
  keyId!: string;

  @ApiProperty({ example: 'ECDSA-P256-SHA256' })
  algorithm!: string;

  @ApiProperty({
    enum: ['SoftHSM2-PKCS11', 'Software-HSM-Fallback'],
    example: 'SoftHSM2-PKCS11',
    description:
      'Where the private key is kept: PKCS#11 token, or an in-memory key outside the container',
  })
  provider!: string;

  @ApiProperty({ description: 'SPKI public key in PEM format' })
  publicKeyPem!: string;

  @ApiProperty({ type: PublicKeyJwkDto, description: 'The same public key as a JWK (RFC 7517)' })
  publicKeyJwk!: PublicKeyJwkDto;

  @ApiProperty({
    description:
      'SHA-256 of the SPKI DER, lowercase hex, for comparing the key over another channel',
    example: '9f2c4d0b5e8a7f61c3d2b1a0e9f8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0',
  })
  fingerprintSha256!: string;

  @ApiProperty({
    example: 'ASN.1 DER, base64',
    description: 'Encoding of the signature field in transfer confirmations',
  })
  signatureEncoding!: string;

  @ApiProperty({
    type: [String],
    example: ['operationNumber', 'senderIban', 'receiverIban', 'amount', 'currency', 'executedAt'],
    description:
      'Signed bytes = JSON.stringify of an object with exactly these confirmation fields, in this order (UTF-8)',
  })
  signedFields!: string[];
}

export class VerifyConfirmationPayloadDto {
  @ApiProperty({ example: 'OP-1795725463000-1234' })
  operationNumber!: string;

  @ApiProperty({ example: 'PL11102010260000140202736451' })
  senderIban!: string;

  @ApiProperty({ example: 'PL99102010260000140202736451' })
  receiverIban!: string;

  @ApiProperty({ example: 1250 })
  amount!: number;

  @ApiProperty({ example: 'PLN' })
  currency!: string;

  @ApiProperty({ format: 'date-time' })
  executedAt!: string;
}

/** Documentation only: the handler reads the body as a plain object, so no DTO validation is applied. */
export class VerifyConfirmationRequestDto {
  @ApiProperty({ type: VerifyConfirmationPayloadDto })
  payload!: VerifyConfirmationPayloadDto;

  @ApiProperty({ description: 'Base64 signature from the transfer confirmation' })
  signature!: string;
}

export class VerifyConfirmationResultDto {
  @ApiProperty({ example: true })
  valid!: boolean;

  @ApiProperty({ description: 'keyId of the public key used for the check (same as GET /public/keys)' })
  keyId!: string;
}

export class PartnerTestDto {
  @ApiProperty({ example: 'Payments endpoint accessible' })
  message!: string;

  @ApiPropertyOptional({ example: 'partner1' })
  partner?: string;
}

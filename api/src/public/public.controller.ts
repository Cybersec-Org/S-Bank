import { BadRequestException, Body, Controller, Get, Header, Post, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBody, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PublicService } from './public.service.js';
import { DEFAULT_NEAR_RADIUS_METERS, MAX_NEAR_RADIUS_METERS, parseAtmsQuery } from './atms-query.js';
import {
  SignatureService,
  type TransferConfirmationPayload,
} from '../auth/signature.service.js';
import { Public } from '../auth/policies.guard.js';
import { RatesDto, ConversionDto, AtmsDto, TermsDto, PublicKeyDto, VerifyConfirmationRequestDto, VerifyConfirmationResultDto } from './dto/responses.dto.js';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';

@Public()
@ApiTags('Public')
@Throttle({ default: { limit: 30, ttl: 60000 } })
@Controller('public')
export class PublicController {
  constructor(
    private readonly publicService: PublicService,
    private readonly signatureService: SignatureService,
  ) {}

  @Get('rates')
  @ApiOperation({ summary: 'Get current NBP exchange rates table' })
  @ApiOkResponse({ type: RatesDto })
  async getRates() {
    return this.publicService.getExchangeRates();
  }

  @Get('convert')
  @ApiOperation({ summary: 'Convert amount between any supported currencies' })
  @ApiQuery({ name: 'amount', example: 100, required: true })
  @ApiQuery({ name: 'from', example: 'PLN', required: false })
  @ApiQuery({ name: 'to', example: 'EUR', required: false })
  @ApiOkResponse({ type: ConversionDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: 'Invalid amount or unsupported currency' })
  async convertCurrency(
    @Query('amount') amountStr: string,
    @Query('from') from: string = 'PLN',
    @Query('to') to: string = 'EUR',
  ) {
    const amount = Number(amountStr);
    if (!amountStr || isNaN(amount) || amount <= 0) {
      throw new BadRequestException('Please provide a valid positive amount (amount > 0)');
    }

    return this.publicService.convertCurrency(amount, from, to);
  }

  @Get('atms')
  @ApiOperation({
    summary:
      'Get ATM locations by city, or within a radius of an approximate point (P-23: sent by the app only after location consent, never logged)',
  })
  @ApiQuery({
    name: 'city',
    required: false,
    example: 'Katowice',
    description: 'Optional city name (e.g. Katowice, Dąbrowa Górnicza, Gliwice, Warszawa, Kraków)',
  })
  @ApiQuery({ name: 'lat', required: false, example: 50.2599, description: 'Latitude -90..90, together with lng' })
  @ApiQuery({ name: 'lng', required: false, example: 19.0216, description: 'Longitude -180..180, together with lat' })
  @ApiQuery({
    name: 'radius',
    required: false,
    example: DEFAULT_NEAR_RADIUS_METERS,
    description: `Search radius in metres around lat/lng, 100..${MAX_NEAR_RADIUS_METERS} (default ${DEFAULT_NEAR_RADIUS_METERS})`,
  })
  @ApiOkResponse({ type: AtmsDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'Invalid coordinates or radius, or a city together with coordinates',
  })
  async getAtms(
    @Query('city') city?: string,
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
    @Query('radius') radius?: string,
  ) {
    const query = parseAtmsQuery(city, lat, lng, radius);
    return query.kind === 'near'
      ? this.publicService.getAtmsNear(query.lat, query.lng, query.radius)
      : this.publicService.getAtms(query.city);
  }

  @Get('terms')
  @ApiOperation({ summary: 'Get static HTML terms and conditions for secure WebView' })
  @ApiOkResponse({ type: TermsDto })
  getTerms() {
    return this.publicService.getTerms();
  }

  @Get('keys')
  // Public data; a short cache keeps verifiers fast while a replaced key still propagates in minutes.
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({
    summary: 'Get the bank public key for verifying transfer confirmations',
    description:
      'The private key never leaves the PKCS#11 token (SoftHSM2). The key is returned as PEM and as JWK, ' +
      'with its RFC 7638 thumbprint (keyId), SPKI fingerprint and the rules for building the signed bytes.',
  })
  @ApiOkResponse({ type: PublicKeyDto })
  getPublicKeys() {
    return this.signatureService.getPublicKeyInfo();
  }

  @Post('verify-confirmation')
  @ApiOperation({ summary: 'Verify cryptographic signature of a transfer confirmation' })
  @ApiBody({ type: VerifyConfirmationRequestDto })
  @ApiCreatedResponse({ type: VerifyConfirmationResultDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: 'payload or signature missing' })
  verifyConfirmation(
    @Body() body: { payload: TransferConfirmationPayload; signature: string },
  ) {
    if (!body?.payload || !body?.signature) {
      throw new BadRequestException('Both payload and signature are required');
    }
    const valid = this.signatureService.verifyTransferConfirmation(body.payload, body.signature);
    return { valid, keyId: this.signatureService.currentKeyId() };
  }
}

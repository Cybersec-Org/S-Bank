import { BadRequestException } from '@nestjs/common';

/** P-23: answer `city` of a search around a point. */
export const NEAR_CITY = 'NEAR';
export const DEFAULT_NEAR_RADIUS_METERS = 5000;
export const MAX_NEAR_RADIUS_METERS = 10_000;
const MIN_NEAR_RADIUS_METERS = 100;

export type AtmsQuery =
  | { kind: 'city'; city: string | undefined }
  | { kind: 'near'; lat: number; lng: number; radius: number };

/** A decimal coordinate within ±limit; anything else (empty, `NaN`, `1e2`, `12abc`) is refused. */
function parseCoordinate(raw: string | undefined, limit: number): number | null {
  if (raw === undefined || !/^-?\d{1,3}(\.\d{1,10})?$/.test(raw.trim())) {
    return null;
  }
  const value = Number(raw);
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

/**
 * `GET /public/atms` parameters: either `city`, or `lat` + `lng` (+ optional `radius` in metres). The coordinates are
 * the client's approximate location after consent (P-23); they are validated here and never logged.
 */
export function parseAtmsQuery(
  city: string | undefined,
  latRaw: string | undefined,
  lngRaw: string | undefined,
  radiusRaw: string | undefined,
): AtmsQuery {
  if (latRaw === undefined && lngRaw === undefined) {
    if (radiusRaw !== undefined) {
      throw new BadRequestException('radius requires lat and lng');
    }
    return { kind: 'city', city };
  }
  if (city !== undefined && city.trim() !== '') {
    throw new BadRequestException('Use either city or lat/lng, not both');
  }
  const lat = parseCoordinate(latRaw, 90);
  const lng = parseCoordinate(lngRaw, 180);
  if (lat === null || lng === null) {
    throw new BadRequestException('lat must be -90..90 and lng -180..180, both given');
  }
  const radius = radiusRaw === undefined ? DEFAULT_NEAR_RADIUS_METERS : Number(radiusRaw);
  if (!Number.isInteger(radius) || radius < MIN_NEAR_RADIUS_METERS || radius > MAX_NEAR_RADIUS_METERS) {
    throw new BadRequestException(
      `radius must be a whole number of metres, ${MIN_NEAR_RADIUS_METERS}..${MAX_NEAR_RADIUS_METERS}`,
    );
  }
  return { kind: 'near', lat, lng, radius };
}

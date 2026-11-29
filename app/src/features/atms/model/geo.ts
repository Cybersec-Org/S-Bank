import type { Atm, AtmWithDistance, GeoPoint } from './atm';

const EARTH_RADIUS_METERS = 6_371_008.8;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance (haversine), whole metres. Computed on the phone only – P-22, SR-12. */
export function distanceMeters(from: GeoPoint, to: GeoPoint): number {
  const deltaLatitude = toRadians(to.latitude - from.latitude);
  const deltaLongitude = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(deltaLongitude / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a))));
}

export function withDistances(atms: readonly Atm[], origin: GeoPoint): AtmWithDistance[] {
  return atms.map((atm) => ({ ...atm, distanceMeters: distanceMeters(origin, atm.position) }));
}

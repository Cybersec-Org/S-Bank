/** A point on the Earth in decimal degrees (WGS 84). */
export interface GeoPoint {
  readonly latitude: number;
  readonly longitude: number;
}

/** ATM as returned by `GET /public/atms` – the server never knows where the user is, so no distance here. */
export interface Atm {
  readonly id: string;
  readonly name: string;
  readonly operator: string;
  readonly city: string;
  readonly address: string;
  readonly position: GeoPoint;
  readonly cashAvailable: boolean;
}

export interface AtmList {
  /** City the list is for; `null` = the S-Bank directory without a city. */
  readonly city: string | null;
  readonly atms: readonly Atm[];
}

/** An ATM with its distance from the user, computed on the phone (P-22). */
export interface AtmWithDistance extends Atm {
  readonly distanceMeters: number;
}

const METERS_PER_KILOMETER = 1000;
const METERS_PER_TENTH_KILOMETER = 100;
const TENTHS_PER_KILOMETER = 10;

/** `350 m` below one kilometre, otherwise `1,2 km`, using integer arithmetic only. */
export function formatDistance(distanceMeters: number): string {
  if (distanceMeters < METERS_PER_KILOMETER) {
    return `${distanceMeters} m`;
  }
  const tenths = Math.round(distanceMeters / METERS_PER_TENTH_KILOMETER);
  return `${Math.trunc(tenths / TENTHS_PER_KILOMETER)},${tenths % TENTHS_PER_KILOMETER} km`;
}

export function sortByDistance<T extends { readonly distanceMeters: number }>(
  atms: readonly T[],
): T[] {
  return [...atms].sort((left, right) => left.distanceMeters - right.distanceMeters);
}

/** Without a location: alphabetical, as a person reads a directory. */
export function sortByName<T extends { readonly name: string }>(atms: readonly T[]): T[] {
  return [...atms].sort((left, right) => left.name.localeCompare(right.name, 'pl'));
}

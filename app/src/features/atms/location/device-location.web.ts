import type { DeviceLocation } from './device-location';

/** Web (P-10, P-22): no location request on a computer – the city is chosen by hand. */
export function requestApproximateLocation(): Promise<DeviceLocation> {
  return Promise.resolve({ kind: 'unavailable' });
}

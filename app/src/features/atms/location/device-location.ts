import * as Location from 'expo-location';

import type { GeoPoint } from '../model/atm';

export type DeviceLocation =
  | { readonly kind: 'located'; readonly position: GeoPoint }
  /** The user refused (or earlier refused for good) – offer the city choice. */
  | { readonly kind: 'denied' }
  /** Location services off, no fix in time or another failure – offer the city choice. */
  | { readonly kind: 'unavailable' };

const FIX_TIMEOUT_MS = 15_000;

/**
 * B-30 / P-22: one approximate position for the nearest ATMs. The system prompt is shown only from here, i.e. after
 * the user pressed "Show nearest" and read the explanation; no background location. The position is returned to the
 * screen and never stored or sent.
 */
export async function requestApproximateLocation(): Promise<DeviceLocation> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      return { kind: 'denied' };
    }
    if (!(await Location.hasServicesEnabledAsync())) {
      return { kind: 'unavailable' };
    }
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS)),
    ]);
    if (fix === null) {
      return { kind: 'unavailable' };
    }
    return {
      kind: 'located',
      position: { latitude: fix.coords.latitude, longitude: fix.coords.longitude },
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

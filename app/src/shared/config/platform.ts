import { Platform } from 'react-native';

/**
 * Computer (web) or phone (iOS, Android) – the UI split of stage 13 (P-10). Read at call time, so tests can switch
 * `Platform.OS`. This only decides what the app shows; the API checks roles and limits on every request.
 */
export function isWebPlatform(): boolean {
  return Platform.OS === 'web';
}

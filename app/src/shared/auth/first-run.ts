import AsyncStorage from '@react-native-async-storage/async-storage';

import type { BiometricVault } from './biometric-vault';
import { clearPersistedRefreshToken } from './session-store';

/**
 * TL-23 (P-19): iOS keeps Keychain entries after the app is deleted, AsyncStorage goes with the app. A missing
 * `has-run-before` flag therefore means a fresh install: whatever an earlier install left in the Keychain is removed
 * before anything reads it. On Android the system removes both with the app; the check is harmless there.
 */
const HAS_RUN_BEFORE_KEY = 'sbank.has-run-before';

async function hasRunBefore(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(HAS_RUN_BEFORE_KEY)) === 'true';
  } catch {
    // Unreadable preferences: keep the entries rather than wipe them on every start.
    return true;
  }
}

/** Resolves to `true` when this was the first run and leftovers were removed. */
export async function cleanUpAfterReinstall(vault: BiometricVault): Promise<boolean> {
  if (await hasRunBefore()) {
    return false;
  }
  await Promise.all([
    vault.clear().catch(() => undefined),
    clearPersistedRefreshToken().catch(() => undefined),
  ]);
  await AsyncStorage.setItem(HAS_RUN_BEFORE_KEY, 'true').catch(() => undefined);
  return true;
}

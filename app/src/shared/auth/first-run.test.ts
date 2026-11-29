import AsyncStorage from '@react-native-async-storage/async-storage';

import { cleanUpAfterReinstall } from './first-run';
import { secureStorage } from './secure-storage';

function fakeVault() {
  return {
    isAvailable: jest.fn(),
    isEnabled: jest.fn(),
    enable: jest.fn(),
    seal: jest.fn(),
    unlock: jest.fn(),
    clear: jest.fn(() => Promise.resolve()),
  };
}

describe('first run after (re)install – TL-23 (P-19)', () => {
  beforeEach(() => AsyncStorage.clear());

  it('removes Keychain leftovers of an earlier install once, then remembers the run', async () => {
    const vault = fakeVault();
    const deleteItem = jest.spyOn(secureStorage, 'deleteItem').mockResolvedValue();

    await expect(cleanUpAfterReinstall(vault as never)).resolves.toBe(true);

    expect(vault.clear).toHaveBeenCalledTimes(1);
    expect(deleteItem).toHaveBeenCalled();
    expect(await AsyncStorage.getItem('sbank.has-run-before')).toBe('true');

    await expect(cleanUpAfterReinstall(vault as never)).resolves.toBe(false);
    expect(vault.clear).toHaveBeenCalledTimes(1);
  });

  it('keeps the entries when the preferences cannot be read', async () => {
    const vault = fakeVault();
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('storage'));

    await expect(cleanUpAfterReinstall(vault as never)).resolves.toBe(false);

    expect(vault.clear).not.toHaveBeenCalled();
  });
});

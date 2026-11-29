import { Platform } from 'react-native';

import { isStaffPanelUnavailableHere, isStaffRoleUnavailableHere } from './platform-access';
import type { Principal } from './roles';

const principal = (roles: Principal['roles']): Principal => ({
  subject: 's',
  displayName: 'x',
  roles,
  acr: '2',
});

describe('platform split (P-10)', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(['android', 'ios'] as const)('blocks staff panels on a phone (%s)', (os) => {
    jest.replaceProperty(Platform, 'OS', os);

    expect(isStaffPanelUnavailableHere(principal(['employee']))).toBe(true);
    expect(isStaffPanelUnavailableHere(principal(['admin']))).toBe(true);
    expect(isStaffRoleUnavailableHere('employee')).toBe(true);
    expect(isStaffPanelUnavailableHere(principal(['customer']))).toBe(false);
    expect(isStaffPanelUnavailableHere(null)).toBe(false);
  });

  it('allows every role in the browser on a computer', () => {
    jest.replaceProperty(Platform, 'OS', 'web');

    expect(isStaffPanelUnavailableHere(principal(['employee', 'admin']))).toBe(false);
    expect(isStaffRoleUnavailableHere('admin')).toBe(false);
  });
});

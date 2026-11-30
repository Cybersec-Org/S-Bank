import { isWebPlatform } from '@/shared/config/platform';

import { hasRole, type Principal, type Role } from './roles';

const STAFF_ROLES: readonly Role[] = ['employee', 'admin'];

/** P-10 / TL-21: the employee and admin panels are offered in the browser on a computer only. */
export function isStaffRoleUnavailableHere(role: Role): boolean {
  return !isWebPlatform() && STAFF_ROLES.includes(role);
}

/**
 * A staff session must not be kept on a phone: the sign-in ends it (also in Keycloak) and the start screen explains
 * "Panel available in a browser on a computer". A restriction of the app's UI, **not a server-side control** – the
 * API enforces roles, Passkey (acr=2) and resource ownership on every request, whatever the device.
 */
export function isStaffPanelUnavailableHere(principal: Principal | null): boolean {
  return STAFF_ROLES.some((role) => hasRole(principal, role) && isStaffRoleUnavailableHere(role));
}

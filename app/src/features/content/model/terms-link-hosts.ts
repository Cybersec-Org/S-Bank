import { env } from '@/shared/config/env';

/**
 * Domains whose links in the terms may open in the system browser: the bank's own domain only
 * (`EXPO_PUBLIC_APP_LINK_DOMAIN`, P-21). Extend with bank domains only – never third parties.
 */
export function termsLinkHosts(): readonly string[] {
  return env.appLinkDomain === null ? [] : [env.appLinkDomain];
}

import { env } from './env';
import { isWebPlatform } from './platform';

/**
 * Hosts whose `https://<host>/pay/<id>` links the app accepts (P-21): the configured app link domain and, in the
 * browser, the page's own host (a link copied from the address bar of this web app).
 */
export function paymentLinkHosts(): readonly string[] {
  const hosts = env.appLinkDomain === null ? [] : [env.appLinkDomain];
  if (isWebPlatform() && typeof window !== 'undefined' && typeof window.location?.host === 'string') {
    hosts.push(window.location.host.toLowerCase());
  }
  return hosts;
}

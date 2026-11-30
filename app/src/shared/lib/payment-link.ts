import { isUuid } from './ids';

/**
 * TL-25 / B-23 (P-21): what a payment link or QR code may carry – a payment request id and nothing else. Accepted:
 * - `sbank://pay/<uuid>`;
 * - `https://<allowed host>/pay/<uuid>` (the app link domain; in the browser also the page's own host);
 * - a bare `<uuid>`.
 * Query strings and fragments are ignored (an `amount` or `iban` never reaches the app – the details come from
 * `GET /payment-requests/{id}`). Everything else – other schemes such as `javascript:`, other hosts, extra path
 * segments, `..`, user parts in the host – is rejected, and the caller opens nothing.
 */
export type PaymentLink =
  | { readonly kind: 'payment'; readonly requestId: string }
  | { readonly kind: 'rejected' };

const MAX_LENGTH = 2048;
const SCHEME_LINK = /^sbank:\/\/pay\/([^/?#]+)\/?(?:[?#].*)?$/i;
const HTTPS_LINK = /^https:\/\/([^/?#]+)\/pay\/([^/?#]+)\/?(?:[?#].*)?$/i;
const REJECTED: PaymentLink = { kind: 'rejected' };

function payment(candidate: string | undefined): PaymentLink {
  return isUuid(candidate) ? { kind: 'payment', requestId: candidate.toLowerCase() } : REJECTED;
}

export function parsePaymentLink(input: string, allowedHosts: readonly string[]): PaymentLink {
  const value = input.trim();
  if (value.length === 0 || value.length > MAX_LENGTH) {
    return REJECTED;
  }
  if (isUuid(value)) {
    return payment(value);
  }
  const scheme = SCHEME_LINK.exec(value);
  if (scheme !== null) {
    return payment(scheme[1]);
  }
  const https = HTTPS_LINK.exec(value);
  if (https !== null && allowedHosts.includes((https[1] ?? '').toLowerCase())) {
    return payment(https[2]);
  }
  return REJECTED;
}

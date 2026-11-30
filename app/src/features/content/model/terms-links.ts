/**
 * SR-12 / P-24: what the terms document may do.
 * - Only the document itself loads in the WebView (`about:blank`, the base of an HTML source; in-page `#` anchors too).
 * - An `https` link to a bank domain from the allow-list opens in the system browser – never inside the WebView.
 * - Everything else (other domains, `http`, `tel:`, `intent:`, `javascript:`, `file:` …) is blocked and opens nothing.
 */
export type TermsNavigation = 'load' | 'external' | 'block';

const DOCUMENT_URL = /^about:blank(?:#.*)?$/;
const HTTPS_LINK = /^https:\/\/([^/?#]+)(?:[/?#]|$)/i;

export function decideTermsNavigation(
  url: string,
  allowedHosts: readonly string[],
): TermsNavigation {
  if (DOCUMENT_URL.test(url)) {
    return 'load';
  }
  const https = HTTPS_LINK.exec(url);
  const host = https?.[1]?.toLowerCase();
  // A user part (`bank@evil`) or a port is never a bank link.
  if (
    host !== undefined &&
    !host.includes('@') &&
    !host.includes(':') &&
    allowedHosts.includes(host)
  ) {
    return 'external';
  }
  return 'block';
}

/**
 * No scripts, no remote images, fonts or frames, no forms: the document cannot run code or track the reader, even if
 * the HTML from the API were ever tampered with. `<base target="_blank">` makes links in the web `<iframe sandbox="">`
 * inert (the sandbox forbids new windows), so the iframe never navigates away either.
 */
export const TERMS_CONTENT_SECURITY_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

/**
 * The terms come with their own dark text and no background; a light page keeps them readable when the app is dark.
 */
const PAPER_STYLE = '<style>html{background:#fff;color-scheme:light}</style>';

const LOCKDOWN_HEAD = `<meta http-equiv="Content-Security-Policy" content="${TERMS_CONTENT_SECURITY_POLICY}"><base target="_blank">${PAPER_STYLE}`;

export function lockDownTermsHtml(html: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (head !== null) {
    const end = head.index + head[0].length;
    return `${html.slice(0, end)}${LOCKDOWN_HEAD}${html.slice(end)}`;
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  if (doctype !== null) {
    return `${doctype[0]}<head>${LOCKDOWN_HEAD}</head>${html.slice(doctype[0].length)}`;
  }
  return `<head>${LOCKDOWN_HEAD}</head>${html}`;
}

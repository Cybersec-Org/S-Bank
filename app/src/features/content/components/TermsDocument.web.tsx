import { pl } from '@/shared/i18n/pl';

import { lockDownTermsHtml } from '../model/terms-links';

interface TermsDocumentProps {
  readonly html: string;
}

/**
 * Web (P-24): `<iframe sandbox="">` – no scripts, no forms, no new windows, no top navigation, a unique origin – with
 * the HTML in `srcDoc` (never `dangerouslySetInnerHTML`). The added CSP and `<base target="_blank">` keep links inert.
 */
export function TermsDocument({ html }: TermsDocumentProps) {
  return (
    <iframe
      title={pl.terms.documentLabel}
      sandbox=""
      srcDoc={lockDownTermsHtml(html)}
      referrerPolicy="no-referrer"
      style={{ border: 0, width: '100%', flex: 1, minHeight: 480, background: 'transparent' }}
    />
  );
}

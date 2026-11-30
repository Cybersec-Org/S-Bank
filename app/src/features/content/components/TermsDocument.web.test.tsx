import { render } from '@testing-library/react-native';

import { TermsDocument as WebTermsDocument } from './TermsDocument.web';

describe('TermsDocument on the web – sandboxed iframe (etap 16)', () => {
  it('uses <iframe sandbox=""> with srcDoc and no innerHTML', async () => {
    const view = await render(<WebTermsDocument html="<p>x</p>" />);
    const iframe = view.toJSON() as { type: string; props: Record<string, unknown> } | null;

    expect(iframe?.type).toBe('iframe');
    expect(iframe?.props.sandbox).toBe('');
    expect(String(iframe?.props.srcDoc)).toContain('Content-Security-Policy');
    expect(iframe?.props.referrerPolicy).toBe('no-referrer');
    expect(iframe?.props).not.toHaveProperty('dangerouslySetInnerHTML');
  });
});

import {
  decideTermsNavigation,
  lockDownTermsHtml,
  TERMS_CONTENT_SECURITY_POLICY,
} from './terms-links';

const BANK = ['pay.s-bank.example'];

describe('navigation in the terms (SR-12, P-24)', () => {
  it.each(['about:blank', 'about:blank#bezpieczenstwo'])('loads the document itself: %s', (url) => {
    expect(decideTermsNavigation(url, BANK)).toBe('load');
  });

  it.each([
    'https://pay.s-bank.example/regulamin',
    'https://PAY.S-BANK.EXAMPLE',
    'https://pay.s-bank.example?x=1',
  ])('sends a bank link to the system browser: %s', (url) => {
    expect(decideTermsNavigation(url, BANK)).toBe('external');
  });

  it.each([
    'https://www.example.com/',
    'https://pay.s-bank.example.evil.example/',
    'https://pay.s-bank.example@evil.example/',
    'https://pay.s-bank.example:8443/',
    'http://pay.s-bank.example/',
    'tel:+48000000000',
    'sms:+48000000000',
    'mailto:x@example.com',
    'intent://scan/#Intent;scheme=zxing;end',
    'javascript:alert(1)',
    'file:///data/data/pl.sbank.app/files/x',
    'data:text/html,<script>alert(1)</script>',
    'sbank://pay/3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
  ])('blocks %s', (url) => {
    expect(decideTermsNavigation(url, BANK)).toBe('block');
  });

  it('blocks every link when no bank domain is configured', () => {
    expect(decideTermsNavigation('https://pay.s-bank.example/', [])).toBe('block');
  });
});

describe('lockDownTermsHtml', () => {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${TERMS_CONTENT_SECURITY_POLICY}">`;
  const paper = '<style>html{background:#fff;color-scheme:light}</style>';

  it('puts the CSP and the inert link target first in <head>', () => {
    const html = lockDownTermsHtml(
      '<!DOCTYPE html><html><head><title>T</title></head><body>x</body></html>',
    );

    expect(html).toBe(
      `<!DOCTYPE html><html><head>${meta}<base target="_blank">${paper}<title>T</title></head><body>x</body></html>`,
    );
  });

  it('adds a <head> after the doctype when there is none', () => {
    expect(lockDownTermsHtml('<!doctype html><p>x</p>')).toBe(
      `<!doctype html><head>${meta}<base target="_blank">${paper}</head><p>x</p>`,
    );
  });

  it('adds a <head> to a bare fragment', () => {
    expect(lockDownTermsHtml('<p>x</p>')).toBe(
      `<head>${meta}<base target="_blank">${paper}</head><p>x</p>`,
    );
  });

  it('forbids scripts and remote content', () => {
    expect(TERMS_CONTENT_SECURITY_POLICY).toContain("default-src 'none'");
    expect(TERMS_CONTENT_SECURITY_POLICY).not.toMatch(/script-src|unsafe-eval|https?:/);
  });
});

import { render } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { TermsDocument } from './TermsDocument';

interface WebViewProps {
  readonly source: { readonly html: string };
  readonly originWhitelist: readonly string[];
  readonly onShouldStartLoadWithRequest: (request: { url: string }) => boolean;
  readonly [prop: string]: unknown;
}

let mockWebViewProps: WebViewProps | null = null;
jest.mock('react-native-webview', () => ({
  WebView: (props: WebViewProps) => {
    mockWebViewProps = props;
    return null;
  },
}));
jest.mock('../model/terms-link-hosts', () => ({ termsLinkHosts: () => ['pay.s-bank.example'] }));

beforeEach(() => {
  mockWebViewProps = null;
});

afterEach(() => jest.restoreAllMocks());

function webView(): WebViewProps {
  if (mockWebViewProps === null) {
    throw new Error('WebView not rendered');
  }
  return mockWebViewProps;
}

describe('TermsDocument on a phone – locked-down WebView (etap 16)', () => {
  it('has no JavaScript, no bridge, no file access, no windows, no cache or storage', async () => {
    await render(<TermsDocument html="<p>x</p>" />);

    expect(webView()).toMatchObject({
      javaScriptEnabled: false,
      allowFileAccess: false,
      allowFileAccessFromFileURLs: false,
      allowUniversalAccessFromFileURLs: false,
      setSupportMultipleWindows: false,
      cacheEnabled: false,
      incognito: true,
      domStorageEnabled: false,
      geolocationEnabled: false,
      thirdPartyCookiesEnabled: false,
      mixedContentMode: 'never',
    });
    // The native component declares a list; a string here aborts the app on Android (Fabric castValue).
    expect(webView().dataDetectorTypes).toEqual(['none']);
    expect(webView()).not.toHaveProperty('injectedJavaScript');
    expect(webView()).not.toHaveProperty('injectedJavaScriptBeforeContentLoaded');
    expect(webView()).not.toHaveProperty('onMessage');
    expect(webView().source.html).toContain('Content-Security-Policy');
  });

  it('hands every URL to our decision (the library would open the rest itself)', async () => {
    await render(<TermsDocument html="<p>x</p>" />);

    expect(webView().originWhitelist).toEqual(['*']);
  });

  it('loads only the document; a bank link goes to the system browser, never into the WebView', async () => {
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await render(<TermsDocument html="<p>x</p>" />);
    const decide = webView().onShouldStartLoadWithRequest;

    expect(decide({ url: 'about:blank' })).toBe(true);
    expect(decide({ url: 'https://pay.s-bank.example/regulamin' })).toBe(false);
    expect(openUrl).toHaveBeenCalledWith('https://pay.s-bank.example/regulamin');
  });

  it.each([
    'https://www.example.com/',
    'tel:+48000000000',
    'javascript:alert(1)',
    'intent://x#Intent;end',
  ])('blocks %s and opens nothing', async (url) => {
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await render(<TermsDocument html="<p>x</p>" />);

    expect(webView().onShouldStartLoadWithRequest({ url })).toBe(false);
    expect(openUrl).not.toHaveBeenCalled();
  });
});

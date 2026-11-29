import { Linking } from 'react-native';
import { WebView, type WebViewNavigation } from 'react-native-webview';

import { pl } from '@/shared/i18n/pl';
import { useTheme } from '@/shared/ui';

import { termsLinkHosts } from '../model/terms-link-hosts';
import { decideTermsNavigation, lockDownTermsHtml } from '../model/terms-links';

interface TermsDocumentProps {
  readonly html: string;
}

/**
 * SR-12 / etap 16 (P-24): the terms in a locked-down WebView – no JavaScript, no bridge to native code (no
 * `injectedJavaScript`, no `onMessage`), no file access, no new windows, no cache, cookies or storage, incognito.
 * `originWhitelist={['*']}` hands every URL to `onShouldStartLoadWithRequest`: without it the library itself opens
 * URLs outside the list with `Linking.openURL`, around our decision. Only bank links go to the system browser.
 */
export function TermsDocument({ html }: TermsDocumentProps) {
  const theme = useTheme();

  function onShouldStartLoadWithRequest(request: WebViewNavigation): boolean {
    const decision = decideTermsNavigation(request.url, termsLinkHosts());
    if (decision === 'external') {
      void Linking.openURL(request.url).catch(() => undefined);
    }
    return decision === 'load';
  }

  return (
    <WebView
      accessibilityLabel={pl.terms.documentLabel}
      source={{ html: lockDownTermsHtml(html) }}
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
      javaScriptEnabled={false}
      allowFileAccess={false}
      allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false}
      setSupportMultipleWindows={false}
      cacheEnabled={false}
      incognito
      domStorageEnabled={false}
      geolocationEnabled={false}
      thirdPartyCookiesEnabled={false}
      sharedCookiesEnabled={false}
      saveFormDataDisabled
      allowsLinkPreview={false}
      mixedContentMode="never"
      // An array: the native spec declares a list, and a plain string crashes Fabric on Android.
      dataDetectorTypes={['none']}
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
    />
  );
}

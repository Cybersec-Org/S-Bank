import { useEffect } from 'react';
import { Linking } from 'react-native';

import { useSessionStore } from '@/shared/auth/SessionProvider';
import { paymentLinkHosts } from '@/shared/config/payment-link-hosts';
import { parsePaymentLink } from '@/shared/lib/payment-link';

import { pendingPayment } from './pending-payment';

/**
 * TL-25 (P-21): a payment link that opens the app without a session (signed out, or locked behind biometrics) is
 * remembered by id, so the customer lands on the payment right after signing in. With a session the router opens
 * the payment route itself. Rejected links are ignored – nothing is opened.
 */
export function PaymentLinkCapture() {
  const store = useSessionStore();

  useEffect(() => {
    function capture(url: string | null): void {
      if (url === null || store.getState().status === 'signedIn') {
        return;
      }
      const link = parsePaymentLink(url, paymentLinkHosts());
      if (link.kind === 'payment') {
        pendingPayment.remember(link.requestId);
      }
    }

    void Linking.getInitialURL()
      .then(capture)
      .catch(() => undefined);
    const subscription = Linking.addEventListener('url', ({ url }) => capture(url));
    return () => subscription.remove();
  }, [store]);

  return null;
}

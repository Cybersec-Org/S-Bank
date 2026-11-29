import { useRouter } from 'expo-router';
import { useState } from 'react';

import { paymentLinkHosts } from '@/shared/config/payment-link-hosts';
import { isWebPlatform } from '@/shared/config/platform';
import { pl } from '@/shared/i18n/pl';
import { parsePaymentLink } from '@/shared/lib/payment-link';
import { useGoBack } from '@/shared/navigation/useGoBack';
import { Banner, Box, Button, Screen, Text, TextField } from '@/shared/ui';

import { QrScanner } from '../components/QrScanner';

/**
 * FR-07 / B-23 (stage 14, TL-25): the camera scanner on a phone (`QrScanner`; none on the web, P-10) and a manual
 * entry. Both accept the same: `sbank://pay/<uuid>`, `https://<app link domain>/pay/<uuid>` or a bare `<uuid>`. Only
 * the id is passed on – amount and recipient come from the API. Any other code is refused and nothing is opened.
 */
export function ScanScreen() {
  const router = useRouter();
  const goBack = useGoBack('/dashboard');
  const [requestId, setRequestId] = useState('');
  const [showError, setShowError] = useState(false);
  const [scanRejected, setScanRejected] = useState(false);

  function openPayment(id: string): void {
    router.push({ pathname: '/pay/[requestId]', params: { requestId: id, source: 'qr' } });
  }

  function handleScanned(data: string): void {
    const link = parsePaymentLink(data, paymentLinkHosts());
    if (link.kind === 'rejected') {
      setScanRejected(true);
      return;
    }
    setScanRejected(false);
    openPayment(link.requestId);
  }

  function handleSubmit(): void {
    const link = parsePaymentLink(requestId, paymentLinkHosts());
    if (link.kind === 'rejected') {
      setShowError(true);
      return;
    }
    setShowError(false);
    openPayment(link.requestId);
  }

  return (
    <Screen title={pl.scan.title} onBack={goBack} backLabel={pl.common.backToDashboard}>
      {/* A computer has no camera scanner (P-10); the `.web.tsx` variant also keeps expo-camera out of the web bundle. */}
      {isWebPlatform() ? null : <QrScanner onScanned={handleScanned} />}
      {scanRejected ? <Banner tone="warning">{pl.scan.qrRejected}</Banner> : null}
      <Box gap="md">
        <Text variant="heading">{pl.scan.manualHeading}</Text>
        <TextField
          label={pl.scan.manualLabel}
          hint={pl.scan.manualHint}
          value={requestId}
          onChangeText={setRequestId}
          error={showError ? pl.scan.manualInvalid : undefined}
          autoCapitalize="none"
        />
        <Button label={pl.scan.manualSubmit} size="large" onPress={handleSubmit} fullWidth />
      </Box>
    </Screen>
  );
}

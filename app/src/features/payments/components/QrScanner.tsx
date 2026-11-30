import { CameraView, PermissionStatus, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';
import { Linking, View } from 'react-native';

import { pl } from '@/shared/i18n/pl';
import { Banner, Box, Button, LoadingState, Text, useTheme } from '@/shared/ui';

/** The same code stays in view for a moment; it is handled once. */
const REPEAT_SCAN_MS = 2_000;
const VIEWFINDER_HEIGHT = 280;

interface QrScannerProps {
  /** Raw text of a scanned QR code; the screen decides what it means (only payment links are accepted). */
  readonly onScanned: (data: string) => void;
}

/**
 * B-23 / FR-07 (stage 14): camera QR scanner. Camera access is asked for only here and only after the user presses
 * the button; a refusal is explained and, when the system will not ask again, the app settings can be opened. The
 * manual entry on the same screen stays available either way. Nothing is recorded or sent – only the decoded text.
 */
export function QrScanner({ onScanned }: QrScannerProps) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const lastScan = useRef<{ readonly data: string; readonly at: number } | null>(null);

  if (permission === null) {
    return <LoadingState />;
  }

  if (!permission.granted) {
    const blocked = permission.status === PermissionStatus.DENIED && !permission.canAskAgain;
    return (
      <Box gap="md">
        <Banner tone={permission.status === PermissionStatus.DENIED ? 'warning' : 'info'}>
          {permission.status === PermissionStatus.DENIED
            ? pl.scan.cameraDenied
            : pl.scan.cameraRationale}
        </Banner>
        {blocked ? (
          <Button
            label={pl.scan.openSettings}
            variant="secondary"
            onPress={() => void Linking.openSettings()}
            fullWidth
          />
        ) : (
          <Button
            label={pl.scan.enableCamera}
            icon="qr"
            onPress={() => void requestPermission()}
            fullWidth
          />
        )}
      </Box>
    );
  }

  return (
    <Box gap="sm">
      <View
        style={{
          height: VIEWFINDER_HEIGHT,
          overflow: 'hidden',
          borderRadius: theme.radii.md,
          backgroundColor: theme.colors.neutralChip,
        }}
      >
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            const now = Date.now();
            const previous = lastScan.current;
            if (previous !== null && previous.data === data && now - previous.at < REPEAT_SCAN_MS) {
              return;
            }
            lastScan.current = { data, at: now };
            onScanned(data);
          }}
          accessibilityLabel={pl.scan.viewfinderLabel}
        />
      </View>
      <Text variant="caption" tone="muted" align="center">
        {pl.scan.viewfinderHint}
      </Text>
    </Box>
  );
}

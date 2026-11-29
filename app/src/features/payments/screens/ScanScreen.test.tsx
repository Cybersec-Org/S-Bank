import { act, fireEvent, screen } from '@testing-library/react-native';
import { PermissionStatus } from 'expo';
import { useRouter } from 'expo-router';
import { Linking, Platform } from 'react-native';
import type * as ReactNative from 'react-native';
import type * as Expo from 'expo';

import { pl } from '@/shared/i18n/pl';
import { renderWithProviders } from '@/shared/testing/renderWithProviders';

import { MOCK_PENDING_PAYMENT_REQUEST_ID } from '../api/payments.mock';
import { ScanScreen } from './ScanScreen';

interface MockPermission {
  readonly granted: boolean;
  readonly status: PermissionStatus;
  readonly canAskAgain: boolean;
}

let mockPermission: MockPermission | null = null;
const mockRequestPermission = jest.fn(() => Promise.resolve(mockPermission));
let mockOnBarcodeScanned: ((result: { data: string }) => void) | null = null;
let mockScannerSettings: unknown = null;

jest.mock('expo-camera', () => {
  const { View } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    PermissionStatus: jest.requireActual<typeof Expo>('expo').PermissionStatus,
    useCameraPermissions: () => [mockPermission, mockRequestPermission, jest.fn()],
    CameraView: (props: {
      onBarcodeScanned: (result: { data: string }) => void;
      barcodeScannerSettings: unknown;
      accessibilityLabel: string;
    }) => {
      mockOnBarcodeScanned = props.onBarcodeScanned;
      mockScannerSettings = props.barcodeScannerSettings;
      return <View accessibilityLabel={props.accessibilityLabel} />;
    },
  };
});

const ID = MOCK_PENDING_PAYMENT_REQUEST_ID;

beforeEach(() => {
  mockPermission = { granted: false, status: PermissionStatus.UNDETERMINED, canAskAgain: true };
  mockOnBarcodeScanned = null;
  mockScannerSettings = null;
});

afterEach(() => jest.restoreAllMocks());

async function scan(data: string): Promise<void> {
  await act(async () => {
    mockOnBarcodeScanned?.({ data });
    await Promise.resolve();
  });
}

describe('ScanScreen – camera permission (stage 14)', () => {
  it('asks for the camera only after the button is pressed, explaining why', async () => {
    await renderWithProviders(<ScanScreen />, { signedInAs: 'customer' });

    expect(screen.getByText(pl.scan.cameraRationale)).toBeOnTheScreen();
    expect(mockRequestPermission).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: pl.scan.enableCamera }));

    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
  });

  it('after a final refusal explains it, keeps the manual entry and offers the app settings', async () => {
    mockPermission = { granted: false, status: PermissionStatus.DENIED, canAskAgain: false };
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await renderWithProviders(<ScanScreen />, { signedInAs: 'customer' });

    expect(screen.getByText(pl.scan.cameraDenied)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: pl.scan.manualSubmit })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: pl.scan.openSettings }));

    expect(openSettings).toHaveBeenCalled();
  });
});

describe('ScanScreen – scanning (TL-25)', () => {
  beforeEach(() => {
    mockPermission = { granted: true, status: PermissionStatus.GRANTED, canAskAgain: true };
  });

  it('scans QR codes only', async () => {
    await renderWithProviders(<ScanScreen />, { signedInAs: 'customer' });

    expect(screen.getByLabelText(pl.scan.viewfinderLabel)).toBeOnTheScreen();
    expect(mockScannerSettings).toEqual({ barcodeTypes: ['qr'] });
  });

  it.each([`sbank://pay/${ID}`, `sbank://pay/${ID}?amount=1&iban=PL00`, ID])(
    'opens the payment for %s with nothing but the id',
    async (code) => {
      await renderWithProviders(<ScanScreen />, { signedInAs: 'customer' });

      await scan(code);

      expect(useRouter().push).toHaveBeenCalledWith({
        pathname: '/pay/[requestId]',
        params: { requestId: ID, source: 'qr' },
      });
    },
  );

  it.each([
    `https://evil.example/pay/${ID}`,
    'javascript:alert(1)',
    'https://example.com',
    `sbank://pay/../admin`,
    'WIFI:S:net;T:WPA;P:secret;;',
  ])('refuses %s and opens nothing', async (code) => {
    const openUrl = jest.spyOn(Linking, 'openURL');
    await renderWithProviders(<ScanScreen />, { signedInAs: 'customer' });

    await scan(code);

    expect(screen.getByText(pl.scan.qrRejected)).toBeOnTheScreen();
    expect(useRouter().push).not.toHaveBeenCalled();
    expect(openUrl).not.toHaveBeenCalled();
  });

  it('handles the same code once while it stays in view', async () => {
    await renderWithProviders(<ScanScreen />, { signedInAs: 'customer' });

    await scan(ID);
    await scan(ID);

    expect(useRouter().push).toHaveBeenCalledTimes(1);
  });
});

describe('ScanScreen – manual entry', () => {
  it.each([ID, `sbank://pay/${ID}`])(
    'opens the payment request for %s and passes nothing but the id',
    async (input) => {
      await renderWithProviders(<ScanScreen />, { signedInAs: 'customer' });

      await fireEvent.changeText(screen.getByLabelText(pl.scan.manualLabel), input);
      await fireEvent.press(screen.getByRole('button', { name: pl.scan.manualSubmit }));

      expect(useRouter().push).toHaveBeenCalledWith({
        pathname: '/pay/[requestId]',
        params: { requestId: ID, source: 'qr' },
      });
    },
  );

  it('refuses input that is not an id, such as a code carrying an amount', async () => {
    await renderWithProviders(<ScanScreen />, { signedInAs: 'customer' });

    await fireEvent.changeText(
      screen.getByLabelText(pl.scan.manualLabel),
      'pay?amount=100&to=PL42',
    );
    await fireEvent.press(screen.getByRole('button', { name: pl.scan.manualSubmit }));

    expect(screen.getByText(`${pl.common.fieldError}: ${pl.scan.manualInvalid}`)).toBeOnTheScreen();
    expect(useRouter().push).not.toHaveBeenCalled();
  });
});

describe('ScanScreen in the browser on a computer (P-10)', () => {
  it('offers only the manual entry, without the camera', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    mockPermission = { granted: true, status: PermissionStatus.GRANTED, canAskAgain: true };
    await renderWithProviders(<ScanScreen />, { signedInAs: 'customer' });

    expect(screen.queryByLabelText(pl.scan.viewfinderLabel)).toBeNull();
    expect(screen.queryByText(pl.scan.cameraRationale)).toBeNull();
    expect(screen.getByRole('button', { name: pl.scan.manualSubmit })).toBeOnTheScreen();
  });
});

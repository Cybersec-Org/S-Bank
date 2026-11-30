import { act, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Linking } from 'react-native';

import { createSessionStore } from '@/shared/auth/session-store';
import { SessionProvider } from '@/shared/auth/SessionProvider';
import { ApiModeProvider } from '@/shared/config/ApiModeProvider';

import { PaymentLinkCapture } from './PaymentLinkCapture';
import { pendingPayment } from './pending-payment';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
let urlHandler: ((event: { url: string }) => void) | null = null;

beforeEach(() => {
  pendingPayment.clear();
  urlHandler = null;
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  jest.spyOn(Linking, 'addEventListener').mockImplementation((_type, handler) => {
    urlHandler = handler;
    return { remove: jest.fn() } as never;
  });
});

afterEach(() => jest.restoreAllMocks());

async function renderCapture(signedIn = false) {
  const store = createSessionStore({ mockEnabled: true });
  if (signedIn) {
    store.signInAsMock('customer');
  }
  await render(
    <ApiModeProvider mode="mock">
      <QueryClientProvider client={new QueryClient()}>
        <SessionProvider store={store}>
          <PaymentLinkCapture />
        </SessionProvider>
      </QueryClientProvider>
    </ApiModeProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
}

async function open(url: string): Promise<void> {
  await act(async () => {
    urlHandler?.({ url });
    await Promise.resolve();
  });
}

describe('payment link without a session (TL-25, P-21)', () => {
  it('remembers only the id of a link that started the app', async () => {
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(`sbank://pay/${ID}?amount=1`);
    await renderCapture();

    expect(pendingPayment.peek()).toBe(ID);
  });

  it('remembers a link opened while the app runs signed out', async () => {
    await renderCapture();

    await open(`sbank://pay/${ID}`);

    expect(pendingPayment.peek()).toBe(ID);
  });

  it('ignores a rejected link', async () => {
    await renderCapture();

    await open(`https://evil.example/pay/${ID}`);
    await open('sbank://pay/../admin');

    expect(pendingPayment.peek()).toBeNull();
  });

  it('leaves links to the router when a session is open', async () => {
    await renderCapture(true);

    await open(`sbank://pay/${ID}`);

    expect(pendingPayment.peek()).toBeNull();
  });
});

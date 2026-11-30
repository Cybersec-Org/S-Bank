import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppState, type AppStateStatus } from 'react-native';

import { ApiModeProvider } from '@/shared/config/ApiModeProvider';
import { ClockProvider } from '@/shared/config/ClockProvider';

import { duringBrowserAuth } from './browser-auth';
import { BACKGROUND_LOCK_MS } from './session-timers';
import { createSessionStore } from './session-store';
import { SessionProvider } from './SessionProvider';

function makeJwt(payload: Record<string, unknown>): string {
  const part = (obj: Record<string, unknown>) =>
    btoa(JSON.stringify(obj)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return `${part({ alg: 'RS256' })}.${part(payload)}.sig`;
}

const customer = { accessToken: makeJwt({ sub: 'kc-1', realm_access: { roles: ['customer'] } }) };

type Handler = (state: AppStateStatus) => void;
let handlers: Record<string, Handler[]> = {};

async function emit(type: string, state?: AppStateStatus): Promise<void> {
  await act(async () => {
    (handlers[type] ?? []).forEach((handler) => handler(state ?? 'active'));
    await Promise.resolve();
  });
}

let now = 0;

function fakeVault(enabled: boolean) {
  return {
    isAvailable: jest.fn(() => Promise.resolve(true)),
    isEnabled: jest.fn(() => Promise.resolve(enabled)),
    enable: jest.fn(),
    seal: jest.fn(() => Promise.resolve()),
    unlock: jest.fn(),
    clear: jest.fn(() => Promise.resolve()),
  };
}

async function renderPhone({
  biometrics,
  mode = 'live',
}: {
  biometrics: boolean;
  mode?: 'live' | 'mock';
}) {
  const vault = fakeVault(biometrics);
  const store = createSessionStore({ mockEnabled: mode !== 'live', vault });
  const queryClient = new QueryClient();
  queryClient.setQueryData(['accounts'], [{ balance: 1 }]);
  await render(
    <ClockProvider clock={() => new Date(now)}>
      <ApiModeProvider mode={mode}>
        <QueryClientProvider client={queryClient}>
          <SessionProvider store={store} vault={vault as never}>
            {null}
          </SessionProvider>
        </QueryClientProvider>
      </ApiModeProvider>
    </ClockProvider>,
  );
  // The start-up check of the stored session (and the first-run flag) has finished.
  if (mode === 'live') {
    await waitFor(() => expect(vault.isEnabled).toHaveBeenCalled());
  }
  await act(async () => {
    await Promise.resolve();
  });
  if (mode === 'live') {
    await act(() => {
      store.setOidcSession(customer);
      return Promise.resolve();
    });
  } else {
    await act(() => {
      store.signInAsMock('customer');
      return Promise.resolve();
    });
  }
  queryClient.setQueryData(['accounts'], [{ balance: 1 }]);
  return { store, queryClient };
}

beforeEach(async () => {
  now = 1_000_000;
  handlers = {};
  await AsyncStorage.clear();
  await AsyncStorage.setItem('sbank.has-run-before', 'true');
  jest.spyOn(AppState, 'addEventListener').mockImplementation((type, handler) => {
    (handlers[type] ??= []).push(handler);
    return {
      remove: () => {
        handlers[type] = (handlers[type] ?? []).filter((h) => h !== handler);
      },
    };
  });
});

describe('phone: background lock and privacy cover (P-19, TL-19)', () => {
  it('covers the screen as soon as the app leaves the foreground', async () => {
    await renderPhone({ biometrics: true });

    await emit('change', 'inactive');
    expect(screen.getByTestId('privacy-cover')).toBeOnTheScreen();

    await emit('change', 'active');
    expect(screen.queryByTestId('privacy-cover')).toBeNull();
  });

  it('locks after 2 min in the background when biometric unlock is on, and drops cached data', async () => {
    const { store, queryClient } = await renderPhone({ biometrics: true });

    await emit('change', 'background');
    now += BACKGROUND_LOCK_MS;
    await emit('change', 'active');

    expect(store.getState()).toEqual({ status: 'locked' });
    expect(store.getAccessToken()).toBeNull();
    expect(queryClient.getQueryData(['accounts'])).toBeUndefined();
  });

  it('returns without a lock after less than 2 min', async () => {
    const { store } = await renderPhone({ biometrics: true });

    await emit('change', 'background');
    now += BACKGROUND_LOCK_MS - 1_000;
    await emit('change', 'active');

    expect(store.getState().status).toBe('signedIn');
  });

  it('signs out after 2 min in the background without biometric unlock', async () => {
    const { store } = await renderPhone({ biometrics: false });

    await emit('change', 'background');
    now += BACKGROUND_LOCK_MS + 5_000;
    await emit('change', 'active');

    expect(store.getState()).toEqual({ status: 'signedOut', reason: 'background_timeout' });
  });

  it('does not count time spent in the system browser for a step-up', async () => {
    const { store } = await renderPhone({ biometrics: true });
    let finish: () => void = () => undefined;
    const stepUp = duringBrowserAuth(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );

    await emit('change', 'background');
    now += 5 * BACKGROUND_LOCK_MS;
    await emit('change', 'active');
    finish();
    await act(() => stepUp);

    expect(store.getState().status).toBe('signedIn');
  });

  it('changes nothing in the demo mode', async () => {
    const { store } = await renderPhone({ biometrics: true, mode: 'mock' });

    await emit('change', 'background');
    now += 5 * BACKGROUND_LOCK_MS;
    await emit('change', 'active');

    expect(store.getState().status).toBe('signedIn');
    expect(screen.queryByTestId('privacy-cover')).toBeNull();
  });
});

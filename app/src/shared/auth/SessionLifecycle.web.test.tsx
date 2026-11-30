import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiModeProvider } from '@/shared/config/ApiModeProvider';
import { ClockProvider } from '@/shared/config/ClockProvider';

import * as oidc from './oidc';
import { SessionLifecycle as WebSessionLifecycle } from './SessionLifecycle.web';
import { WEB_IDLE_CHECK_MS, WEB_IDLE_TIMEOUT_MS } from './session-timers';
import { createSessionStore } from './session-store';
import { SessionProvider } from './SessionProvider';

function makeJwt(payload: Record<string, unknown>): string {
  const part = (obj: Record<string, unknown>) =>
    btoa(JSON.stringify(obj)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return `${part({ alg: 'RS256' })}.${part(payload)}.sig`;
}

const MIN = 60_000;
let now = 0;

// Under Jest `window` is `globalThis` without DOM events and there is no `document`: give both a real EventTarget.
const windowEvents = new EventTarget();
const fakeDocument = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const globals = globalThis as unknown as Record<string, unknown>;

let idleCheck: (() => void) | null = null;

beforeAll(() => {
  globals.addEventListener = windowEvents.addEventListener.bind(windowEvents);
  globals.removeEventListener = windowEvents.removeEventListener.bind(windowEvents);
  globals.document = fakeDocument;
});

afterAll(() => {
  delete globals.addEventListener;
  delete globals.removeEventListener;
  delete globals.document;
});

beforeEach(async () => {
  jest.spyOn(oidc, 'signOutFromOidc').mockResolvedValue();
  now = 5_000_000;
  idleCheck = null;
  fakeDocument.visibilityState = 'visible';
  await AsyncStorage.setItem('sbank.has-run-before', 'true');
  const realSetInterval = globalThis.setInterval;
  jest.spyOn(globalThis, 'setInterval').mockImplementation(((
    callback: () => void,
    delay?: number,
  ) => {
    if (delay === WEB_IDLE_CHECK_MS) {
      idleCheck = callback;
      return 0;
    }
    return realSetInterval(callback, delay);
  }) as typeof setInterval);
});

async function renderWeb(mode: 'live' | 'mock' = 'live') {
  const vault = {
    isAvailable: jest.fn(() => Promise.resolve(false)),
    isEnabled: jest.fn(() => Promise.resolve(false)),
    enable: jest.fn(),
    seal: jest.fn(),
    unlock: jest.fn(),
    clear: jest.fn(() => Promise.resolve()),
  };
  const store = createSessionStore({ mockEnabled: mode !== 'live', vault });
  await render(
    <ClockProvider clock={() => new Date(now)}>
      <ApiModeProvider mode={mode}>
        <QueryClientProvider client={new QueryClient()}>
          <SessionProvider store={store} vault={vault as never}>
            <WebSessionLifecycle />
          </SessionProvider>
        </QueryClientProvider>
      </ApiModeProvider>
    </ClockProvider>,
  );
  await act(async () => {
    if (mode === 'live') {
      store.setOidcSession({
        accessToken: makeJwt({ sub: 'emp', acr: '2', realm_access: { roles: ['employee'] } }),
        refreshToken: 'refresh-1',
      });
    } else {
      store.signInAsMock('customer');
    }
    await Promise.resolve();
  });
  return store;
}

async function tick(): Promise<void> {
  await act(async () => {
    idleCheck?.();
    await Promise.resolve();
  });
}

async function userActs(type = 'pointerdown'): Promise<void> {
  await act(async () => {
    windowEvents.dispatchEvent(new Event(type));
    await Promise.resolve();
  });
}

describe('web: sign-out after 15 min without activity (P-19)', () => {
  it('signs out locally and in Keycloak after 15 min without activity', async () => {
    const keycloakSignOut = jest.spyOn(oidc, 'signOutFromOidc').mockResolvedValue();
    const store = await renderWeb();

    now += WEB_IDLE_TIMEOUT_MS - 1;
    await tick();
    expect(store.getState().status).toBe('signedIn');

    now += 1;
    await tick();
    expect(store.getState()).toEqual({ status: 'signedOut', reason: 'idle_timeout' });
    expect(keycloakSignOut).toHaveBeenCalledWith(
      expect.objectContaining({ refreshToken: 'refresh-1' }),
    );
  });

  it('activity moves the deadline', async () => {
    const store = await renderWeb();

    now += 10 * MIN;
    await userActs('keydown');
    now += 10 * MIN;
    await tick();
    expect(store.getState().status).toBe('signedIn');

    now += 5 * MIN;
    await tick();
    expect(store.getState().status).toBe('signedOut');
  });

  it('activity after the deadline ends the session instead of extending it (throttled tab)', async () => {
    const store = await renderWeb();

    now += 20 * MIN;
    await userActs();

    expect(store.getState()).toEqual({ status: 'signedOut', reason: 'idle_timeout' });
  });

  it('coming back to a tab hidden for more than 15 min ends the session', async () => {
    const store = await renderWeb();

    fakeDocument.visibilityState = 'hidden';
    now += 16 * MIN;
    fakeDocument.visibilityState = 'visible';
    await act(async () => {
      fakeDocument.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });

    expect(store.getState().status).toBe('signedOut');
  });

  it('changes nothing in the demo mode', async () => {
    const store = await renderWeb('mock');

    now += 60 * MIN;
    await tick();
    await userActs();

    expect(idleCheck).toBeNull();
    expect(store.getState().status).toBe('signedIn');
  });
});

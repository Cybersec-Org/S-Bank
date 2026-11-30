import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View, type AppStateStatus } from 'react-native';

import { useClock } from '@/shared/config/ClockProvider';
import { useIsMockMode } from '@/shared/config/ApiModeProvider';
import { pl } from '@/shared/i18n/pl';
import { Logo, useTheme } from '@/shared/ui';

import { isBrowserAuthPending } from './browser-auth';
import { createBackgroundTimer } from './session-timers';
import { useSession, useSessionStore } from './SessionProvider';

/**
 * Phone, live mode (P-19, TL-19):
 * - the moment the app leaves the foreground a cover hides the screen, so the app switcher shows no balance
 *   (Android also reports `blur` – the switcher opening – before `background`);
 * - after 2 min or more in the background the session is locked (biometric unlock enabled: tokens and cached data
 *   leave memory, the sealed refresh token stays) or ended locally and in Keycloak (no biometrics: the refresh token
 *   lives only in memory and nothing would protect it).
 * Time spent in the system browser for a sign-in or step-up does not count.
 */
export function SessionLifecycle() {
  const theme = useTheme();
  const session = useSession();
  const store = useSessionStore();
  const clock = useClock();
  const mock = useIsMockMode();
  const watching = !mock && session.status === 'signedIn';
  const [covered, setCovered] = useState(false);

  // Read by the AppState listeners, which must not be re-created (that would forget when the app left).
  const latest = useRef({
    biometricsEnabled: session.biometrics.enabled,
    signOut: session.signOut,
  });
  useEffect(() => {
    latest.current = { biometricsEnabled: session.biometrics.enabled, signOut: session.signOut };
  }, [session.biometrics.enabled, session.signOut]);

  useEffect(() => {
    if (!watching) {
      return;
    }
    const timer = createBackgroundTimer(() => clock().getTime());

    function lockOrEnd(): void {
      if (store.getState().status !== 'signedIn') {
        return;
      }
      if (latest.current.biometricsEnabled) {
        store.lock();
      } else {
        latest.current.signOut('background_timeout');
      }
    }

    function onChange(next: AppStateStatus): void {
      if (next === 'active') {
        setCovered(false);
        if (timer.cameToForeground()) {
          lockOrEnd();
        }
        return;
      }
      setCovered(true);
      if (next === 'background') {
        if (isBrowserAuthPending()) {
          timer.reset();
        } else {
          timer.wentToBackground();
        }
      }
    }

    const subscriptions = [AppState.addEventListener('change', onChange)];
    if (Platform.OS === 'android') {
      subscriptions.push(
        AppState.addEventListener('blur', () => setCovered(true)),
        AppState.addEventListener('focus', () => setCovered(false)),
      );
    }
    return () => {
      subscriptions.forEach((subscription) => subscription.remove());
      setCovered(false);
    };
  }, [watching, clock, store]);

  if (!watching || !covered) {
    return null;
  }
  return (
    <View
      accessibilityLabel={pl.lifecycle.coverLabel}
      testID="privacy-cover"
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 1000,
          elevation: 1000,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.bg,
        },
      ]}
    >
      <Logo size={theme.layout.logoSize} />
    </View>
  );
}

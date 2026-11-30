import { useEffect, useRef } from 'react';

import { useClock } from '@/shared/config/ClockProvider';
import { useIsMockMode } from '@/shared/config/ApiModeProvider';

import { createIdleTimer, WEB_IDLE_CHECK_MS } from './session-timers';
import { useSession, useSessionStore } from './SessionProvider';

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

/**
 * Web, live mode (P-19): 15 min without activity (click / touch, key, scroll, coming back to the tab) ends the
 * session locally and in Keycloak, with the `idle_timeout` message on the start screen. Activity after the deadline
 * – e.g. a tab left in the background, whose timers the browser slows down – ends the session instead of extending it.
 */
export function SessionLifecycle() {
  const session = useSession();
  const store = useSessionStore();
  const clock = useClock();
  const mock = useIsMockMode();
  const watching = !mock && session.status === 'signedIn';

  const signOut = useRef(session.signOut);
  useEffect(() => {
    signOut.current = session.signOut;
  }, [session.signOut]);

  useEffect(() => {
    if (!watching || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const timer = createIdleTimer(() => clock().getTime());

    function endIfExpired(): boolean {
      if (!timer.isExpired()) {
        return false;
      }
      if (store.getState().status === 'signedIn') {
        signOut.current('idle_timeout');
      }
      return true;
    }

    function onActivity(): void {
      if (!endIfExpired()) {
        timer.touch();
      }
    }

    function onVisibility(): void {
      if (document.visibilityState === 'visible') {
        onActivity();
      }
    }

    const options = { capture: true, passive: true } as const;
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, onActivity, options));
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(endIfExpired, WEB_IDLE_CHECK_MS);
    return () => {
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, onActivity, options));
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [watching, clock, store]);

  return null;
}

/**
 * Time rules of the session (P-19, `03-polityka-sesji.md`). Pure logic with an injected clock, so tests do not wait.
 * Both timers compare timestamps instead of relying on a long `setTimeout`: a phone suspends JavaScript in the
 * background and a browser throttles timers in hidden tabs.
 */

/** Phone: after this long in the background the session is locked (biometrics) or ended (no biometrics). */
export const BACKGROUND_LOCK_MS = 2 * 60 * 1000;

/** Web: after this long without user activity the session is ended, locally and in Keycloak. */
export const WEB_IDLE_TIMEOUT_MS = 15 * 60 * 1000;

/** Web: how often the idle deadline is checked while the tab is open. */
export const WEB_IDLE_CHECK_MS = 30 * 1000;

type Now = () => number;

export interface BackgroundTimer {
  /** The app left the foreground; the first call counts, repeated calls (inactive → background) do not. */
  readonly wentToBackground: () => void;
  /** Back in the foreground: `true` when the background time reached the limit. Resets the timer. */
  readonly cameToForeground: () => boolean;
  /** Forget the background period (e.g. it was a sign-in in the system browser). */
  readonly reset: () => void;
}

export function createBackgroundTimer(now: Now, lockAfterMs = BACKGROUND_LOCK_MS): BackgroundTimer {
  let since: number | null = null;
  return {
    wentToBackground: () => {
      since ??= now();
    },
    cameToForeground: () => {
      if (since === null) {
        return false;
      }
      const elapsed = now() - since;
      since = null;
      return elapsed >= lockAfterMs;
    },
    reset: () => {
      since = null;
    },
  };
}

export interface IdleTimer {
  /** User activity: moves the deadline. */
  readonly touch: () => void;
  readonly isExpired: () => boolean;
}

export function createIdleTimer(now: Now, timeoutMs = WEB_IDLE_TIMEOUT_MS): IdleTimer {
  let lastActivity = now();
  return {
    touch: () => {
      lastActivity = now();
    },
    isExpired: () => now() - lastActivity >= timeoutMs,
  };
}

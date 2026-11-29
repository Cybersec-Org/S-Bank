import {
  BACKGROUND_LOCK_MS,
  createBackgroundTimer,
  createIdleTimer,
  WEB_IDLE_TIMEOUT_MS,
} from './session-timers';

describe('session time limits (P-19)', () => {
  let now = 0;
  const clock = () => now;

  beforeEach(() => {
    now = 1_000_000;
  });

  describe('background lock (phone, 2 min)', () => {
    it('locks after 2 min in the background, not before', () => {
      const timer = createBackgroundTimer(clock);
      timer.wentToBackground();
      now += BACKGROUND_LOCK_MS - 1;
      expect(timer.cameToForeground()).toBe(false);

      timer.wentToBackground();
      now += BACKGROUND_LOCK_MS;
      expect(timer.cameToForeground()).toBe(true);
    });

    it('counts from the first background event (inactive → background)', () => {
      const timer = createBackgroundTimer(clock);
      timer.wentToBackground();
      now += 90_000;
      timer.wentToBackground();
      now += 30_000;

      expect(timer.cameToForeground()).toBe(true);
    });

    it('does nothing without a background period, and after a reset', () => {
      const timer = createBackgroundTimer(clock);
      expect(timer.cameToForeground()).toBe(false);

      timer.wentToBackground();
      timer.reset();
      now += 10 * BACKGROUND_LOCK_MS;
      expect(timer.cameToForeground()).toBe(false);
    });
  });

  describe('idle limit (web, 15 min)', () => {
    it('expires 15 min after the last activity', () => {
      const timer = createIdleTimer(clock);
      now += 10 * 60_000;
      timer.touch();
      now += WEB_IDLE_TIMEOUT_MS - 1;
      expect(timer.isExpired()).toBe(false);

      now += 1;
      expect(timer.isExpired()).toBe(true);
    });
  });
});

/**
 * Sign-in or step-up in the system browser is in progress. On a phone the app is in the background meanwhile; that
 * period must not count towards the background lock (P-19), or a slow Passkey step-up would lock the session.
 */
let pending = 0;

export function isBrowserAuthPending(): boolean {
  return pending > 0;
}

export async function duringBrowserAuth<T>(run: () => Promise<T>): Promise<T> {
  pending += 1;
  try {
    return await run();
  } finally {
    pending -= 1;
  }
}

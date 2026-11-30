/**
 * A payment link opened without a session (TL-25, P-21): only the request id is kept, in memory only, until the
 * customer signs in and the payment screen takes it. Never written to storage; the web sign-in carries it across
 * its page reload in the existing single-use `returnTo` (P-17).
 */
let pendingRequestId: string | null = null;

export const pendingPayment = {
  remember: (requestId: string): void => {
    pendingRequestId = requestId;
  },
  peek: (): string | null => pendingRequestId,
  clear: (): void => {
    pendingRequestId = null;
  },
};

import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { RepositoriesProvider } from '@/shared/api/RepositoriesProvider';
import { createQueryClient } from '@/shared/api/query-client';
import { SessionProvider } from '@/shared/auth/SessionProvider';
import { ApiModeProvider } from '@/shared/config/ApiModeProvider';
import { ErrorBoundary } from '@/shared/ErrorBoundary';
import { PaymentLinkCapture } from '@/shared/navigation/PaymentLinkCapture';
import { FontGate, ThemeProvider } from '@/shared/ui';

interface AppProvidersProps {
  readonly children: ReactNode;
}

/**
 * Fonts → safe area → theme → API mode → query cache → session (+ payment link capture, P-21) → repositories →
 * error boundary.
 */
export function AppProviders({ children }: AppProvidersProps) {
  const [queryClient] = useState(createQueryClient);
  return (
    <FontGate>
      <SafeAreaProvider>
        <ThemeProvider>
          <ApiModeProvider>
            <QueryClientProvider client={queryClient}>
              <SessionProvider>
                <PaymentLinkCapture />
                <RepositoriesProvider>
                  <ErrorBoundary>{children}</ErrorBoundary>
                </RepositoriesProvider>
              </SessionProvider>
            </QueryClientProvider>
          </ApiModeProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </FontGate>
  );
}

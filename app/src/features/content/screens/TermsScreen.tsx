import { pl } from '@/shared/i18n/pl';
import { AsyncBoundary, Screen, Text } from '@/shared/ui';

import { TermsDocument } from '../components/TermsDocument';
import { useTermsQuery } from '../hooks/useTermsQuery';

/** SR-12 / etap 16: the terms from `GET /public/terms` in a locked-down document viewer (P-24). */
export function TermsScreen() {
  const termsQuery = useTermsQuery();
  const terms = termsQuery.data;

  return (
    <Screen scroll={false} fill>
      <AsyncBoundary
        isLoading={termsQuery.isPending}
        error={termsQuery.error}
        isEmpty={terms === undefined}
        onRetry={() => void termsQuery.refetch()}
      >
        {terms === undefined ? null : (
          <>
            <Text variant="caption" tone="muted">
              {pl.terms.versionInfo(terms.version, terms.updatedAt)}
            </Text>
            <TermsDocument html={terms.html} />
          </>
        )}
      </AsyncBoundary>
    </Screen>
  );
}

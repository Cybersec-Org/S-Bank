import { useQuery } from '@tanstack/react-query';

import { useRepositories } from '@/shared/api/RepositoriesProvider';

export const termsKeys = {
  all: ['terms'] as const,
};

export function useTermsQuery() {
  const { content } = useRepositories();
  return useQuery({
    queryKey: termsKeys.all,
    queryFn: () => content.getTerms(),
  });
}

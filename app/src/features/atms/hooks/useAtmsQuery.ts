import { useQuery } from '@tanstack/react-query';

import { useRepositories } from '@/shared/api/RepositoriesProvider';

import type { AtmQuery } from '../api/atms.repository';
import { atmsKeys } from '../model/query-keys';

/** ATMs of a city or around the user. Sorting happens on the screen: by distance when located. */
export function useAtmsQuery(query: AtmQuery) {
  const { atms } = useRepositories();
  return useQuery({
    queryKey: atmsKeys.list(query),
    queryFn: () => atms.listAtms(query),
  });
}

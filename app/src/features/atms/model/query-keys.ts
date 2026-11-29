import type { AtmQuery } from '../api/atms.repository';

export const atmsKeys = {
  all: ['atms'] as const,
  /** Around the user the key keeps the position rounded to ~110 m, in memory only. */
  list: (query: AtmQuery) =>
    'near' in query
      ? ([
          ...atmsKeys.all,
          'near',
          query.near.latitude.toFixed(3),
          query.near.longitude.toFixed(3),
        ] as const)
      : ([...atmsKeys.all, 'city', query.city ?? 'all'] as const),
};

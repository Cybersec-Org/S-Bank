import type { AtmList, GeoPoint } from '../model/atm';

/**
 * What to list: ATMs of a city (`null` = the S-Bank directory), or ATMs around the user's approximate position –
 * sent only after location consent (P-23).
 */
export type AtmQuery = { readonly city: string | null } | { readonly near: GeoPoint };

export interface AtmsRepository {
  listAtms: (query: AtmQuery) => Promise<AtmList>;
}

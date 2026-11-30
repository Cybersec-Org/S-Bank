import { z } from 'zod';

import type { HttpTransport } from '@/shared/api/http';

import type { AtmQuery, AtmsRepository } from './atms.repository';

/**
 * `GET /public/atms` (AtmsDto). With a city the request carries its name; around the user (P-23) the approximate
 * position, only after consent. ATM coordinates are range-checked.
 */
const apiAtmsSchema = z.object({
  source: z.string(),
  city: z.string(),
  atms: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      operator: z.string(),
      city: z.string(),
      street: z.string(),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      cashAvailable: z.boolean(),
    }),
  ),
});

/** The API answers `ALL` without a city and `NEAR` for a search around a point. */
const NO_CITY = new Set(['ALL', 'NEAR']);

/** Five decimals ≈ 1 m: more is noise from an approximate fix and would only reveal more. */
function atmsPath(query: AtmQuery): string {
  if ('near' in query) {
    return `/public/atms?lat=${query.near.latitude.toFixed(5)}&lng=${query.near.longitude.toFixed(5)}`;
  }
  return query.city === null
    ? '/public/atms'
    : `/public/atms?city=${encodeURIComponent(query.city)}`;
}

export function createHttpAtmsRepository(transport: HttpTransport): AtmsRepository {
  return {
    async listAtms(query) {
      const data = await transport.requestJson(atmsPath(query), apiAtmsSchema);
      return {
        city: NO_CITY.has(data.city) ? null : data.city,
        atms: data.atms.map((atm) => ({
          id: atm.id,
          name: atm.name,
          operator: atm.operator,
          city: atm.city,
          address: atm.street === '' ? atm.city : `${atm.street}, ${atm.city}`,
          position: { latitude: atm.lat, longitude: atm.lng },
          cashAvailable: atm.cashAvailable,
        })),
      };
    },
  };
}

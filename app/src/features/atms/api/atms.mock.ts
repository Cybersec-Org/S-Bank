import { mockUuid } from '@/shared/api/mock/mock-data';
import {
  createMockRunner,
  resolveMockOptions,
  type MockOptions,
} from '@/shared/api/mock/mock-runner';

import type { Atm } from '../model/atm';
import type { AtmsRepository } from './atms.repository';

/**
 * Fictional ATMs. Their coordinates lie around central Katowice, so on a phone the distances computed from the
 * user's location (P-22) look plausible; names and addresses are made up.
 */
const MOCK_ATMS: readonly Atm[] = [
  {
    id: mockUuid(801),
    name: 'Bankomat S-Bank Rynek',
    operator: 'S-Bank',
    city: 'Miasto Testowe',
    address: 'ul. Przykładowa 1, Miasto Testowe',
    position: { latitude: 50.2592, longitude: 19.0218 },
    cashAvailable: true,
  },
  {
    id: mockUuid(802),
    name: 'Bankomat S-Bank Dworzec',
    operator: 'S-Bank',
    city: 'Miasto Testowe',
    address: 'pl. Dworcowy 2, Miasto Testowe',
    position: { latitude: 50.2577, longitude: 19.0168 },
    cashAvailable: true,
  },
  {
    id: mockUuid(803),
    name: 'Bankomat S-Bank Galeria',
    operator: 'S-Bank',
    city: 'Miasto Testowe',
    address: 'al. Demonstracyjna 15, Miasto Testowe',
    position: { latitude: 50.2675, longitude: 19.0264 },
    cashAvailable: false,
  },
  {
    id: mockUuid(804),
    name: 'Bankomat S-Bank Uczelnia',
    operator: 'S-Bank',
    city: 'Miasto Testowe',
    address: 'ul. Wzorcowa 7, Miasto Testowe',
    position: { latitude: 50.2876, longitude: 19.0101 },
    cashAvailable: true,
  },
];

export function createMockAtmsRepository(partialOptions?: Partial<MockOptions>): AtmsRepository {
  const runner = createMockRunner(resolveMockOptions(partialOptions));
  return {
    listAtms: (query) =>
      runner.run(() => ({
        city: 'city' in query ? query.city : null,
        atms: runner.empty ? [] : MOCK_ATMS,
      })),
  };
}

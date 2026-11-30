import type { Atm } from './atm';
import { sortByDistance } from './atm';
import { distanceMeters, withDistances } from './geo';

const KATOWICE_RYNEK = { latitude: 50.2584, longitude: 19.0215 };
const GLIWICE_RYNEK = { latitude: 50.2944, longitude: 18.6658 };
const KRAKOW_RYNEK = { latitude: 50.0617, longitude: 19.9373 };

describe('distanceMeters (haversine, on the phone)', () => {
  it('is zero for the same point', () => {
    expect(distanceMeters(KATOWICE_RYNEK, KATOWICE_RYNEK)).toBe(0);
  });

  it('matches known straight-line distances (Katowice–Gliwice ≈ 25.6 km, Katowice–Kraków ≈ 68.8 km)', () => {
    expect(distanceMeters(KATOWICE_RYNEK, GLIWICE_RYNEK)).toBeGreaterThan(25_400);
    expect(distanceMeters(KATOWICE_RYNEK, GLIWICE_RYNEK)).toBeLessThan(25_700);
    expect(distanceMeters(KATOWICE_RYNEK, KRAKOW_RYNEK)).toBeGreaterThan(68_400);
    expect(distanceMeters(KATOWICE_RYNEK, KRAKOW_RYNEK)).toBeLessThan(69_200);
  });

  it('is symmetric and whole metres', () => {
    const there = distanceMeters(KATOWICE_RYNEK, KRAKOW_RYNEK);
    expect(distanceMeters(KRAKOW_RYNEK, KATOWICE_RYNEK)).toBe(there);
    expect(Number.isInteger(there)).toBe(true);
  });

  it('measures short distances in metres', () => {
    // 0.001° of latitude ≈ 111 m.
    expect(distanceMeters(KATOWICE_RYNEK, { ...KATOWICE_RYNEK, latitude: 50.2594 })).toBe(111);
  });
});

describe('ATMs sorted by distance from the user', () => {
  const atm = (id: string, latitude: number, longitude: number): Atm => ({
    id,
    name: id,
    operator: 'S-Bank',
    city: 'Katowice',
    address: '',
    position: { latitude, longitude },
    cashAvailable: true,
  });

  it('computes each distance and sorts with sortByDistance', () => {
    const atms = [atm('far', 50.29, 18.67), atm('near', 50.259, 19.022), atm('mid', 50.27, 19.03)];

    const sorted = sortByDistance(withDistances(atms, KATOWICE_RYNEK));

    expect(sorted.map((row) => row.id)).toEqual(['near', 'mid', 'far']);
    expect(sorted[0]?.distanceMeters).toBeLessThan(100);
  });
});

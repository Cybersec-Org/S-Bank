import { jest } from '@jest/globals';
import { BadRequestException, Logger } from '@nestjs/common';
import {
  DEFAULT_NEAR_RADIUS_METERS,
  MAX_NEAR_RADIUS_METERS,
  parseAtmsQuery,
} from './atms-query.js';
import { PublicService } from './public.service.js';

const LAT = 50.25843;
const LNG = 19.02152;

function nominatimResponse(places: unknown[]): Response {
  return new Response(JSON.stringify(places), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** A Nominatim `jsonv2` place for an ATM without its own name. */
const node = {
  place_id: 123,
  lat: '50.2599',
  lon: '19.0216',
  name: '',
  category: 'amenity',
  type: 'atm',
  address: { road: '3 Maja', house_number: '30', city: 'Katowice' },
  extratags: { operator: 'PKO BP' },
};
/** A text match that is not an ATM – dropped. */
const notAnAtm = { ...node, place_id: 9, type: 'arts_centre', name: 'Galeria ATM' };

describe('ATMs around a point (P-23)', () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch>;
  let logSpy: jest.SpiedFunction<Logger['log']>;
  let warnSpy: jest.SpiedFunction<Logger['warn']>;

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  function loggedText(): string {
    return [...logSpy.mock.calls, ...warnSpy.mock.calls]
      .map((call) => JSON.stringify(call))
      .join(' ');
  }

  it('asks Nominatim for ATMs in a box of ±radius around the point and keeps only ATMs', async () => {
    fetchSpy.mockResolvedValue(nominatimResponse([node, notAnAtm]));

    const result = await new PublicService().getAtmsNear(LAT, LNG, 5000);

    const url = new URL(String(fetchSpy.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search');
    expect(url.searchParams.get('q')).toBe('atm');
    expect(url.searchParams.get('bounded')).toBe('1');
    const [west, north, east, south] = (url.searchParams.get('viewbox') ?? '')
      .split(',')
      .map(Number);
    expect(north! - LAT).toBeCloseTo(5000 / 111_320, 4);
    expect(LAT - south!).toBeCloseTo(5000 / 111_320, 4);
    expect(east! - LNG).toBeGreaterThan(north! - LAT);
    expect(LNG - west!).toBeCloseTo(east! - LNG, 4);
    expect(result).toEqual({
      source: 'osm_nominatim_near',
      city: 'NEAR',
      atms: [
        {
          id: 'osm-123',
          name: 'Bankomat PKO BP',
          operator: 'PKO BP',
          city: 'Katowice',
          street: '3 Maja 30',
          lat: 50.2599,
          lng: 19.0216,
          cashAvailable: true,
        },
      ],
    });
  });

  it('never writes the coordinates to the log – also when Nominatim fails', async () => {
    fetchSpy.mockResolvedValueOnce(nominatimResponse([node]));
    await new PublicService().getAtmsNear(LAT, LNG, 5000);
    fetchSpy.mockRejectedValueOnce(new TypeError('fetch failed'));
    await new PublicService().getAtmsNear(LAT, LNG, 5000);

    expect(loggedText()).not.toMatch(/50\.25|19\.02/);
  });

  it('widens the search once when nothing is in range', async () => {
    fetchSpy
      .mockResolvedValueOnce(nominatimResponse([]))
      .mockResolvedValueOnce(nominatimResponse([node]));

    const result = await new PublicService().getAtmsNear(LAT, LNG, 2000);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const widened = new URL(String(fetchSpy.mock.calls[1]?.[0])).searchParams.get('viewbox') ?? '';
    expect(Number(widened.split(',')[1]) - LAT).toBeCloseTo(MAX_NEAR_RADIUS_METERS / 111_320, 4);
    expect(result.atms).toHaveLength(1);
  });

  it('falls back to the S-Bank directory when Nominatim is unavailable', async () => {
    fetchSpy.mockResolvedValue(new Response('busy', { status: 429 }));

    const result = await new PublicService().getAtmsNear(LAT, LNG, 5000);

    expect(result.source).toBe('fallback');
    expect(result.atms.length).toBeGreaterThan(0);
  });

  it('answers a nearby point (within ~110 m) from the cache', async () => {
    fetchSpy.mockResolvedValue(nominatimResponse([node]));
    const service = new PublicService();

    // Both points round to 50.258 / 19.021 (about 20 m apart).
    await service.getAtmsNear(50.2581, 19.0211, 5000);
    const again = await service.getAtmsNear(50.2583, 19.0213, 5000);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(again.source).toBe('osm_cache');
  });

  it('keeps the cache bounded, so random coordinates cannot exhaust memory', async () => {
    fetchSpy.mockImplementation(() => Promise.resolve(nominatimResponse([node])));
    const service = new PublicService();

    for (let i = 0; i < 520; i += 1) {
      await service.getAtmsNear(40 + i / 100, 10, 5000);
    }

    const cache = (service as unknown as { atmCache: Map<string, unknown> }).atmCache;
    expect(cache.size).toBeLessThanOrEqual(500);
  });
});

describe('GET /public/atms parameters (P-23)', () => {
  it('searches around a point with the default radius', () => {
    expect(parseAtmsQuery(undefined, '50.2584', '19.0215', undefined)).toEqual({
      kind: 'near',
      lat: 50.2584,
      lng: 19.0215,
      radius: DEFAULT_NEAR_RADIUS_METERS,
    });
  });

  it('keeps the city search unchanged', () => {
    expect(parseAtmsQuery('Katowice', undefined, undefined, undefined)).toEqual({
      kind: 'city',
      city: 'Katowice',
    });
    expect(parseAtmsQuery(undefined, undefined, undefined, undefined)).toEqual({
      kind: 'city',
      city: undefined,
    });
  });

  it.each([
    ['only lat', ['50.1', undefined, undefined]],
    ['lat out of range', ['91', '19', undefined]],
    ['lng out of range', ['50', '181', undefined]],
    ['not a number', ['abc', '19', undefined]],
    ['an exponent', ['1e2', '19', undefined]],
    ['radius too large', ['50', '19', '20000']],
    ['radius too small', ['50', '19', '10']],
    ['radius not whole', ['50', '19', '500.5']],
  ] as const)('refuses %s', (_case, [lat, lng, radius]) => {
    expect(() => parseAtmsQuery(undefined, lat, lng, radius)).toThrow(BadRequestException);
  });

  it('refuses a city together with coordinates', () => {
    expect(() => parseAtmsQuery('Katowice', '50', '19', undefined)).toThrow(BadRequestException);
  });

  it('refuses a radius without coordinates', () => {
    expect(() => parseAtmsQuery(undefined, undefined, undefined, '5000')).toThrow(
      BadRequestException,
    );
  });
});

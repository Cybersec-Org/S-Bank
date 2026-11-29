import { createHttpTransport } from '@/shared/api/http';

import { createHttpAtmsRepository } from './atms.http';

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const apiAtm = {
  id: 'atm-ktw-1',
  name: 'S-Bankomat Galeria Katowicka',
  operator: 'S-Bank',
  city: 'Katowice',
  street: '3 Maja 30',
  lat: 50.2599,
  lng: 19.0216,
  cashAvailable: true,
};

function repository(body: unknown) {
  const fetchImpl = jest.fn((_url: string, _init?: RequestInit) => Promise.resolve(json(body)));
  const transport = createHttpTransport({
    getAccessToken: () => undefined,
    baseUrl: 'http://api.test',
    fetch: fetchImpl as unknown as typeof fetch,
  });
  return { atms: createHttpAtmsRepository(transport), fetchImpl };
}

describe('ATMs over HTTP (GET /public/atms, P-22, P-23)', () => {
  it('asks for a city by name only and maps the coordinates', async () => {
    const { atms, fetchImpl } = repository({
      source: 'osm_cache',
      city: 'Dąbrowa Górnicza',
      atms: [apiAtm],
    });

    const list = await atms.listAtms({ city: 'Dąbrowa Górnicza' });

    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      'http://api.test/public/atms?city=D%C4%85browa%20G%C3%B3rnicza',
    );
    expect(list).toEqual({
      city: 'Dąbrowa Górnicza',
      atms: [
        {
          id: 'atm-ktw-1',
          name: 'S-Bankomat Galeria Katowicka',
          operator: 'S-Bank',
          city: 'Katowice',
          address: '3 Maja 30, Katowice',
          position: { latitude: 50.2599, longitude: 19.0216 },
          cashAvailable: true,
        },
      ],
    });
  });

  it('asks without a city for the S-Bank directory', async () => {
    const { atms, fetchImpl } = repository({ source: 'sbank_directory', city: 'ALL', atms: [] });

    await expect(atms.listAtms({ city: null })).resolves.toEqual({ city: null, atms: [] });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('http://api.test/public/atms');
  });

  it('a city search sends no position', async () => {
    const { atms, fetchImpl } = repository({ source: 'osm_cache', city: 'Katowice', atms: [] });

    await atms.listAtms({ city: 'Katowice' });

    expect(String(fetchImpl.mock.calls[0]?.[0])).not.toMatch(/lat|lng|lon/i);
  });

  it('around the user sends the approximate position, at most 5 decimals (P-23)', async () => {
    const { atms, fetchImpl } = repository({
      source: 'osm_overpass_api',
      city: 'NEAR',
      atms: [apiAtm],
    });

    const list = await atms.listAtms({ near: { latitude: 50.258412345, longitude: 19.021534567 } });

    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      'http://api.test/public/atms?lat=50.25841&lng=19.02153',
    );
    expect(list.city).toBeNull();
    expect(list.atms).toHaveLength(1);
  });

  it('rejects coordinates out of range', async () => {
    const { atms } = repository({ source: 'x', city: 'Katowice', atms: [{ ...apiAtm, lat: 123 }] });

    await expect(atms.listAtms({ city: 'Katowice' })).rejects.toBeDefined();
  });
});

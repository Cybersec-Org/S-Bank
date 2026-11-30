import { createFakeDevApi, FAKE_DEV_API_URL } from '@/shared/testing/fake-dev-api';

import { createHybridRepositories, createRepositories } from './repositories';

const getAcr = () => '1' as const;

describe('createRepositories', () => {
  it('serves demo data in mock mode', async () => {
    const repositories = createRepositories({ mode: 'mock', getAcr });

    await expect(repositories.rates.getRatesTable()).resolves.toMatchObject({
      rates: expect.any(Array) as unknown,
    });
  });

  it('never falls back to demo data in live mode', async () => {
    // ATMs talk to the API (P-22): with no API reachable the call fails instead of returning demo ATMs.
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new TypeError('Network request failed'));
    const repositories = createRepositories({ mode: 'live', getAcr });

    await expect(repositories.atms.listAtms({ city: null })).rejects.toBeDefined();
    expect(fetchSpy).toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect(repositories.accounts.listAccounts).toBeDefined();
    expect(repositories.transfers.getDraft).toBeDefined();
    expect(repositories.rates.getRatesTable).toBeDefined();
  });

  it('uses the dev API for screens it supports and demo data for the rest in hybrid mode', async () => {
    const { transport, requests } = createFakeDevApi({
      'GET /public/rates': { body: { effectiveDate: '2026-11-10', rates: [] } },
    });
    const repositories = createHybridRepositories(getAcr, transport);

    await expect(repositories.rates.getRatesTable()).resolves.toMatchObject({ rates: [] });
    await expect(repositories.recipients.listRecipients()).resolves.not.toHaveLength(0);
    expect(requests.map((request) => request.url)).toEqual([`${FAKE_DEV_API_URL}/public/rates`]);
  });

  it('refuses hybrid mode without the API address and identity', () => {
    expect(() => createRepositories({ mode: 'hybrid', getAcr })).toThrow(/Hybrid/);
  });
});

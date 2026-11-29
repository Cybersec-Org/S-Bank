import { createHttpTransport } from '@/shared/api/http';

import { createHttpContentRepository } from './terms.http';

function repository(body: unknown) {
  const fetchImpl = jest.fn((_url: string, _init?: RequestInit) =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
  const transport = createHttpTransport({
    getAccessToken: () => undefined,
    baseUrl: 'http://api.test',
    fetch: fetchImpl as unknown as typeof fetch,
  });
  return { content: createHttpContentRepository(transport), fetchImpl };
}

describe('terms over HTTP (GET /public/terms, P-24)', () => {
  it('reads the terms document', async () => {
    const terms = { version: '2026.11', updatedAt: '2026-11-17', html: '<p>Regulamin</p>' };
    const { content, fetchImpl } = repository(terms);

    await expect(content.getTerms()).resolves.toEqual(terms);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('http://api.test/public/terms');
  });

  it('refuses an oversized document', async () => {
    const { content } = repository({
      version: '1',
      updatedAt: '2026-11-17',
      html: 'x'.repeat(200_001),
    });

    await expect(content.getTerms()).rejects.toBeDefined();
  });
});

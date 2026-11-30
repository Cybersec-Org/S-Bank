import {
  createMockRunner,
  resolveMockOptions,
  type MockOptions,
} from '@/shared/api/mock/mock-runner';

import type { ContentRepository, TermsDocument } from './terms.repository';

/** Demo terms. The links are there to show that none of them opens inside the app (P-24). */
const MOCK_TERMS: TermsDocument = {
  version: 'demo-1',
  updatedAt: '2026-11-17',
  html: `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Regulamin S-Bank (demonstracyjny)</title>
  <style>
    body { font-family: sans-serif; padding: 16px; line-height: 1.5; }
    h1 { font-size: 1.25rem; }
    h2 { font-size: 1rem; margin-top: 1rem; }
  </style>
</head>
<body>
  <h1>Regulamin S-Bank (wersja demonstracyjna)</h1>
  <p><a href="#bezpieczenstwo">Przejdź do §2</a></p>
  <h2>§1. Postanowienia ogólne</h2>
  <p>1. Regulamin określa zasady korzystania z bankowości elektronicznej S-Bank.</p>
  <p>2. Linki poniżej służą do sprawdzenia, że żaden nie otwiera się w aplikacji:
    <a href="https://www.example.com/">strona zewnętrzna</a>,
    <a href="tel:+48000000000">telefon</a>,
    <a href="javascript:alert(1)">skrypt</a>.</p>
  <h2 id="bezpieczenstwo">§2. Bezpieczeństwo</h2>
  <p>1. Bank nigdy nie prosi o podanie hasła ani kodu w wiadomości e-mail lub SMS.</p>
  <p>2. Przelewy od 1 000,00 PLN wymagają potwierdzenia kluczem dostępu.</p>
</body>
</html>`,
};

export function createMockContentRepository(
  partialOptions?: Partial<MockOptions>,
): ContentRepository {
  const runner = createMockRunner(resolveMockOptions(partialOptions));
  return {
    getTerms: () => runner.run(() => MOCK_TERMS),
  };
}

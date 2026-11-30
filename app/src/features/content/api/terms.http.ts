import { z } from 'zod';

import type { HttpTransport } from '@/shared/api/http';

import type { ContentRepository } from './terms.repository';

/** Generous for a terms document, small enough that a broken or hostile answer cannot flood the viewer. */
const MAX_TERMS_HTML_LENGTH = 200_000;

/** `GET /public/terms` (TermsDto). */
const apiTermsSchema = z.object({
  version: z.string().min(1).max(32),
  updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  html: z.string().min(1).max(MAX_TERMS_HTML_LENGTH),
});

export function createHttpContentRepository(transport: HttpTransport): ContentRepository {
  return {
    getTerms: () => transport.requestJson('/public/terms', apiTermsSchema),
  };
}

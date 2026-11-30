export interface TermsDocument {
  readonly version: string;
  /** ISO date, e.g. `2026-11-17`. */
  readonly updatedAt: string;
  /** Static HTML, shown only in the locked-down viewer (`TermsDocument`). */
  readonly html: string;
}

export interface ContentRepository {
  getTerms: () => Promise<TermsDocument>;
}

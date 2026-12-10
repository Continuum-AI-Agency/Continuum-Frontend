// Continuum Live — the Backend mapper seam (type-only).
//
// A mapper performs the real read behind one catalog type and returns a LiveEnvelope whose data
// matches the entry's archetype schema. It never throws for an expected absence (no account, no
// data): that is a `missing` envelope. It may throw on a bug; the service turns that into an
// `unavailable` envelope with reasonCode `read_failed`.

import type { LiveLocale } from './catalog';
import type { LiveEnvelope } from './envelope';
import type { LiveParams } from './module';

export type LiveMapperContext = {
  brandId: string;
  userId: string;
  params: LiveParams;
  /** The caller's Supabase JWT, for reads that run as the user. Absent in system contexts. */
  accessToken?: string;
  /**
   * The language the module's labels are written in: the reader's when a person placed it, the
   * brand's default (Spanish) otherwise. The stored envelope is shared, so it is one language.
   */
  locale?: LiveLocale;
};

export type LiveMapper = (ctx: LiveMapperContext) => Promise<LiveEnvelope<unknown>>;

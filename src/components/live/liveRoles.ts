'use client';

// What a role may do in Live, read for presentation only: the Backend decides, and refuses in one
// line. Every member reads the same Live (owner 2026-12-30); a control a role cannot use shows
// disabled, with one line saying why. Only a call (and its transcript) never reaches the brand's
// client (owner 2026-12-17), so its controls stay out of a client's sight.

import { useBrandRole } from '@/lib/library/useBrandRole';

/** The roles that propose and save in Live: an operator and above. */
const WRITERS: ReadonlySet<string> = new Set(['owner', 'admin', 'operator']);

/** The reader's role on the brand, widened: the brand_role read also answers `client`. */
function useReaderRole(brandId: string): string | null | undefined {
  return useBrandRole(brandId);
}

/**
 * Whether the reader proposes and saves in Live. While the role loads it reads as yes: the
 * Backend still decides, and the team never sees its controls flash disabled.
 */
export function useLiveWriter(brandId: string): boolean {
  const role = useReaderRole(brandId);
  return role === undefined || (role !== null && WRITERS.has(role));
}

/** The brand's client: the one reader a call never reaches. */
export function useIsClientReader(brandId: string): boolean {
  return useReaderRole(brandId) === 'client';
}

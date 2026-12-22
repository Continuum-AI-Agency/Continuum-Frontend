import { z } from 'zod';

const idSchema = z.string().uuid();

type LiveHandoffInput = {
  brandId: string;
  canvasId?: string;
  accessibleBrandIds: readonly string[];
};

/**
 * Where an "Open in Live" link from the MCP panel lands. The link names the brand the Claude
 * conversation reads; the browser carries its own Continuum session, which can be another
 * account. `open` switches the web app to the brand; `no_access` is that other account, which
 * gets told so instead of an empty board; `invalid` is a malformed link.
 */
export type LiveHandoff =
  | { kind: 'open'; brandId: string; destination: string }
  | { kind: 'no_access' }
  | { kind: 'invalid' };

export function resolveLiveHandoff(input: LiveHandoffInput): LiveHandoff {
  if (!idSchema.safeParse(input.brandId).success) return { kind: 'invalid' };
  if (input.canvasId && !idSchema.safeParse(input.canvasId).success) return { kind: 'invalid' };
  if (!input.accessibleBrandIds.includes(input.brandId)) return { kind: 'no_access' };
  const destination = input.canvasId
    ? `/dashboard?${new URLSearchParams({ canvas: input.canvasId })}`
    : '/dashboard';
  return { kind: 'open', brandId: input.brandId, destination };
}

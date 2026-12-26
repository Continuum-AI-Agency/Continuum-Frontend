// One way into Jaina with a question already written. Contextual entry points (an
// Optimizer row, a portfolio card, a saved dashboard's refresh) all build the same href,
// and the Jaina page (/jaina, one Jaina for paid and organic) reads the `prompt` param on open.
//
// A question asked from one platform's view (the Optimizer's Google or TikTok tab) carries that
// platform as `platform`, so the turn is scoped to it. The param sits before `prompt`, which
// stays last: the prompt is the long, encoded part, and readers split on it.
//
// A prepared question (an Ask-Jaina chip) is a fresh ask, so it carries `new=1`: the Jaina page
// opens a new conversation for it instead of appending it to the most recent one.
//
// The old homes (/scale?tab=jaina, /organic?tab=agent) redirect here server-side
// (`legacyJainaHref`), so a link already sent keeps working.

import { type PlatformId, PlatformIdSchema } from '@continuum/contracts';

/** Jaina's own page. */
export const JAINA_PATH = '/jaina';

export function jainaPromptHref(
  prompt: string,
  platform?: PlatformId | null,
  options: { newConversation?: boolean } = {},
): string {
  const params = [
    platform ? `platform=${platform}` : '',
    options.newConversation ? 'new=1' : '',
    `prompt=${encodeURIComponent(prompt)}`,
  ].filter(Boolean);
  return `${JAINA_PATH}?${params.join('&')}`;
}

/** `?new=1` on the Jaina tab: the deep link asks for a new conversation. */
export function jainaNewConversationParam(raw: string | null): boolean {
  return raw === '1';
}

/** `?platform=` on the Jaina tab as a platform id; anything unknown or absent is null. */
export function jainaPlatformParam(raw: string | null): PlatformId | null {
  const parsed = PlatformIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * The conversation the Jaina tab opens on first load: a session the link names, else none when
 * the link asks for a new conversation (the fresh session the surface mounted with stands), else
 * the most recent one.
 */
export function jainaOpeningSessionId(input: {
  deepLinkSessionId: string | null;
  newConversation: boolean;
  latestSessionId: string | null | undefined;
}): string | null {
  if (input.deepLinkSessionId) return input.deepLinkSessionId;
  if (input.newConversation) return null;
  return input.latestSessionId ?? null;
}

/**
 * The link to one Jaina conversation (a thread both runtimes write under). The account a paid
 * conversation was about rides along, so the page keeps asking about the same one.
 */
export function jainaSessionHref(sessionId: string, adAccountId?: string | null): string {
  const params = new URLSearchParams({ sessionId });
  if (adAccountId) params.set('adAccountId', adAccountId);
  return `${JAINA_PATH}?${params.toString()}`;
}

/** `?adAccountId=` on /scale: the account a deep link pins, or null. */
export function jainaAdAccountParam(raw: string | null): string | null {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

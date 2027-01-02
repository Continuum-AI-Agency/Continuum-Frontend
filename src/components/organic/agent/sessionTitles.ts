import type { OrganicSession } from '@/lib/organic/agent-sessions';

const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/giu;

// `preview` before `lastMessagePreview`: preview is stamped from the FIRST USER MESSAGE when
// the session is created, while the Backend overwrites lastMessagePreview with the newest
// turn. Reading the latter first made every row's title the user's question until the answer
// arrived and then the answer's first sentence — a chat list that renamed itself.
export function toShortSessionTitle(
  session: OrganicSession,
  untitled = 'New conversation',
  draftWord = 'draft',
): string {
  const source =
    session.title?.trim() || session.preview?.trim() || session.lastMessagePreview?.trim() || '';
  const compact = source
    .replace(UUID_PATTERN, draftWord)
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!compact) return untitled;

  const sentence = compact.split(/(?<=[.!?])\s/u, 1)[0]?.replace(/[.!?]+$/u, '') ?? compact;
  const words = sentence.split(' ').slice(0, 8);
  const shortened = words.join(' ').slice(0, 64).trim();
  return shortened || untitled;
}

/**
 * `untitled` names a session with nothing to title it by, and `draftWord` stands in for a
 * draft id inside a title, both in the reader's language.
 */
export function presentSessionTitles(
  sessions: readonly OrganicSession[],
  untitled?: string,
  draftWord?: string,
): Map<string, string> {
  const counts = new Map<string, number>();
  const titles = new Map<string, string>();

  for (const session of sessions) {
    const title = toShortSessionTitle(session, untitled, draftWord);
    const key = title.toLocaleLowerCase();
    const occurrence = (counts.get(key) ?? 0) + 1;
    counts.set(key, occurrence);
    titles.set(session.sessionId, occurrence === 1 ? title : `${title} (${occurrence})`);
  }

  return titles;
}

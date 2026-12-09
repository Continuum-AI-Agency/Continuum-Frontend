import type { MediaReviewStatus } from './asset';
import type { MediaComment } from './comments';
import type { AssetReviewEvent } from './review';
import type { MediaAssetVersion } from './versions';

// The client turn: where an asset's review rounds stand and what the next turn owes. Pure, so
// the Library's Turn panel, Aulë (vendored contracts) and agents compute one answer from the
// Library's own reads: comments, versions and the review history.

export type ClientTurnRound = {
  versionId: string;
  versionNumber: number;
  createdAt: string;
  fileName: string | null;
  note: string | null;
  notesWritten: number;
  clientNotes: number;
  /** Notes resolved while this version was the head. */
  resolvedHere: number;
  decisions: Array<{
    from: MediaReviewStatus;
    to: MediaReviewStatus;
    by: string | null;
    at: string;
    note: string | null;
  }>;
};

export type ClientTurnOwed = {
  id: string;
  author: string;
  text: string;
  /** Written through a share link. */
  client: boolean;
  replies: number;
  versionNumber: number | null;
  /** Written on an older cut: its timecode points at a cut that no longer exists. */
  stale: boolean;
  timeMs: number | null;
};

export type ClientTurnReport = {
  headVersionId: string | null;
  rounds: ClientTurnRound[];
  /** Client notes first, then by version and time. */
  owed: ClientTurnOwed[];
  reviewStatus: MediaReviewStatus | null;
  totals: { rounds: number; owed: number; clientOwed: number; stale: number };
};

const MENTION = /@\[([^\]\n]+)\]\(continuum-user:\/\/[^)\n]+\)/g;
const plain = (body: string) => body.replace(MENTION, '@$1').replace(/\s+/g, ' ').trim();

export function clientTurnReport({
  comments = [],
  versions = [],
  events = [],
  headVersionId = null,
}: {
  comments?: readonly MediaComment[];
  versions?: readonly Pick<
    MediaAssetVersion,
    'id' | 'versionNumber' | 'createdAt' | 'fileName' | 'note' | 'isHead'
  >[];
  events?: readonly AssetReviewEvent[];
  headVersionId?: string | null;
}): ClientTurnReport {
  const ordered = [...versions].sort((a, b) => a.versionNumber - b.versionNumber);
  const head =
    headVersionId ?? (ordered.find((version) => version.isHead) ?? ordered.at(-1))?.id ?? null;
  const rounds: ClientTurnRound[] = ordered.map((version) => ({
    versionId: version.id,
    versionNumber: version.versionNumber,
    createdAt: version.createdAt,
    fileName: version.fileName || null,
    note: version.note ?? null,
    notesWritten: 0,
    clientNotes: 0,
    resolvedHere: 0,
    decisions: [],
  }));
  const round = (id: string | null | undefined) => rounds.find((r) => r.versionId === id);
  // The version that was the head at a moment: the newest one created by then.
  const headAt = (iso: string) => {
    let current: ClientTurnRound | undefined;
    for (const r of rounds) if (r.createdAt <= iso) current = r;
    return current;
  };
  const replies = new Map<string, number>();
  for (const comment of comments)
    if (comment.parentCommentId)
      replies.set(comment.parentCommentId, (replies.get(comment.parentCommentId) ?? 0) + 1);

  const owed: ClientTurnOwed[] = [];
  for (const root of comments) {
    if (root.parentCommentId) continue;
    const client = root.visibility === 'external';
    const written = round(root.versionId);
    if (written) {
      written.notesWritten += 1;
      if (client) written.clientNotes += 1;
    }
    if (root.resolvedAt) {
      const resolvedOn = headAt(root.resolvedAt);
      if (resolvedOn) resolvedOn.resolvedHere += 1;
      continue;
    }
    owed.push({
      id: root.id,
      author: root.authorName || root.createdBy || 'unknown',
      text: plain(root.body),
      client,
      replies: replies.get(root.id) ?? 0,
      versionNumber: written?.versionNumber ?? null,
      stale: Boolean(head && root.versionId && root.versionId !== head),
      timeMs: root.annotation?.kind === 'time' ? root.annotation.timeMs : null,
    });
  }
  for (const event of events)
    round(event.versionId)?.decisions.push({
      from: event.fromStatus,
      to: event.toStatus,
      by: event.actorName || event.actor || null,
      at: event.createdAt,
      note: event.note ?? null,
    });
  owed.sort(
    (a, b) =>
      Number(b.client) - Number(a.client) ||
      (a.versionNumber ?? 0) - (b.versionNumber ?? 0) ||
      (a.timeMs ?? 0) - (b.timeMs ?? 0),
  );
  const last = [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
  return {
    headVersionId: head,
    rounds,
    owed,
    reviewStatus: last?.toStatus ?? null,
    totals: {
      rounds: rounds.length,
      owed: owed.length,
      clientOwed: owed.filter((note) => note.client).length,
      stale: owed.filter((note) => note.stale).length,
    },
  };
}

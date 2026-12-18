// Library and template presence: who is on an asset, a template or a collection.
//
// Private Realtime topics `presence:{asset,template,collection}:<uuid>`, authorized at join by
// public.realtime_presence_topic_allowed (supabase/migrations/20261218203000_library_presence_topics.sql).
// A window tracks one `LibraryPresenceV1` per topic (slow state) and sends two broadcast events on the
// same topic (fast state). Spec: Aulë docs/backend/dam-presence.md; Aulë vendors this file with
// `bun run contracts`.
//
// Realtime authorizes the JOIN, never a message, so nothing here is verified by the server: any member
// who may join can claim to be another. Receivers read loosely (keep unknown fields, drop a malformed
// entry, never strict-parse) and treat every payload as a hint; state changes go through the API.

import { z } from 'zod';

/** Lowercase only, as the SQL gate's pattern: an uppercase id is a different (refused) topic. */
const LOWER_UUID_SOURCE = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const LOWER_UUID = new RegExp(`^${LOWER_UUID_SOURCE}$`);
const lowerUuidSchema = z.string().regex(LOWER_UUID, 'a lowercase uuid');

export const PRESENCE_TOPIC_PREFIX = 'presence:';
export const PRESENCE_TOPIC_KINDS = ['asset', 'template', 'collection'] as const;
export const presenceTopicKindSchema = z.enum(PRESENCE_TOPIC_KINDS);
export type PresenceTopicKind = z.infer<typeof presenceTopicKindSchema>;

/** The exact pattern realtime_presence_topic_allowed accepts; anything else is refused at join. */
export const PRESENCE_TOPIC_PATTERN = new RegExp(
  `^presence:(${PRESENCE_TOPIC_KINDS.join('|')}):${LOWER_UUID_SOURCE}$`,
);

/**
 * The private topic for one scope. A template's id is its media.assets id. The id is lowercased
 * (Postgres prints uuids lowercase); anything that is not a uuid throws rather than build a topic
 * the server refuses.
 */
export function presenceTopic(kind: PresenceTopicKind, id: string): string {
  const normalized = id.trim().toLowerCase();
  if (!presenceTopicKindSchema.safeParse(kind).success || !LOWER_UUID.test(normalized)) {
    throw new Error(`presenceTopic: not a presence scope: ${kind}:${id}`);
  }
  return `${PRESENCE_TOPIC_PREFIX}${kind}:${normalized}`;
}

export type PresenceScope = { kind: PresenceTopicKind; id: string };

/** The scope a topic names, or null for a topic the server would refuse. */
export function parsePresenceTopic(topic: string): PresenceScope | null {
  if (!PRESENCE_TOPIC_PATTERN.test(topic)) return null;
  const [, kind, id] = topic.split(':');
  return { kind: kind as PresenceTopicKind, id };
}

// ── Limits ───────────────────────────────────────────────────────────────────────────────────

/**
 * Realtime allows each client 5 presence calls per 30 s and closes the channel past that
 * (`ClientPresenceRateLimitReached`). Clients spend at most 4 per socket (a token bucket of 4 that
 * refills one every 7.5 s), re-track each tracked topic every 60 s, and drop a key not re-tracked
 * for 150 s by their own clock.
 */
export const LIBRARY_PRESENCE_LIMITS = {
  /** Realtime's own limit, per client, per `platformTrackWindowMs`. */
  platformTrackLimit: 5,
  platformTrackWindowMs: 30_000,
  /** The client's budget per socket: one below the platform's. */
  trackBudget: 4,
  trackRefillMs: 7_500,
  /** A selection-only change waits this long for the next one (trailing edge). */
  selectionDebounceMs: 2_000,
  /** Liveness: re-track each tracked topic this often. */
  retrackMs: 60_000,
  /** A receiver drops a key it has not seen (re-)tracked for this long, timed on receipt. */
  staleAfterMs: 150_000,
  /** After a rate-limit close: wait, then rejoin once. */
  rateLimitRejoinMs: 30_000,
  /** Presence topics one window joins, and how many of them it tracks. */
  maxTopicsPerWindow: 3,
  maxTrackedTopicsPerSocket: 2,
  /** `playhead` broadcasts per sender, only while playing or scrubbing. */
  playheadMaxHz: 4,
  /** The serialized `track` payload; past the project's max payload Realtime closes the channel. */
  maxPayloadBytes: 2_048,
  maxTopLevelKeys: 10,
  maxSelectionIds: 50,
  maxNameLength: 80,
  maxAvatarUrlLength: 512,
  windowIdMinLength: 8,
  windowIdMaxLength: 16,
} as const;

// ── Presence key ─────────────────────────────────────────────────────────────────────────────

const WINDOW_ID = new RegExp(
  `^[A-Za-z0-9_-]{${LIBRARY_PRESENCE_LIMITS.windowIdMinLength},${LIBRARY_PRESENCE_LIMITS.windowIdMaxLength}}$`,
);
export const presenceWindowIdSchema = z.string().regex(WINDOW_ID, '8 to 16 URL-safe characters');

/** `config.presence.key` on join: `<person.id>:<windowId>`, one per window or tab. */
export function presenceKey(personId: string, windowId: string): string {
  if (!LOWER_UUID.test(personId) || !WINDOW_ID.test(windowId)) {
    throw new Error(`presenceKey: not a person and window: ${personId}:${windowId}`);
  }
  return `${personId}:${windowId}`;
}

export function parsePresenceKey(key: string): { personId: string; windowId: string } | null {
  const at = key.indexOf(':');
  if (at < 0) return null;
  const personId = key.slice(0, at);
  const windowId = key.slice(at + 1);
  return LOWER_UUID.test(personId) && WINDOW_ID.test(windowId) ? { personId, windowId } : null;
}

// ── The `track` payload ──────────────────────────────────────────────────────────────────────

/** `aule` is the window; Aulë's agents show as `aule_mcp` and `aule_cli`. */
export const PRESENCE_DOORS = ['web', 'aule', 'aule_mcp', 'aule_cli'] as const;
export const presenceDoorSchema = z.enum(PRESENCE_DOORS);
export type PresenceDoor = z.infer<typeof presenceDoorSchema>;

export const PRESENCE_VIEWS = [
  'browse',
  'inspect',
  'review',
  'compare',
  'edit',
  'approve',
] as const;
export const presenceViewSchema = z.enum(PRESENCE_VIEWS);
export type PresenceView = z.infer<typeof presenceViewSchema>;

const secondsSchema = z.number().finite().min(0);
const unitSchema = z.number().finite().min(0).max(1);

export const presenceSelectionSchema = z.discriminatedUnion('kind', [
  /** Template layer ids. */
  z.object({
    kind: z.literal('layers'),
    ids: z.array(z.string().min(1)).max(LIBRARY_PRESENCE_LIMITS.maxSelectionIds),
  }),
  /** Asset ids, in a collection browser. */
  z.object({
    kind: z.literal('assets'),
    ids: z.array(lowerUuidSchema).max(LIBRARY_PRESENCE_LIMITS.maxSelectionIds),
  }),
  /** A time range in seconds. */
  z
    .object({ kind: z.literal('range'), in: secondsSchema, out: secondsSchema })
    .refine((range) => range.in <= range.out, { message: 'in <= out' }),
  /** A region, normalized 0..1, optionally at a timecode. */
  z.object({
    kind: z.literal('box'),
    x: unitSchema,
    y: unitSchema,
    w: unitSchema,
    h: unitSchema,
    timecode: secondsSchema.nullable(),
  }),
]);
export type PresenceSelection = z.infer<typeof presenceSelectionSchema>;

export const presencePersonSchema = z
  .object({
    /** auth user id; must equal the presence key's prefix. */
    id: lowerUuidSchema,
    name: z.string().min(1).max(LIBRARY_PRESENCE_LIMITS.maxNameLength),
    avatarUrl: z
      .string()
      .max(LIBRARY_PRESENCE_LIMITS.maxAvatarUrlLength)
      .regex(/^https:\/\//, 'an https URL')
      .nullable(),
  })
  .passthrough();
export type PresencePerson = z.infer<typeof presencePersonSchema>;

/**
 * One presence meta, version 1. No email (unlike the canvas's payload). At most 10 top-level keys
 * (eleven are defined, but assetId and templateId never travel together) and 2 KB serialized
 * (`fitsPresencePayload`). Unknown keys are kept: a later version may add some.
 */
export const libraryPresenceV1Schema = z
  .object({
    v: z.literal(1),
    person: presencePersonSchema,
    door: presenceDoorSchema,
    view: presenceViewSchema,
    /** On presence:asset (the topic id) and, optionally, presence:collection (the focused asset). */
    assetId: lowerUuidSchema.optional(),
    /** On presence:template: the topic id. */
    templateId: lowerUuidSchema.optional(),
    /**
     * Asset: the media.asset_versions.id shown. Template: the media.template_revisions.id open (the
     * base of local edits). null on a collection topic.
     */
    revisionId: z.string().min(1).max(64).nullable(),
    /** The PARKED playhead, seconds; live scrubbing is the `playhead` broadcast. */
    timecode: secondsSchema.nullable().optional(),
    selection: presenceSelectionSchema.nullable().optional(),
    /** True only on a template the person has unsaved edits on. */
    editing: z.boolean(),
    /** When this state was set (informational; staleness is timed on receipt). */
    at: z.string().min(1),
  })
  .passthrough();
export type LibraryPresenceV1 = z.infer<typeof libraryPresenceV1Schema>;

/** Whether a payload a sender is about to `track` stays inside the key and size limits. */
export function fitsPresencePayload(payload: Record<string, unknown>): boolean {
  if (Object.keys(payload).length > LIBRARY_PRESENCE_LIMITS.maxTopLevelKeys) return false;
  const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
  return bytes <= LIBRARY_PRESENCE_LIMITS.maxPayloadBytes;
}

/**
 * A receiver's loose read of one presence meta: the parsed entry (unknown fields kept), or null
 * when a required field is missing or malformed, when `person.id` is not the key's prefix, or when
 * it carries both assetId and templateId, or when the scope id does not fit the topic (asset
 * topic → assetId, template topic → templateId, collection topic → no templateId). Drop a null;
 * never throw on a peer's payload.
 */
export function readLibraryPresence(
  key: string,
  meta: unknown,
  scope?: PresenceScope,
): LibraryPresenceV1 | null {
  const parsed = libraryPresenceV1Schema.safeParse(meta);
  if (!parsed.success) return null;
  const entry = parsed.data;
  if (parsePresenceKey(key)?.personId !== entry.person.id) return null;
  // No topic carries both, which is also what keeps a payload at 10 top-level keys.
  if (entry.assetId !== undefined && entry.templateId !== undefined) return null;
  if (scope) {
    const fits =
      scope.kind === 'asset'
        ? entry.assetId === scope.id && entry.templateId === undefined
        : scope.kind === 'template'
          ? entry.templateId === scope.id && entry.assetId === undefined
          : entry.templateId === undefined;
    if (!fits) return null;
  }
  return entry;
}

// ── Broadcast events on the same topics ──────────────────────────────────────────────────────

/** The only two client broadcasts; join with `broadcast.self = false`. */
export const PRESENCE_BROADCAST_EVENTS = {
  playhead: 'playhead',
  revisionSaved: 'revision_saved',
} as const;
export type PresenceBroadcastEvent =
  (typeof PRESENCE_BROADCAST_EVENTS)[keyof typeof PRESENCE_BROADCAST_EVENTS];

/** At most 4 Hz per sender, only while playing or scrubbing; the parked position goes into presence. */
export const presencePlayheadEventSchema = z
  .object({
    v: z.literal(1),
    personId: lowerUuidSchema,
    windowId: presenceWindowIdSchema,
    revisionId: z.string().min(1).max(64).nullable(),
    timecode: secondsSchema,
    playing: z.boolean(),
  })
  .passthrough();
export type PresencePlayheadEvent = z.infer<typeof presencePlayheadEventSchema>;

/**
 * Once per save: a hint that someone saved a template revision. The receiver confirms it by
 * re-reading the template's revisions through the API before it offers a merge.
 */
export const presenceRevisionSavedEventSchema = z
  .object({
    v: z.literal(1),
    personId: lowerUuidSchema,
    templateId: lowerUuidSchema,
    variantId: lowerUuidSchema,
    revisionId: lowerUuidSchema,
  })
  .passthrough();
export type PresenceRevisionSavedEvent = z.infer<typeof presenceRevisionSavedEventSchema>;

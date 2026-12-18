import { describe, expect, it } from 'bun:test';
import {
  fitsPresencePayload,
  LIBRARY_PRESENCE_LIMITS,
  type LibraryPresenceV1,
  libraryPresenceV1Schema,
  PRESENCE_BROADCAST_EVENTS,
  PRESENCE_TOPIC_PATTERN,
  parsePresenceKey,
  parsePresenceTopic,
  presenceKey,
  presencePlayheadEventSchema,
  presenceRevisionSavedEventSchema,
  presenceTopic,
  readLibraryPresence,
} from './presence';

const PERSON = '3f1c9a52-7d0e-4b8a-9c41-2e6f5d8b7a10';
const ASSET = 'de229024-d9fd-4306-bae6-389b79108554';
const TEMPLATE = '23ab8326-76ab-4f09-9291-b9a5bff59371';
const REVISION = '6c92770d-dc9d-4cc1-aebd-aed97fc240a1';
const WINDOW = 'Wk3_x9-QpL';
const KEY = `${PERSON}:${WINDOW}`;

function onAsset(overrides: Partial<LibraryPresenceV1> = {}): LibraryPresenceV1 {
  return {
    v: 1,
    person: { id: PERSON, name: 'Ana Ruiz', avatarUrl: null },
    door: 'aule',
    view: 'review',
    assetId: ASSET,
    revisionId: REVISION,
    timecode: 12.345,
    selection: { kind: 'range', in: 1, out: 2.5 },
    editing: false,
    at: '2026-12-18T20:00:00.000Z',
    ...overrides,
  };
}

describe('presence topics', () => {
  it('builds the topic the SQL gate accepts, lowercasing the id', () => {
    expect(presenceTopic('asset', ASSET)).toBe(`presence:asset:${ASSET}`);
    expect(presenceTopic('template', TEMPLATE.toUpperCase())).toBe(`presence:template:${TEMPLATE}`);
    expect(PRESENCE_TOPIC_PATTERN.test(presenceTopic('collection', ASSET))).toBe(true);
  });

  it('refuses to build a topic the server would refuse', () => {
    expect(() => presenceTopic('asset', 'not-a-uuid')).toThrow();
    expect(() => presenceTopic('layer' as never, ASSET)).toThrow();
  });

  // The same malformed topics supabase/tests/library_presence_topics.test.sql refuses.
  it('parses only what realtime_presence_topic_allowed admits', () => {
    expect(parsePresenceTopic(`presence:collection:${ASSET}`)).toEqual({
      kind: 'collection',
      id: ASSET,
    });
    for (const topic of [
      `presence:asset:${ASSET.toUpperCase()}`,
      'presence:asset:',
      `presence:layer:${ASSET}`,
      `presence:asset:${ASSET}:x`,
      'presence:asset:not-a-uuid',
      `presence:asset:${ASSET}\n`,
      `presence:${'a'.repeat(201)}`,
      `assets:${ASSET}`,
      '',
    ]) {
      expect(parsePresenceTopic(topic)).toBeNull();
    }
  });
});

describe('presence keys', () => {
  it('joins and splits <person.id>:<windowId>', () => {
    expect(presenceKey(PERSON, WINDOW)).toBe(KEY);
    expect(parsePresenceKey(KEY)).toEqual({ personId: PERSON, windowId: WINDOW });
  });

  it('refuses a window id outside 8 to 16 URL-safe characters', () => {
    expect(() => presenceKey(PERSON, 'short')).toThrow();
    expect(parsePresenceKey(`${PERSON}:${'x'.repeat(17)}`)).toBeNull();
    expect(parsePresenceKey(`${PERSON}:has space!`)).toBeNull();
  });
});

describe('LibraryPresenceV1', () => {
  it('accepts the payload Aulë tracks and keeps unknown fields', () => {
    const entry = readLibraryPresence(
      KEY,
      { ...onAsset(), later: 'field' },
      { kind: 'asset', id: ASSET },
    );
    expect(entry?.person.name).toBe('Ana Ruiz');
    expect((entry as Record<string, unknown> | null)?.later).toBe('field');
  });

  it('drops an entry whose person is not the key prefix', () => {
    const other = '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
    expect(readLibraryPresence(`${other}:${WINDOW}`, onAsset())).toBeNull();
  });

  it('drops an entry whose scope id does not fit the topic', () => {
    expect(readLibraryPresence(KEY, onAsset(), { kind: 'template', id: TEMPLATE })).toBeNull();
    expect(readLibraryPresence(KEY, onAsset(), { kind: 'asset', id: TEMPLATE })).toBeNull();
    const onTemplate = onAsset({
      assetId: undefined,
      templateId: TEMPLATE,
      view: 'edit',
      editing: true,
    });
    expect(readLibraryPresence(KEY, onTemplate, { kind: 'template', id: TEMPLATE })).not.toBeNull();
    expect(readLibraryPresence(KEY, onTemplate, { kind: 'collection', id: ASSET })).toBeNull();
    const inCollection = onAsset({ revisionId: null, selection: { kind: 'assets', ids: [ASSET] } });
    expect(
      readLibraryPresence(KEY, inCollection, { kind: 'collection', id: TEMPLATE }),
    ).not.toBeNull();
  });

  it('never throws on a malformed peer payload', () => {
    for (const meta of [
      null,
      'text',
      onAsset({ door: 'email' as never }),
      onAsset({ view: 'stare' as never }),
      onAsset({ person: { id: PERSON, name: '', avatarUrl: null } }),
      onAsset({ person: { id: PERSON, name: 'A', avatarUrl: 'http://insecure.example/a.png' } }),
      onAsset({ timecode: -1 }),
      onAsset({ selection: { kind: 'range', in: 3, out: 2 } }),
      onAsset({ selection: { kind: 'box', x: 0, y: 0, w: 1.5, h: 1, timecode: null } }),
      onAsset({
        selection: { kind: 'layers', ids: Array.from({ length: 51 }, (_, i) => `l${i}`) },
      }),
      { ...onAsset(), v: 2 },
    ]) {
      expect(readLibraryPresence(KEY, meta)).toBeNull();
    }
  });

  it('carries no email', () => {
    expect(Object.keys(libraryPresenceV1Schema.shape)).not.toContain('email');
    expect(Object.keys(libraryPresenceV1Schema.shape.person.shape)).not.toContain('email');
  });

  it('keeps a full payload inside 10 keys and 2 KB, and flags one past either', () => {
    const full = onAsset({
      person: { id: PERSON, name: 'N'.repeat(80), avatarUrl: `https://${'a'.repeat(500)}` },
      selection: { kind: 'assets', ids: Array.from({ length: 10 }, () => ASSET) },
    });
    // Eleven keys are defined; assetId and templateId never travel together.
    expect(Object.keys(libraryPresenceV1Schema.shape).length - 1).toBe(
      LIBRARY_PRESENCE_LIMITS.maxTopLevelKeys,
    );
    expect(Object.keys(full).length).toBe(LIBRARY_PRESENCE_LIMITS.maxTopLevelKeys);
    expect(readLibraryPresence(KEY, { ...full, templateId: TEMPLATE })).toBeNull();
    expect(fitsPresencePayload(full)).toBe(true);
    expect(fitsPresencePayload({ ...full, eleventh: true })).toBe(false);
    // 50 uuids alone are ~2 KB: the id cap and the size cap both bind, and the size check wins.
    const fiftyIds = onAsset({
      selection: { kind: 'assets', ids: Array.from({ length: 50 }, () => ASSET) },
    });
    expect(fitsPresencePayload(fiftyIds)).toBe(false);
  });
});

describe('broadcast events', () => {
  it('names exactly playhead and revision_saved', () => {
    expect(Object.values(PRESENCE_BROADCAST_EVENTS).sort()).toEqual(['playhead', 'revision_saved']);
  });

  it('parses a playhead and a revision_saved hint', () => {
    expect(
      presencePlayheadEventSchema.safeParse({
        v: 1,
        personId: PERSON,
        windowId: WINDOW,
        revisionId: REVISION,
        timecode: 4.25,
        playing: true,
      }).success,
    ).toBe(true);
    expect(
      presenceRevisionSavedEventSchema.safeParse({
        v: 1,
        personId: PERSON,
        templateId: TEMPLATE,
        variantId: ASSET,
        revisionId: REVISION,
      }).success,
    ).toBe(true);
    expect(
      presencePlayheadEventSchema.safeParse({
        v: 1,
        personId: PERSON,
        windowId: WINDOW,
        revisionId: null,
        timecode: -0.5,
        playing: false,
      }).success,
    ).toBe(false);
  });
});

describe('limits', () => {
  it('keeps the client budget under the platform limit, with re-tracks leaving room for changes', () => {
    const L = LIBRARY_PRESENCE_LIMITS;
    expect(L.trackBudget).toBeLessThan(L.platformTrackLimit);
    expect(L.trackRefillMs * L.trackBudget).toBe(L.platformTrackWindowMs);
    const retracksPerWindow = (L.maxTrackedTopicsPerSocket * L.platformTrackWindowMs) / L.retrackMs;
    expect(retracksPerWindow).toBeLessThanOrEqual(1);
    expect(L.staleAfterMs).toBeGreaterThan(2 * L.retrackMs);
  });
});

// Fixtures for the archetype renderers, recorded from real reads — never written by hand.
//
// recorded.json is what the Backend's own Live mappers (runLiveMapper over LIVE_MAPPERS, service
// role, read-only) answered for the beta brands, pruned to a few envelopes per archetype and
// status. Each entry keeps its catalog type, brand, recording time and the envelope exactly as the
// mapper returned it. `moduleOf` wraps an entry in a LiveModule the way the Live service would
// store it; the only values invented here are the module's bookkeeping (ids, seq, timestamps),
// never a figure.
//
// Two archetypes no catalog type produces yet (funnel, questionnaire) are DERIVED from envelopes
// the mappers did record, by a fixed transformation each entry states in `derivedFrom.how`: the
// funnel's stages are a recorded kpi_strip's Impressions → Clicks → results figures, unchanged,
// with each stage's conversion computed from them; the questionnaire asks one question per row
// of the recorded brand-settings read, with the value on file as its answer.
//
// Re-recording: the scratch tools that produced this file run the Backend's runLiveMapper for
// both beta brands, prune to a few envelopes per archetype and status (never an entry that
// carries an email address), then derive the two above.

import {
  type LiveArchetype,
  type LiveEnvelope,
  type LiveLocalized,
  type LiveModule,
  type LiveSize,
  livePending,
} from '@continuum/contracts';
import recorded from './recorded.json';

export type RecordedEntry = {
  type: string;
  archetype: LiveArchetype;
  size: LiveSize;
  title: LiveLocalized;
  brandId: string;
  recordedAt: string;
  envelope: LiveEnvelope;
  /** Set on an entry derived from another recorded envelope (see the header). */
  derivedFrom?: { type: string; brandId: string; recordedAt: string; how: string };
  /** Set on a V2 shape fixture that no real read produced yet (see ./v2.ts). */
  synthetic?: true;
};

export const RECORDING = recorded as unknown as {
  recordedFrom: string;
  brands: string[];
  entries: RecordedEntry[];
};

export const RECORDED: readonly RecordedEntry[] = RECORDING.entries;

function stableUuid(seed: string): string {
  let hash = 0x811c9dc5;
  const bytes: number[] = [];
  for (let round = 0; round < 16; round += 1) {
    for (const char of `${seed}:${round}`) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    bytes.push(hash & 0xff);
  }
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function moduleOf(entry: RecordedEntry, overrides: Partial<LiveModule> = {}): LiveModule {
  const id = stableUuid(`${entry.type}:${entry.brandId}:${entry.envelope.status}`);
  return {
    id,
    brandId: entry.brandId,
    canvasId: stableUuid(`now:${entry.brandId}`),
    type: entry.type,
    archetype: entry.archetype,
    title: entry.title.en,
    reason: `Recorded from ${entry.envelope.source.tool ?? entry.envelope.source.endpoint ?? entry.envelope.source.surface}`,
    origin: 'system',
    sessionRef: null,
    params: {},
    spec: { tool: entry.envelope.source.tool ?? entry.type, args: {} },
    envelope: entry.envelope,
    zone: 'focus',
    size: entry.size,
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: entry.recordedAt,
    updatedAt: entry.recordedAt,
    seq: 1,
    ...overrides,
  };
}

export function recordedOf(
  archetype: LiveArchetype,
  status: LiveEnvelope['status'],
): RecordedEntry[] {
  return RECORDED.filter(
    (entry) => entry.archetype === archetype && entry.envelope.status === status,
  );
}

/** The first recorded entry of an archetype, whatever its status: the carrier for state views. */
export function anyRecordedOf(archetype: LiveArchetype): RecordedEntry | undefined {
  return RECORDED.find((entry) => entry.archetype === archetype);
}

/** A pending module for an archetype: a job is running, so the envelope holds no figure. */
export function pendingModuleOf(
  archetype: LiveArchetype,
  brandId: string = RECORDING.brands[0] ?? '',
): LiveModule {
  const carrier = anyRecordedOf(archetype);
  const envelope = livePending(
    carrier?.envelope.source ?? { surface: 'http' },
    'A job is preparing this data.',
  );
  const entry: RecordedEntry = carrier
    ? { ...carrier, envelope }
    : {
        type: `pending-${archetype}`,
        archetype,
        size: 'M',
        title: { es: archetype, en: archetype },
        brandId,
        recordedAt: '2026-12-02T00:00:00.000Z',
        envelope,
      };
  return moduleOf(entry);
}

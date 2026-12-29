// Shape fixtures for the creative card: invented ids, texts and figures, no brand or client.
// Each proposal parses with the engine's own schema, so a contract change breaks here first.

import {
  type CreativeProposal,
  creativeProposalSchema,
  type LiveProject,
} from '@continuum/contracts';
import type { CreativePreviewsHook } from '../ficha';

export const CREATIVE_BRAND_ID = '00000000-0000-4000-8000-00000000c0b1';
export const CREATIVE_CANVAS_ID = '00000000-0000-4000-8000-00000000c0c1';
export const CREATIVE_ROOM_ID = '00000000-0000-4000-8000-00000000c0d1';
export const CREATIVE_PROPOSAL_ID = '00000000-0000-4000-8000-00000000c0e1';
export const CREATIVE_SESSION_ID = 'thread-demo-1';
/** The moment the fixtures are read at: the quote below is fresh until 12:05 UTC. */
export const CREATIVE_NOW = new Date('2026-12-28T12:00:00.000Z');

export const creativeProject: LiveProject = {
  canvasId: CREATIVE_CANVAS_ID,
  brandId: CREATIVE_BRAND_ID,
  name: 'Promo enero',
  kind: 'creative',
  roomId: CREATIVE_ROOM_ID,
  createdBy: null,
  createdAt: '2026-12-28T11:50:00.000Z',
  mine: true,
};

const HOOKS = [
  'Tu primera clase va por nosotros',
  'Tu primera clase: $0',
  '¿Primera vez? Va por nosotros',
];
const pieces = HOOKS.flatMap((hook, i) =>
  (['4:5', '9:16'] as const).map((ratio, j) => ({
    ref: `v${i + 1}_${j ? 'story' : 'feed'}`,
    type: 'nanoGen',
    data: {
      positivePrompt: `Variación del carrusel base con el texto “${hook}”, misma tipografía y logo`,
      model: 'nano-banana-pro',
      aspectRatio: ratio,
    },
  })),
);

const quote = (perImage: number, expiresAt = '2026-12-28T12:05:00.000Z') => {
  const lines = pieces.map((piece) => ({
    node_id: piece.ref,
    kind: 'image' as const,
    model: 'nano-banana-pro',
    quantity: 1,
    unit: 'image' as const,
    amount_minor: perImage,
  }));
  const total = perImage * lines.length;
  return {
    currency: 'USD' as const,
    runs: [{ lines, expected_minor: total, worst_case_minor: total, attempts_max: 1 }],
    expected_minor: total,
    worst_case_minor: total,
    unknown: [],
    assumptions: [],
    quoted_at: '2026-12-28T12:00:00.000Z',
    expires_at: expiresAt,
  };
};

const CAPTION =
  '¿Primera vez? La clase va por nosotros. Reserva desde el link de la bio y ven cuando quieras en enero.';

const base = {
  id: CREATIVE_PROPOSAL_ID,
  sessionId: CREATIVE_SESSION_ID,
  roomId: CREATIVE_ROOM_ID,
  revision: 3,
  baseRevision: 12,
  status: 'proposed',
  input: {
    title: '3 variaciones de tu carrusel de la clase gratis',
    nodes: pieces,
    // Each piece starts from the carrusel already on the Canvas (not made by this proposal).
    connections: pieces.map((piece) => ({ from_ref: 'canvas_carrusel_base', to_ref: piece.ref, role: 'image-in' })),
    placements: [
      { ref: 'v3_feed', caption: CAPTION, accountId: 'acct-ig', platform: 'instagram', scheduledAt: '2027-01-02T16:00:00.000Z' },
      { ref: 'v3_feed', caption: CAPTION, accountId: 'acct-fb', platform: 'facebook', scheduledAt: '2027-01-02T16:00:00.000Z' },
    ],
  },
  quote: quote(4),
  refToId: Object.fromEntries(pieces.map((piece, i) => [piece.ref, `creative_${CREATIVE_PROPOSAL_ID}_${i}`])),
  receipts: [],
};

const parse = (patch: Record<string, unknown> = {}): CreativeProposal =>
  creativeProposalSchema.parse({ ...base, ...patch });

const slot = (status: string, i: number) => ({
  status,
  ref: 'v3_feed',
  assetId: `asset-${i}`,
  versionId: `version-${i}`,
  ...(status !== 'ready' ? { draftId: `00000000-0000-4000-8000-0000000d0${i}a0`, revision: '2026-12-28T12:10:00Z' } : {}),
});

export const creativeFixtures = {
  review: parse(),
  priceMoved: parse({ revision: 5, quote: quote(5) }),
  expired: parse({ quote: quote(4, '2026-12-28T11:00:00.000Z') }),
  creating: parse({ status: 'running', revision: 5, receipts: [{ status: 'queued', runId: 'run-1' }] }),
  ready: parse({
    status: 'running',
    revision: 6,
    receipts: [{ status: 'done', runId: 'run-1' }, slot('ready', 1), slot('ready', 2)],
  }),
  scheduled: parse({
    status: 'delivered',
    revision: 9,
    receipts: [{ status: 'done', runId: 'run-1' }, slot('scheduled', 1), slot('scheduled', 2)],
  }),
  published: parse({
    status: 'delivered',
    revision: 9,
    receipts: [{ status: 'done', runId: 'run-1' }, slot('published', 1), slot('published', 2)],
  }),
  noDestination: parse({ input: { ...base.input, placements: [] } }),
  failed: parse({ status: 'failed', revision: 6, error: 'Run stopped. Inspect outputs in Canvas.' }),
};

/** A flat SVG stand-in for a drawn sketch (no real image, no brand). */
const svg = (fill: string, text: string, w: number, h: number) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${fill}"/><text x="24" y="${h - 48}" font-family="sans-serif" font-size="44" font-weight="800" fill="#fff">${text}</text></svg>`,
  )}`;

/** Sketches as option B returns them: the text-only piece final, two with stand-in photos. */
export const creativePreviews: CreativePreviewsHook = {
  status: 'ready',
  items: HOOKS.map((hook, i) => ({
    ref: `v${i + 1}_feed`,
    url: svg(i === 0 ? '#e9775e' : '#9a9a9a', hook.toUpperCase().slice(0, 22), 864, 1080),
    width: 864,
    height: 1080,
    provisional: i > 0,
    photo: i === 0 ? 'final' : i === 1 ? 'library' : 'reference',
    layers: [
      { name: 'Foto', final: i === 0 },
      { name: 'Gancho', final: true },
      { name: 'Logo', final: true },
    ],
  })),
};

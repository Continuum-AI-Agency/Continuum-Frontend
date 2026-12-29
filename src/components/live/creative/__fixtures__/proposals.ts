// Shape fixtures for the creative card: invented ids, texts and figures, no brand or client.
// Each proposal parses with the engine's own schema, so a contract change breaks here first.

import {
  CREATIVE_STEP_FAILURE_TEXT,
  type CreativeProposal,
  creativeProposalSchema,
  type LiveProject,
  type LiveProjectAd,
  type LiveProjectCampaign,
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

/** One caption per variation: its hook is the opening the card reads (ficha.ts hookOf). */
const CAPTIONS = [
  'Tu primera clase va por nosotros. Reserva desde el link de la bio.',
  'Tu primera clase: $0. Ven a probarla cuando quieras en enero.',
  '¿Primera vez? La clase va por nosotros. Reserva desde el link de la bio y ven cuando quieras en enero.',
];
const DAYS = ['2027-01-02T16:00:00.000Z', '2027-01-03T16:00:00.000Z', '2027-01-04T16:00:00.000Z'];

/** Each variation's feed piece on Instagram and Facebook, one day each. */
const placements = CAPTIONS.flatMap((caption, i) =>
  (['instagram', 'facebook'] as const).map((platform) => ({
    ref: `v${i + 1}_feed`,
    caption,
    accountId: platform === 'instagram' ? 'acct-ig' : 'acct-fb',
    platform,
    scheduledAt: DAYS[i],
  })),
);
/** One post (c5-organico): the third variation, Instagram and Facebook. */
const singlePost = placements.filter((slot) => slot.ref === 'v3_feed').map((slot) => ({ ...slot, scheduledAt: DAYS[0] }));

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
    placements,
  },
  quote: quote(4),
  refToId: Object.fromEntries(pieces.map((piece, i) => [piece.ref, `creative_${CREATIVE_PROPOSAL_ID}_${i}`])),
  receipts: [],
};

const parse = (patch: Record<string, unknown> = {}): CreativeProposal =>
  creativeProposalSchema.parse({ ...base, ...patch });

const slot = (status: string, i: number, ref = 'v3_feed') => ({
  status,
  ref,
  assetId: `asset-${i}`,
  versionId: `version-${i}`,
  ...(status !== 'ready' ? { draftId: `00000000-0000-4000-8000-0000000d0${i}a0`, revision: '2026-12-28T12:10:00Z' } : {}),
});

export const CREATIVE_BASE_ASSET_ID = '00000000-0000-4000-8000-00000000c0f1';
export const CREATIVE_BASE_VERSION_ID = '00000000-0000-4000-8000-00000000c0f2';

/** What the request said (contracts CREATIVE_REQUEST_FIELDS): a variation of a Planner post. */
const asked = {
  summary: '3 variaciones para probar otro gancho',
  base: {
    media: 'image',
    label: 'Carrusel de la clase gratis',
    draftId: '00000000-0000-4000-8000-00000000c0f3',
    assetId: CREATIVE_BASE_ASSET_ID,
    versionId: CREATIVE_BASE_VERSION_ID,
    text: 'Tu primera clase es gratis. Reserva hoy.',
    date: '2026-12-12T16:00:00.000Z',
  },
  variations: pieces.map((piece, i) => ({
    ref: piece.ref,
    group: `v${Math.floor(i / 2) + 1}`,
    changes: [
      { kind: 'hook', text: HOOKS[Math.floor(i / 2)] },
      ...(i >= 4 ? [{ kind: 'photo', text: 'Una persona entrando por primera vez' }] : []),
    ],
  })),
};
const typed = { ...base.input, ...asked, connections: base.input.connections.map((edge) => ({ ...edge, from_ref: 'base' })) };

const ads = HOOKS.map((hook, i) => ({
  ref: `v${i + 1}_feed`,
  name: `Clase gratis ${i + 1}`,
  primaryText: `${hook}. Reserva hoy.`,
  linkUrl: 'https://example.com/reserva',
  ...(i === 0 ? { replacesAdId: '120001' } : {}),
}));
const toCampaign = {
  ...typed,
  placements: [],
  campaign: {
    platform: 'meta',
    adAccountId: 'act_1',
    campaignId: '10',
    campaignName: 'Reservas enero',
    adSets: [{ id: '20', name: 'Mujeres 25-40' }],
    ads,
  },
};
const adPins = ads.map((ad, i) => slot('ready', i + 1, ad.ref));

const filedAd = (i: number, state: LiveProjectAd['state']): LiveProjectAd => ({
  adId: `90${i}`,
  name: `Clase gratis ${i}`,
  adSetId: '20',
  state,
  reviewUrl: `https://adsmanager.example/ads?id=90${i}`,
});
/** The project's plan in Ejecutar, as the read gives it: three ads made and paused by default. */
export const campaignPlan = (patch: Partial<LiveProjectCampaign> = {}): LiveProjectCampaign => ({
  executionId: 'plan-1',
  status: 'done',
  waitingFor: null,
  ads: [1, 2, 3].map((i) => filedAd(i, 'paused')),
  turnOn: null,
  ...patch,
});
/** The same ads, each in the state named. */
export const adsIn = (...states: LiveProjectAd['state'][]): LiveProjectAd[] =>
  states.map((state, i) => filedAd(i + 1, state));

export const creativeFixtures = {
  review: parse(),
  priceMoved: parse({ revision: 5, quote: quote(5) }),
  expired: parse({ quote: quote(4, '2026-12-28T11:00:00.000Z') }),
  creating: parse({ status: 'running', revision: 5, receipts: [{ status: 'queued', runId: 'run-1' }] }),
  ready: parse({
    status: 'running',
    revision: 6,
    receipts: [{ status: 'done', runId: 'run-1' }, ...placements.map((p, i) => slot('ready', i + 1, p.ref))],
  }),
  /** `place` answered `running` with an error: two posts were left out. */
  partial: parse({
    status: 'running',
    revision: 8,
    error: CREATIVE_STEP_FAILURE_TEXT.placement_partial,
    receipts: [
      { status: 'done', runId: 'run-1' },
      ...placements.map((p, i) => slot(i < 4 ? 'placed' : 'ready', i + 1, p.ref)),
    ],
  }),
  scheduled: parse({
    status: 'delivered',
    revision: 9,
    input: { ...base.input, placements: singlePost },
    receipts: [{ status: 'done', runId: 'run-1' }, slot('scheduled', 1), slot('scheduled', 2)],
  }),
  published: parse({
    status: 'delivered',
    revision: 9,
    input: { ...base.input, placements: singlePost },
    receipts: [{ status: 'done', runId: 'run-1' }, slot('published', 1), slot('published', 2)],
  }),
  /** Says what was asked for: a variation of a post, going to Instagram and Facebook. */
  variation: parse({ input: typed }),
  /** Says it is new: the wire from the room is a reference, not a base. */
  freshPiece: parse({ input: { ...base.input, summary: '6 imágenes nuevas para enero' } }),
  campaignReview: parse({ input: toCampaign }),
  campaignReady: parse({
    status: 'running',
    revision: 6,
    input: toCampaign,
    receipts: [{ status: 'done', runId: 'run-1' }, ...adPins],
    spent: { credits: 21 },
  }),
  campaignNotFiled: parse({
    status: 'running',
    revision: 8,
    input: toCampaign,
    error: CREATIVE_STEP_FAILURE_TEXT.campaign_not_filed,
    receipts: [{ status: 'done', runId: 'run-1' }, ...adPins],
    spent: { credits: 21 },
  }),
  campaignSent: parse({
    status: 'delivered',
    revision: 8,
    input: toCampaign,
    executionId: 'plan-1',
    receipts: [{ status: 'done', runId: 'run-1' }, ...adPins],
    spent: { credits: 21 },
  }),
  noDestination: parse({ input: { ...base.input, placements: [] } }),
  failed: parse({ status: 'failed', revision: 6, error: 'Run stopped. Inspect outputs in Canvas.' }),
};

/**
 * A flat SVG stand-in for a drawn sketch (no real image, no brand). Like option B's images, a
 * stand-in photo carries its own "Foto provisional" pill, drawn on the image.
 */
const svg = (fill: string, text: string, w: number, h: number, provisional = false) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${fill}"/>${
      provisional
        ? '<rect x="24" y="24" width="300" height="60" rx="30" fill="#fff"/><text x="174" y="64" text-anchor="middle" font-family="sans-serif" font-size="28" font-weight="700" fill="#222">Foto provisional</text>'
        : ''
    }<text x="24" y="${h - 48}" font-family="sans-serif" font-size="44" font-weight="800" fill="#fff">${text}</text></svg>`,
  )}`;

/** Sketches as option B returns them: the text-only piece final, two with stand-in photos. */
export const creativePreviews: CreativePreviewsHook = {
  status: 'ready',
  items: HOOKS.map((hook, i) => ({
    ref: `v${i + 1}_feed`,
    url: svg(i === 0 ? '#e9775e' : '#9a9a9a', hook.toUpperCase().slice(0, 22), 864, 1080, i > 0),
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
  /** Two video pieces the sketcher never draws. */
  skipped: 2,
  skippedVideos: 2,
};

/** An invented monogram for the pane's References row (no brand). */
export const creativeLogo = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="12" fill="#e8475f"/><text x="32" y="42" text-anchor="middle" font-family="sans-serif" font-size="28" font-weight="800" fill="#fff">M</text></svg>',
)}`;

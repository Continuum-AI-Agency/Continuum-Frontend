// The card's facts come from the engine's proposal only: phase from status and receipts, price
// from the quote as it stands, base from a wire the proposal did not make, destination from the
// placements, and the decisions each phase offers.

import { describe, expect, it } from 'bun:test';
import { creativeProposalSchema } from '@continuum/contracts';
import {
  CREATIVE_BASE_ASSET_ID,
  CREATIVE_BASE_VERSION_ID,
  CREATIVE_NOW,
  creativeFixtures as fx,
} from './__fixtures__/proposals';
import { creativeActionsOf, creativeFichaOf, hookOf, plannerHrefOf } from './ficha';

describe('creativeFichaOf', () => {
  it('reads a proposal under review: pieces, base, formats, destination, one price', () => {
    const f = creativeFichaOf(fx.review, CREATIVE_NOW);
    expect(f.phase).toBe('review');
    expect(f.title).toBe('3 variaciones de tu carrusel de la clase gratis');
    expect(f.pieces).toHaveLength(6);
    expect(f.pieces[0]).toMatchObject({
      kind: 'image',
      model: 'nano-banana-pro',
      aspectRatio: '4:5',
      prompt: expect.stringContaining('Tu primera clase va por nosotros'),
    });
    expect(f.base?.ref).toBe('canvas_carrusel_base');
    expect(f.formats).toEqual(['4:5', '9:16']);
    expect(f.output).toEqual({ images: 6, videos: 0, videoSeconds: 0 });
    expect(f.destination).toMatchObject({
      platforms: ['instagram', 'facebook'],
      scheduledAt: '2027-01-02T16:00:00.000Z',
      slots: 6,
      dates: 3,
      captions: 3,
      hooks: ['Tu primera clase va por nosotros', 'Tu primera clase: $0', '¿Primera vez? La clase va por nosotros'],
      updatesDraft: false,
    });
    expect(f.price).toEqual({
      credits: 24,
      expectedCredits: 24,
      expiresAt: '2026-12-28T12:05:00.000Z',
      expired: false,
      bounded: true,
    });
    expect(creativeActionsOf(f)).toEqual({ create: true, deliver: false, campaign: false, reject: true });
  });

  it('keeps Crear off once the quote expired or still lists unknowns', () => {
    expect(creativeActionsOf(creativeFichaOf(fx.expired, CREATIVE_NOW)).create).toBe(false);
    const unbounded = creativeProposalSchema.parse({
      ...fx.review,
      quote: { ...fx.review.quote, unknown: [{ node_id: 'v1_feed', reason: 'duration' }] },
    });
    const f = creativeFichaOf(unbounded, CREATIVE_NOW);
    expect(f.price?.bounded).toBe(false);
    expect(creativeActionsOf(f).create).toBe(false);
  });

  it('tells creating from ready by the run receipt', () => {
    expect(creativeFichaOf(fx.creating, CREATIVE_NOW).phase).toBe('creating');
    const ready = creativeFichaOf(fx.ready, CREATIVE_NOW);
    expect(ready.phase).toBe('ready');
    expect(ready.readySlots).toBe(6);
    expect(creativeActionsOf(ready)).toEqual({ create: false, deliver: true, campaign: false, reject: true });
  });

  it('offers no delivery for a proposal without a destination', () => {
    const f = creativeFichaOf(
      creativeProposalSchema.parse({
        ...fx.noDestination,
        status: 'running',
        receipts: [{ status: 'done', runId: 'run-1' }],
      }),
      CREATIVE_NOW,
    );
    expect(f.destination).toBeNull();
    expect(creativeActionsOf(f).deliver).toBe(false);
  });

  it('names how it was delivered', () => {
    expect(creativeFichaOf(fx.scheduled, CREATIVE_NOW).delivery).toBe('scheduled');
    expect(creativeFichaOf(fx.published, CREATIVE_NOW).delivery).toBe('published');
    expect(creativeActionsOf(creativeFichaOf(fx.scheduled, CREATIVE_NOW))).toEqual({
      create: false,
      deliver: false,
      campaign: false,
      reject: false,
    });
  });

  it('names the first planner draft a placement wrote, on the day its slot posts', () => {
    expect(creativeFichaOf(fx.review, CREATIVE_NOW).plannerDraft).toBeNull();
    expect(creativeFichaOf(fx.ready, CREATIVE_NOW).plannerDraft).toBeNull();
    const scheduled = creativeFichaOf(fx.scheduled, CREATIVE_NOW).plannerDraft;
    expect(scheduled?.draftId).toBe('00000000-0000-4000-8000-0000000d01a0');
    expect(scheduled?.dayId).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const draftId = '00000000-0000-4000-8000-0000000d01a0';
    expect(plannerHrefOf(scheduled)).toBe(
      `/organic?tab=planner&draftId=${draftId}&weekStartId=${scheduled?.dayId}`,
    );
    expect(plannerHrefOf(null)).toBeNull();
  });

  it('maps a persisted failure sentence back to its kind', () => {
    expect(creativeFichaOf(fx.failed, CREATIVE_NOW).failure).toBe('run_stopped');
  });

  it('reads per piece the hook and copy of the caption that posts it, and its format', () => {
    const f = creativeFichaOf(fx.review, CREATIVE_NOW);
    const [feed, story] = f.pieces;
    expect(feed).toMatchObject({
      ref: 'v1_feed',
      aspectRatio: '4:5',
      hook: 'Tu primera clase va por nosotros',
      copy: 'Tu primera clase va por nosotros. Reserva desde el link de la bio.',
      slots: 2,
    });
    // The story format is not posted: no caption, so no hook of its own.
    expect(story).toMatchObject({ ref: 'v1_story', aspectRatio: '9:16', hook: null, copy: null, slots: 0 });
  });

  it('groups the same prompt across aspect ratios into one variation with its hook', () => {
    const f = creativeFichaOf(fx.review, CREATIVE_NOW);
    expect(f.variations).toEqual([
      { index: 1, refs: ['v1_feed', 'v1_story'], hook: 'Tu primera clase va por nosotros', formats: ['4:5', '9:16'] },
      { index: 2, refs: ['v2_feed', 'v2_story'], hook: 'Tu primera clase: $0', formats: ['4:5', '9:16'] },
      {
        index: 3,
        refs: ['v3_feed', 'v3_story'],
        hook: '¿Primera vez? La clase va por nosotros',
        formats: ['4:5', '9:16'],
      },
    ]);
    // Without placements there is no caption to read a hook from.
    expect(creativeFichaOf(fx.noDestination, CREATIVE_NOW).variations.every((v) => v.hook === null)).toBe(true);
  });

  it('reads a placement that left posts out as ready to place again, with why', () => {
    const f = creativeFichaOf(fx.partial, CREATIVE_NOW);
    expect(f.phase).toBe('ready');
    expect(f.failure).toBe('placement_partial');
    expect(creativeActionsOf(f).deliver).toBe(true);
  });

  it('reads an edit of an existing piece as the base and the change', () => {
    const edited = creativeProposalSchema.parse({
      ...fx.review,
      input: {
        title: 'Cambiar el titular',
        nodes: [],
        edits: [{ kind: 'edit', ref: 'canvas_titular', data: { text: 'Nuevo' } }],
        connections: [],
        placements: [],
      },
      quote: null,
      refToId: {},
      editReview: [{ ref: 'canvas_titular', label: 'Titular', summary: 'Texto: “Nuevo”' }],
    });
    const f = creativeFichaOf(edited, CREATIVE_NOW);
    expect(f.base).toEqual({ ref: 'canvas_titular', label: 'Titular', summary: 'Texto: “Nuevo”' });
    expect(f.edits.map((e) => e.label)).toEqual(['Titular']);
    expect(f.price).toBeNull();
    expect(creativeActionsOf(f).create).toBe(true);
  });
});

describe('creativeFichaOf, when the proposal says what was asked for', () => {
  it('reads the summary, the base, each group’s changes and what stays', () => {
    const f = creativeFichaOf(fx.variation, CREATIVE_NOW);
    expect(f.title).toBe('3 variaciones para probar otro gancho');
    expect(f.kind).toBe('variation');
    expect(f.base).toMatchObject({
      label: 'Carrusel de la clase gratis',
      summary: 'Tu primera clase es gratis. Reserva hoy.',
      date: '2026-12-12T16:00:00.000Z',
      assetId: CREATIVE_BASE_ASSET_ID,
      versionId: CREATIVE_BASE_VERSION_ID,
    });
    expect(f.variations).toHaveLength(3);
    // Both formats of a group name the same change: it is said once.
    expect(f.variations[0]).toMatchObject({
      refs: ['v1_feed', 'v1_story'],
      formats: ['4:5', '9:16'],
      changes: [{ kind: 'hook', text: 'Tu primera clase va por nosotros' }],
    });
    expect(f.variations[2]?.changes?.map((c) => c.kind)).toEqual(['hook', 'photo']);
    expect(f.keeps).toEqual(['copy']);
  });

  it('a new piece has no base: a wire from the room is a reference', () => {
    const f = creativeFichaOf(fx.freshPiece, CREATIVE_NOW);
    expect(f.kind).toBe('new');
    expect(f.base).toBeNull();
    expect(f.keeps).toEqual([]);
  });

  it('an older proposal says neither its kind nor what stays, and keeps its derivation', () => {
    const f = creativeFichaOf(fx.review, CREATIVE_NOW);
    expect(f.kind).toBeNull();
    expect(f.base?.ref).toBe('canvas_carrusel_base');
    expect(f.keeps).toEqual([]);
    expect(f.variations.every((v) => v.changes === undefined)).toBe(true);
    expect(f.campaign).toBeNull();
    expect(f.spent).toBeNull();
  });

  it('beside described variations, a piece that only feeds one is not a variation', () => {
    const { input } = fx.variation;
    const f = creativeFichaOf(
      creativeProposalSchema.parse({
        ...fx.variation,
        input: {
          ...input,
          nodes: [
            ...input.nodes,
            { ref: 'plate', type: 'nanoGen', data: { positivePrompt: 'Fondo', aspectRatio: '1:1' } },
            { ref: 'extra', type: 'nanoGen', data: { positivePrompt: 'Otra', aspectRatio: '1:1' } },
          ],
          connections: [...input.connections, { from_ref: 'plate', to_ref: 'v1_feed' }],
        },
      }),
      CREATIVE_NOW,
    );
    expect(f.variations.map((v) => v.refs[0])).toEqual(['v1_feed', 'v2_feed', 'v3_feed', 'extra']);
  });

  it('reads the campaign: one ad per piece and ad set, and the ad one replaces', () => {
    const f = creativeFichaOf(fx.campaignReady, CREATIVE_NOW);
    expect(f.destination).toBeNull();
    expect(f.campaign).toEqual({
      name: 'Reservas enero',
      adSets: [{ id: '20', name: 'Mujeres 25-40' }],
      ads: 3,
      pieces: 3,
      replaces: [{ name: 'Clase gratis 1', adId: '120001' }],
    });
    expect(f.pieces[0]?.hook).toBe('Tu primera clase va por nosotros');
    expect(creativeActionsOf(f)).toEqual({ create: false, deliver: false, campaign: true, reject: true });
    // Not offered before every piece is ready, nor once sent.
    expect(creativeActionsOf(creativeFichaOf(fx.campaignReview, CREATIVE_NOW)).campaign).toBe(false);
    const sent = creativeFichaOf(fx.campaignSent, CREATIVE_NOW);
    expect(creativeActionsOf(sent).campaign).toBe(false);
    expect(sent.delivery).toBeNull();
  });

  it('ads that were not sent can be sent again, with why', () => {
    const f = creativeFichaOf(fx.campaignNotFiled, CREATIVE_NOW);
    expect(f.failure).toBe('campaign_not_filed');
    expect(creativeActionsOf(f).campaign).toBe(true);
  });
});

describe('hookOf', () => {
  it('takes the fewest whole sentences of the first line that make four words', () => {
    expect(hookOf('¿Primera vez? La clase va por nosotros. Reserva hoy.')).toBe(
      '¿Primera vez? La clase va por nosotros',
    );
    expect(hookOf('Tu primera clase: $0. Ven cuando quieras.')).toBe('Tu primera clase: $0');
    expect(hookOf('Nuevo horario\nAbrimos a las 6 de la mañana.')).toBe('Nuevo horario');
    expect(hookOf('¡Ya!')).toBe('¡Ya!');
    expect(hookOf('  \n ')).toBeNull();
  });

  it('cuts a long opening at a word, with an ellipsis', () => {
    const hook = hookOf(`${'palabra '.repeat(30)}fin.`);
    expect(hook?.length).toBeLessThanOrEqual(90);
    expect(hook?.endsWith('…')).toBe(true);
    expect(hook?.includes('palab…')).toBe(false);
  });

});

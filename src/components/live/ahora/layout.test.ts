// Ahora laid out from its plan (layout.ts): the approved screens' order on the page, the rows they
// share, the folded and taken-off lines, and the order held while the page is open. The scenes are
// the gallery's invented brand (../__gallery__/ahora.ts).

import { describe, expect, it } from 'bun:test';
import {
  buildLiveAhoraPlan,
  type LiveAhoraPlan,
  type LiveEnvelope,
  type LiveModule,
} from '@continuum/contracts';
import { AHORA_SCENE_NOW, AHORA_TIME_ZONE, ahoraScene, ahoraScenePlan } from '../__gallery__/ahora';
import { contentSizeOf } from '../forms/size';
import { ahoraLayout, drawnOrder, risenSlots } from './layout';

const baseOf = (modules: readonly LiveModule[]) => modules.filter((module) => !module.ownerUserId);

function laidOut(
  shown: LiveAhoraPlan,
  live: LiveAhoraPlan,
  modules: readonly LiveModule[],
  locale: 'es' | 'en' = 'es',
  paused = false,
) {
  return ahoraLayout({
    shown,
    live,
    modules: baseOf(modules),
    locale,
    contentOf: contentSizeOf,
    paused,
  });
}

const slotsOf = (layout: ReturnType<typeof laidOut>) =>
  layout.stream.sections.map((section) => section.slot ?? section.key);
const rowsOf = (layout: ReturnType<typeof laidOut>) =>
  layout.stream.sections.map((section) => [
    section.slot,
    section.band,
    section.col,
    section.columns,
  ]);

describe('the morning (S1)', () => {
  const scene = ahoraScene('morning', 'es');
  const layout = laidOut(scene.shown, scene.live, scene.modules);

  it('opens on the summary, then every slot with something to say, by its points', () => {
    const brief = scene.modules.find((module) => module.type === 'home-brief');
    expect(layout.stream.headline).toBe(brief?.id ?? null);
    expect(slotsOf(layout)).toEqual([
      'waiting',
      'overnight',
      'pacing',
      'fading',
      'studio',
      'best',
      'planner',
      'organicWeek',
    ]);
  });

  it('says a title once: a module named like its slot leaves the name to the slot', () => {
    const typesOf = (ids: ReadonlySet<string>) =>
      scene.modules.filter((module) => ids.has(module.id)).map((module) => module.type);
    expect(typesOf(layout.echoes).sort()).toEqual([
      'fading-creative-alert',
      'home-organic-week',
      'home-overnight',
    ]);
  });

  it('fills the rows wide + narrow, narrow + wide, narrow + narrow, and the full ones alone', () => {
    expect(rowsOf(layout)).toEqual([
      ['waiting', 0, 1, 8],
      ['overnight', 0, 9, 4],
      ['pacing', 1, 1, 4],
      ['fading', 1, 5, 8],
      ['studio', 2, 1, 6],
      ['best', 2, 7, 6],
      ['planner', 3, 1, 12],
      ['organicWeek', 4, 1, 12],
    ]);
  });

  it('draws each slot under its title, its members stacked in its own grid', () => {
    const waiting = layout.stream.sections.find((section) => section.slot === 'waiting');
    expect(waiting?.title).toBe('Lo que espera de ti');
    expect(waiting?.kind).toBe('ahora');
    expect(waiting?.placements.map((placement) => [placement.row, placement.colSpan])).toEqual([
      [1, 8],
      [2, 8],
      [3, 8],
    ]);
    expect(waiting?.rows.length).toBe(3);
  });

  it('folds the slot with nothing to say into «Sin novedades», with its reason', () => {
    expect(layout.quiet).toEqual([
      {
        id: 'competition',
        title: 'Lo nuevo de tu competencia',
        note: 'Nada nuevo en los últimos 3 días',
      },
    ]);
    expect(layout.hidden).toEqual([]);
  });

  it('never draws the reader’s own questions among the slots', () => {
    const question = scene.modules.find((module) => module.ownerUserId);
    const placed = layout.stream.sections.flatMap((section) => section.placements.map((p) => p.id));
    expect(question).toBeDefined();
    expect(placed).not.toContain(question?.id);
  });

  it('says the titles in the canvas language', () => {
    const english = ahoraScene('morning', 'en');
    const en = laidOut(english.shown, english.live, english.modules, 'en');
    expect(en.stream.sections[0]?.title).toBe('Waiting on you');
    expect(en.quiet[0]?.title).toBe('New from your competitors');
  });
});

describe('the afternoon (S2), opened again after seeing the morning', () => {
  const scene = ahoraScene('afternoon', 'es');
  const layout = laidOut(scene.shown, scene.live, scene.modules);

  it('drops «Anoche» after 12:00, folds the paused ad and brings the competition in', () => {
    expect(slotsOf(layout)).toEqual([
      'waiting',
      'pacing',
      'studio',
      'best',
      'planner',
      'organicWeek',
      'competition',
    ]);
    expect(layout.quiet.map((line) => line.id)).toEqual(['fading']);
  });

  it('keeps «Lo que espera de ti» above the month: 5 points are not the 10 it takes to pass', () => {
    expect(scene.shown.slots.pacing?.score).toBe(70);
    // The two drafts waiting in the approval queue are the planner's drafts (M5), counted once.
    expect(scene.shown.slots.waiting?.score).toBe(65);
    expect(slotsOf(layout).indexOf('waiting')).toBeLessThan(slotsOf(layout).indexOf('pacing'));
  });

  it('on a first opening, the month goes first, as the approved S2 draws it', () => {
    const fresh = ahoraScenePlan('afternoon', 'es').plan;
    expect(fresh.order.slice(0, 4)).toEqual(['summary', 'pacing', 'waiting', 'studio']);
  });

  it('draws only the members that have something to say (the resolved Scout alert leaves)', () => {
    const waiting = layout.stream.sections.find((section) => section.slot === 'waiting');
    const scout = scene.modules.find((module) => module.type === 'watchman-paid-alert');
    expect(waiting?.placements.map((placement) => placement.id)).not.toContain(scout?.id);
    expect(waiting?.placements.length).toBe(1);
  });
});

describe('the page holds its order (design §3.3 rule 6)', () => {
  const scene = ahoraScene('pill', 'es');

  it('keeps the held order and the folded line while the competition starts talking', () => {
    const layout = laidOut(scene.shown, scene.live, scene.modules);
    expect(slotsOf(layout)).not.toContain('competition');
    expect(layout.quiet.map((line) => line.id)).toEqual(['competition']);
    expect(drawnOrder(scene.shown, scene.live)).toEqual(scene.shown.order);
  });

  it('counts what would sit higher for the pill', () => {
    expect(risenSlots(scene.shown, scene.live)).toEqual(['competition']);
    expect(risenSlots(scene.shown, scene.shown)).toEqual([]);
  });

  it('draws the new order once the reader takes it', () => {
    const layout = laidOut(scene.live, scene.live, scene.modules);
    expect(slotsOf(layout).at(-1)).toBe('competition');
    expect(layout.quiet).toEqual([]);
  });

  it('does not count a slot that only left as lifting the ones under it', () => {
    const left = { ...scene.shown, order: scene.shown.order.filter((id) => id !== 'overnight') };
    expect(risenSlots(scene.shown, left)).toEqual([]);
  });

  it('counts a slot that climbed past another', () => {
    const order = [...scene.shown.order];
    const [a, b] = [order.indexOf('studio'), order.indexOf('fading')];
    [order[a], order[b]] = [order[b] as string, order[a] as string];
    expect(risenSlots(scene.shown, { ...scene.shown, order })).toEqual(['studio']);
  });
});

describe('the reader’s own arrangement', () => {
  const morning = ahoraScene('morning', 'es');
  const planWith = (prefs: LiveAhoraPlan['prefs']) =>
    buildLiveAhoraPlan({
      modules: morning.modules,
      order: morning.order,
      now: Date.parse(AHORA_SCENE_NOW.morning),
      timeZone: AHORA_TIME_ZONE,
      prefs,
      lastSeen: morning.shown.order,
    });

  it('lists a slot taken off Ahora to bring back, and draws it nowhere else', () => {
    const plan = planWith({ pins: [], demoted: {}, hidden: ['fading'] });
    const layout = laidOut(plan, plan, morning.modules);
    expect(slotsOf(layout)).not.toContain('fading');
    expect(layout.hidden).toEqual([{ id: 'fading', title: 'Anuncios que se cansan', note: null }]);
  });

  it('draws a pinned slot right under the summary', () => {
    const plan = planWith({ pins: ['organicWeek'], demoted: {}, hidden: [] });
    const layout = laidOut(plan, plan, morning.modules);
    expect(slotsOf(layout).slice(0, 2)).toEqual(['waiting', 'organicWeek']);
  });
});

describe('modules Ahora has no slot for', () => {
  const morning = ahoraScene('morning', 'es');
  const source = { surface: 'http', endpoint: '/x' } as const;
  const loose: LiveModule = {
    ...(morning.modules[1] as LiveModule),
    id: '00000000-0000-4000-8000-00000000abcd',
    type: 'paid-ad-table',
    archetype: 'table',
    title: 'Ads',
    size: 'L',
    envelope: {
      status: 'ready',
      data: { columns: [{ key: 'ad', label: 'Ad', kind: 'text' }], rows: [] },
      asOf: '2026-12-30T12:00:00.000Z',
      source,
    } satisfies LiveEnvelope,
  };

  it('draws one placed after the page opened after the ranked slots, titled by itself', () => {
    const modules = [...morning.modules, loose];
    const live = buildLiveAhoraPlan({
      modules,
      order: modules.map((module) => module.id),
      now: Date.parse(AHORA_SCENE_NOW.morning),
      timeZone: AHORA_TIME_ZONE,
      lastSeen: morning.shown.order,
    });
    const layout = laidOut(morning.shown, live, modules);
    const last = layout.stream.sections.at(-1);
    expect(last?.placements.map((placement) => placement.id)).toEqual([loose.id]);
    expect(last?.slot).toBeUndefined();
    expect(last?.title).toBe('Ads');
  });
});

describe('paused for non-payment (S5)', () => {
  const scene = ahoraScene('paused', 'es');
  const layout = laidOut(scene.shown, scene.live, scene.modules, 'es', true);

  it('keeps on the page only what is not paid for: what waits on you and the studio', () => {
    expect(slotsOf(layout)).toEqual(['waiting', 'studio']);
  });

  it('folds the summary to one line with no figures: a last brief would read as today’s', () => {
    expect(layout.stream.headline).toBeNull();
    expect(layout.paused[0]).toEqual({ id: 'summary', title: 'Resumen de Jaina', note: null });
    // Not paused: the summary is the canvas headline, as before.
    expect(laidOut(scene.shown, scene.live, scene.modules).stream.headline).not.toBeNull();
  });

  it('folds Scout and Optimizer to one line, Scout’s alert out of «Lo que espera de ti»', () => {
    const waiting = layout.stream.sections.find((section) => section.slot === 'waiting');
    const scout = scene.modules.find((module) => module.type === 'watchman-paid-alert');
    const failed = scene.modules.find((module) => module.type === 'publish-failed-alert');
    const queue = scene.modules.find((module) => module.type === 'actions-recommended');
    expect(new Set(waiting?.placements.map((cell) => cell.id))).toEqual(
      new Set([failed?.id ?? '', queue?.id ?? '']),
    );
    expect(scout?.envelope.status).toBe('missing');
    const watch = layout.paused.filter((line) => line.id === 'watch');
    expect(watch).toEqual([{ id: 'watch', title: 'Scout y Optimizer', note: null }]);
    expect(layout.paused.map((line) => line.id)).not.toContain('overnight');
    expect(laidOut(scene.shown, scene.live, scene.modules, 'en', true).paused[1]?.title).toBe(
      'Scout and Optimizer',
    );
  });

  it('folds every paid slot to one line under «En pausa», never among «Sin novedades»', () => {
    expect(layout.paused.map((line) => line.id)).toEqual([
      'summary',
      'watch',
      'pacing',
      'fading',
      'best',
      'planner',
      'organicWeek',
      'competition',
    ]);
    expect(layout.paused.map((line) => line.title)).toContain('Ritmo del mes');
    expect(layout.quiet.map((line) => line.id)).not.toContain('competition');
    const drawnIds = new Set(
      layout.stream.sections.flatMap((section) => section.placements.map((cell) => cell.id)),
    );
    const paid = scene.modules.filter((module) => module.envelope.status === 'missing');
    expect(paid.some((module) => drawnIds.has(module.id))).toBe(false);
  });

  it('a slot the reader took off stays off, paused or not', () => {
    const live = { ...scene.live, hidden: ['pacing'] };
    const off = laidOut(scene.shown, live, scene.modules, 'es', true);
    expect(off.paused.map((line) => line.id)).not.toContain('pacing');
    expect(off.hidden.map((line) => line.id)).toEqual(['pacing']);
  });
});

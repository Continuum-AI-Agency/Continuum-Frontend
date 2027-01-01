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

  // The approved S2 drew the month first here; since 2026-12-30 (owner) «Lo que espera de ti»
  // stays on top whenever something waits.
  it('on a first opening too, «Lo que espera de ti» stays on top while something waits', () => {
    const fresh = ahoraScenePlan('afternoon', 'es').plan;
    expect(fresh.order.slice(0, 4)).toEqual(['summary', 'waiting', 'pacing', 'studio']);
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

// Boards found on real brands on 2026-12-30 (W53 beta check), rebuilt with invented names and
// figures in the same shapes (../__gallery__/ahora.ts first-open, lacking, quiet).
describe('real boards: what has nothing of its own is a line', () => {
  const linesOf = (layout: ReturnType<typeof laidOut>) =>
    layout.quiet.map((line) => [line.id.startsWith('module:') ? 'setup' : line.id, line.note]);

  it('three empty cards, the summary that found nothing and Setup fold, also from a plan that drew them', () => {
    const scene = ahoraScene('lacking', 'es');
    const setup = scene.modules.find((module) => module.type === 'home-setup');
    const setupKey = `module:${setup?.id}`;
    // As a Backend still on the earlier contracts serves it: the summary first, Setup under it,
    // and the empty slots drawn as cards.
    const drawnBefore = ['summary', setupKey, ...scene.shown.order, 'fading', 'studio', 'best'];
    const served = {
      ...scene.shown,
      order: drawnBefore,
      quiet: scene.shown.quiet.filter((id) => !drawnBefore.includes(id)),
    };
    for (const shown of [served, scene.shown]) {
      const layout = laidOut(shown, scene.live, scene.modules);
      expect(layout.stream.headline).toBeNull();
      expect(slotsOf(layout)).toEqual([
        'waiting',
        'organicWeek',
        expect.stringContaining('ahora:module:'),
      ]);
      expect(linesOf(layout)).toEqual([
        ['summary', 'Sin resumen todavía'],
        ['setup', 'Todo está conectado'],
        ['overnight', 'El Optimizer no registró ninguna acción en las últimas 24 horas'],
        ['fading', 'No hay ninguna cuenta publicitaria de Meta vinculada a esta marca'],
        ['studio', expect.any(String)],
        ['best', 'No hay ninguna cuenta publicitaria de Meta vinculada a esta marca'],
        ['planner', 'Tu semana ya está llena'],
        ['competition', expect.any(String)],
      ]);
      const best = layout.quiet.find((line) => line.id === 'best');
      expect(best?.lacks).toBe(true);
      expect(best?.nodata).toBeUndefined();
      expect(layout.quiet.find((line) => line.id === 'fading')?.nodata).toBe(true);
      // «Sin resumen todavía»: the summary folds only when it has no brief.
      expect(layout.quiet.find((line) => line.id === 'summary')?.nodata).toBe(true);
      expect(layout.quiet.find((line) => line.id === 'overnight')?.nodata).toBeUndefined();
      expect(best?.fix?.action).toEqual({
        label: 'Conectar Meta Ads',
        kind: 'href',
        value: '/settings?section=integrations&platform=meta_ads',
      });
      expect(layout.quiet.find((line) => line.id === setupKey)?.title).toBe('Configuración');
    }
  });

  it('a quiet board: Setup is a titled line that says what is left to connect, with its one action', () => {
    const scene = ahoraScene('quiet', 'es');
    const layout = laidOut(scene.shown, scene.live, scene.modules);
    expect(slotsOf(layout)).toEqual(['best']);
    const setup = layout.quiet[0];
    expect(setup?.title).toBe('Configuración');
    expect(setup?.note).toBe('Falta conectar Google Ads');
    expect(setup?.lacks).toBe(true);
    expect(setup?.fix?.action).toEqual({
      kind: 'href',
      label: 'Conectar',
      value: '/settings/integrations',
    });
  });

  it('a first opening, settled: «Lo que espera de ti» first, one «Anoche» line for Optimizer and Scout', () => {
    const scene = ahoraScene('first-open', 'es');
    const layout = ahoraLayout({
      shown: scene.shown,
      live: scene.live,
      modules: baseOf(scene.modules),
      locale: 'es',
      contentOf: contentSizeOf,
      scoutQuiet: true,
    });
    expect(slotsOf(layout)).toEqual(['waiting', 'pacing', 'fading', 'best', 'organicWeek']);
    expect(linesOf(layout)[0]).toEqual([
      'overnight',
      'Nada corrió solo anoche y Scout no vio cambios',
    ]);
  });

  it('inside a slot that speaks, a member that only says what is missing is not drawn', () => {
    const scene = ahoraScene('morning', 'es');
    const modules = scene.modules.map((module) =>
      module.type === 'home-creative'
        ? {
            ...module,
            envelope: {
              status: 'missing',
              reasonCode: 'no_ad_account',
              reason: 'Falta la cuenta publicitaria.',
              source: module.envelope.source,
            } as LiveEnvelope,
          }
        : module,
    );
    const layout = laidOut(scene.shown, scene.live, modules);
    const best = layout.stream.sections.find((section) => section.slot === 'best');
    const types = best?.placements.map(
      (placement) => modules.find((module) => module.id === placement.id)?.type,
    );
    expect(types).toEqual(['organic-top-posts']);
  });
});

// Owner 2026-12-30: whenever something waits, «Lo que espera de ti» is a card at the top and never
// folds to «Nada espera tu decisión». Waiting is drafts whose day passed, drafts for next week and
// anything else pending approval; it folds to its line only when nothing at all waits. The quiet
// board has nothing waiting; each case swaps one stored read for one that waits, as the inbox and
// the planner store them.
describe('whenever something waits, «Lo que espera de ti» is a card at the top', () => {
  const source = { surface: 'http', endpoint: '/x' } as const;
  const scene = ahoraScene('quiet', 'es');
  const ready = (data: unknown) =>
    ({ status: 'ready', data, asOf: '2026-12-30T15:18:00.000Z', source }) as LiveEnvelope;
  const swap = (modules: readonly LiveModule[], type: string, envelope: LiveEnvelope) =>
    modules.map((module) => (module.type === type ? { ...module, envelope } : module));
  const queue = (items: readonly { kind: string; body?: string; title?: string }[]) =>
    ready({
      items: items.map((item, index) => ({
        id: `act-${index}`,
        at: '2026-12-30T15:00:00.000Z',
        title: `Borrador ${index + 1}`,
        ...item,
      })),
    });
  // A week ago: past the 48 h that make it urgent, inside the 14 days the Backend lists a failure
  // for (older ones leave the alert, so they no longer wait).
  const lastWeek = ready({
    severity: 'warning',
    headline: '1 publicación no salió',
    items: [
      {
        id: 'draft-old',
        title: '«Clase abierta de diciembre»',
        tone: 'bad',
        dayId: '2026-12-23',
        time: '10:00',
        failure: {
          kind: 'meta_permission',
          action: 'reconnect',
          tone: 'error',
          platform: 'instagram',
          storedReason: null,
        },
      },
    ],
  });
  // A first opening over these reads: the plan the Backend serves is the one the page draws.
  const opened = (modules: readonly LiveModule[]) => {
    const plan = buildLiveAhoraPlan({
      modules,
      order: scene.order,
      now: Date.parse(AHORA_SCENE_NOW.quiet),
      timeZone: AHORA_TIME_ZONE,
    });
    return laidOut(plan, plan, modules);
  };

  it('with nothing waiting it is the line «Nada espera tu decisión»', () => {
    const layout = opened(scene.modules);
    expect(slotsOf(layout)).not.toContain('waiting');
    expect(layout.quiet.find((line) => line.id === 'waiting')?.note).toBe(
      'Nada espera tu decisión',
    );
  });

  it.each([
    {
      name: 'drafts whose day passed (the inbox stores them as «publicado»)',
      type: 'actions-recommended',
      envelope: queue([
        { kind: 'publish', body: 'publicado' },
        { kind: 'publish', body: 'publicado' },
      ]),
    },
    {
      name: 'a draft for next week',
      type: 'actions-recommended',
      envelope: queue([{ kind: 'schedule', body: 'programado para 2027-01-05 01:00' }]),
    },
    {
      name: 'a change to approve',
      type: 'actions-recommended',
      envelope: queue([{ kind: 'budget', title: 'Subir presupuesto' }]),
    },
    {
      name: 'a post that did not go out a week ago',
      type: 'publish-failed-alert',
      envelope: lastWeek,
    },
  ])('$name: a card at the top, never the line', ({ type, envelope }) => {
    const modules = swap(scene.modules, type, envelope);
    const layout = opened(modules);
    expect(slotsOf(layout)[0]).toBe('waiting');
    expect(layout.quiet.map((line) => line.id)).not.toContain('waiting');
    const waiting = layout.stream.sections.find((section) => section.slot === 'waiting');
    const member = modules.find((module) => module.type === type);
    expect(waiting?.placements.map((placement) => placement.id)).toContain(member?.id);
  });

  it('drafts that land while the page is open come up as the pill, not a jump', () => {
    const modules = swap(
      scene.modules,
      'actions-recommended',
      queue([{ kind: 'publish', body: 'publicado' }]),
    );
    const live = buildLiveAhoraPlan({
      modules,
      order: scene.order,
      now: Date.parse(AHORA_SCENE_NOW.quiet),
      timeZone: AHORA_TIME_ZONE,
      lastSeen: scene.shown.order,
      heldQuiet: scene.shown.quiet,
    });
    expect(live.order[0]).toBe('waiting');
    expect(risenSlots(scene.shown, live)).toContain('waiting');
  });
});

// A folded line says only what the page knows (2026-12-30 beta: «Esta semana en el planner. Tu
// semana ya está llena.» over a week with nothing scheduled, «Nada nuevo en los últimos 3 días»
// for a brand that follows no competitor). The quiet board rebuilds that brand with invented names
// and the stored rows' shapes; the variants swap one module's read for another the page can hold.
describe('a folded line says only what the page knows', () => {
  const source = { surface: 'http', endpoint: '/x' } as const;
  const scene = ahoraScene('quiet', 'es');
  const english = ahoraScene('quiet', 'en');
  const missing = (reasonCode: string, reason?: string, fix?: { label: string; action: string }) =>
    ({
      status: 'missing',
      reasonCode,
      ...(reason ? { reason } : {}),
      ...(fix ? { fix } : {}),
      source,
    }) as LiveEnvelope;
  const ready = (data: unknown) =>
    ({ status: 'ready', data, asOf: '2026-12-30T15:18:00.000Z', source }) as LiveEnvelope;
  const reading: LiveEnvelope = { status: 'pending', reasonCode: 'job_running', source };
  const swap = (modules: readonly LiveModule[], type: string, envelope: LiveEnvelope) =>
    modules.map((module) => (module.type === type ? { ...module, envelope } : module));
  // The plan the page builds again over the modules on screen, holding the quiet board it opened.
  const liveOf = (modules: readonly LiveModule[], from = scene) =>
    buildLiveAhoraPlan({
      modules,
      order: from.order,
      now: Date.parse(AHORA_SCENE_NOW.quiet),
      timeZone: AHORA_TIME_ZONE,
      lastSeen: from.shown.order,
      heldQuiet: from.shown.quiet,
    });
  const lineOf = (
    modules: readonly LiveModule[],
    id: string,
    from = scene,
    locale: 'es' | 'en' = 'es',
  ) =>
    laidOut(from.shown, liveOf(modules, from), modules, locale).quiet.find(
      (line) => line.id === id,
    );
  const week = (dates: readonly string[]) =>
    ready({
      from: '2026-12-28',
      to: '2027-01-03',
      events: dates.map((date, index) => ({
        id: `e-${index}`,
        date,
        time: '10:00',
        title: `Post ${index + 1}`,
        channel: 'instagram',
        status: 'Programada',
        tone: 'neutral',
      })),
    });

  it('the quiet board: each line is the read’s own words, the empty queue keeps its own', () => {
    expect(scene.shown.quiet).toEqual(expect.arrayContaining(['planner', 'competition']));
    const layout = laidOut(scene.shown, scene.live, scene.modules);
    expect(
      layout.quiet.map((line) => [line.id.startsWith('module:') ? 'setup' : line.id, line.note]),
    ).toEqual([
      ['setup', 'Falta conectar Google Ads'],
      ['waiting', 'Nada espera tu decisión'],
      ['overnight', 'El Optimizer no registró ninguna acción en las últimas 24 horas'],
      ['fading', 'Ningún anuncio se está cansando'],
      ['studio', 'Nada está esperando revisión'],
      ['planner', 'No hay nada planeado esta semana'],
      ['organicWeek', 'No se publicó, programó ni redactó nada esta semana'],
      ['competition', 'Todavía no sigues a ningún competidor'],
    ]);
  });

  // Owner 2026-12-30 (question 2, b): a line with nothing read to vouch for draws a neutral grey
  // dot, never the green ✓ of «Sin novedades». The ✓ stays for a read that landed with nothing
  // that needs the reader; the plug for what is left to connect.
  const marks = (layout: ReturnType<typeof laidOut>) =>
    layout.quiet.map((line) => [
      line.id.startsWith('module:') ? 'setup' : line.id,
      line.lacks ? 'lacks' : line.nodata ? 'nodata' : 'quiet',
    ]);

  it('a line with no data draws the grey dot; a read with nothing new keeps the ✓', () => {
    expect(marks(laidOut(scene.shown, scene.live, scene.modules))).toEqual([
      ['setup', 'lacks'],
      ['waiting', 'quiet'],
      ['overnight', 'quiet'],
      ['fading', 'quiet'],
      ['studio', 'quiet'],
      ['planner', 'nodata'],
      ['organicWeek', 'nodata'],
      ['competition', 'nodata'],
    ]);
  });

  it('an empty review queue and a night with nothing logged are answers: the ✓', () => {
    const layout = laidOut(scene.shown, scene.live, scene.modules);
    for (const id of ['studio', 'overnight']) {
      const line = layout.quiet.find((one) => one.id === id);
      expect(line?.nodata).toBeUndefined();
      expect(line?.lacks).toBeUndefined();
    }
  });

  it('a slot still being read, or whose read did not land, draws the grey dot', () => {
    const failed = {
      status: 'unavailable',
      reasonCode: 'read_failed',
      reason: 'No se pudo leer este módulo ahora; el resto del lienzo no cambia.',
      source,
    } as LiveEnvelope;
    for (const envelope of [reading, failed]) {
      for (const [type, id] of [
        ['planner-week-glance', 'planner'],
        ['competitor-new-ads-alert', 'competition'],
        ['library-review-queue', 'studio'],
      ] as const) {
        expect(lineOf(swap(scene.modules, type, envelope), id)?.nodata).toBe(true);
      }
    }
  });

  it('ads with no data to read draw the grey dot, as does a week the planner read empty', () => {
    const noAds = missing('no_data', 'El resumen de creativos no tiene nada que mostrar.');
    const line = lineOf(swap(scene.modules, 'fading-creative-alert', noAds), 'fading');
    expect(line?.note).toBe('El resumen de creativos no tiene nada que mostrar');
    expect(line?.nodata).toBe(true);
    // A past week read empty (this week's empty days are signal C2, a card).
    const empty = ready({ from: '2026-12-21', to: '2026-12-27', events: [] });
    expect(lineOf(swap(scene.modules, 'planner-week-glance', empty), 'planner')?.nodata).toBe(true);
    const full = week(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(
      lineOf(swap(scene.modules, 'planner-week-glance', full), 'planner')?.nodata,
    ).toBeUndefined();
  });

  it('the planner whose read found the week empty says so, never «Tu semana ya está llena»', () => {
    // The stored row, as the Backend serves it in the brand's language.
    const stored = missing('no_data', 'No hay nada planeado del 2026-12-28 al 2027-01-03.');
    expect(lineOf(swap(scene.modules, 'planner-week-glance', stored), 'planner')?.note).toBe(
      'No hay nada planeado del 2026-12-28 al 2027-01-03',
    );
    const bare = swap(scene.modules, 'planner-week-glance', missing('no_data'));
    expect(lineOf(bare, 'planner')).toEqual({
      id: 'planner',
      title: 'Esta semana en el planner',
      note: 'No hay nada programado esta semana',
      nodata: true,
    });
  });

  it('a slot still being read claims nothing: «Todavía no leí tu semana»', () => {
    const modules = swap(scene.modules, 'planner-week-glance', reading);
    expect(lineOf(modules, 'planner')?.note).toBe('Todavía no leí tu semana');
    const competition = swap(scene.modules, 'competitor-new-ads-alert', reading);
    expect(lineOf(competition, 'competition')?.note).toBe('Todavía no leí a tu competencia');
  });

  it('a read that did not land says why', () => {
    const failed = {
      status: 'unavailable',
      reasonCode: 'read_failed',
      reason: 'No se pudo leer este módulo ahora; el resto del lienzo no cambia.',
      source,
    } as LiveEnvelope;
    expect(lineOf(swap(scene.modules, 'planner-week-glance', failed), 'planner')?.note).toBe(
      'No se pudo leer este módulo ahora; el resto del lienzo no cambia',
    );
  });

  it('a week with something on every day left keeps «Tu semana ya está llena»', () => {
    const full = week(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(lineOf(swap(scene.modules, 'planner-week-glance', full), 'planner')?.note).toBe(
      'Tu semana ya está llena',
    );
  });

  it('a week the planner read with no events is never full', () => {
    const empty = ready({ from: '2026-12-21', to: '2026-12-27', events: [] });
    expect(lineOf(swap(scene.modules, 'planner-week-glance', empty), 'planner')?.note).toBe(
      'No hay nada programado esta semana',
    );
  });

  it('a held line whose read now has something new has no words: the pill counts it', () => {
    const modules = swap(scene.modules, 'planner-week-glance', week(['2026-12-30']));
    const live = liveOf(modules);
    expect(live.slots.planner?.standing).toBe('signals');
    expect(risenSlots(scene.shown, live)).toContain('planner');
    expect(lineOf(modules, 'planner')?.note).toBeNull();
  });

  it('no competitor followed: the read’s reason with the Backend’s one button, the grey dot', () => {
    const line = lineOf(scene.modules, 'competition');
    expect(line?.note).toBe('Todavía no sigues a ningún competidor');
    // Following a competitor is not a connection: no plug.
    expect(line?.lacks).toBeUndefined();
    expect(line?.nodata).toBe(true);
    expect(line?.fix?.action).toEqual({
      label: 'Agregar competidores',
      kind: 'href',
      value: '/competitor-spy',
    });
    const bare = swap(scene.modules, 'competitor-new-ads-alert', missing('no_data'));
    expect(lineOf(bare, 'competition')).toEqual({
      id: 'competition',
      title: 'Lo nuevo de tu competencia',
      note: 'Todavía no sigues a ningún competidor',
      nodata: true,
    });
  });

  it('a competition read with no new ad keeps «Nada nuevo en los últimos 3 días»', () => {
    const none = ready({
      severity: 'info',
      headline: 'Ningún competidor lanzó anuncios en los últimos 7 días',
      observed: { label: 'Anuncios nuevos', value: 0, unit: 'count' },
    });
    expect(lineOf(swap(scene.modules, 'competitor-new-ads-alert', none), 'competition')?.note).toBe(
      'Nada nuevo en los últimos 3 días',
    );
  });

  it('a slot that lacks an account with no words of its own says its reason code’s', () => {
    const modules = swap(
      scene.modules,
      'fading-creative-alert',
      missing('no_ad_account', 'no_ad_account'),
    );
    const line = lineOf(modules, 'fading');
    expect(line?.note).toBe('No hay una cuenta publicitaria conectada');
    expect(line?.lacks).toBe(true);
    expect(line?.nodata).toBeUndefined();
  });

  it('says it in the canvas language', () => {
    const at = (modules: readonly LiveModule[], id: string) =>
      lineOf(modules, id, english, 'en')?.note;
    expect(at(swap(english.modules, 'planner-week-glance', missing('no_data')), 'planner')).toBe(
      'Nothing is scheduled this week',
    );
    expect(at(swap(english.modules, 'planner-week-glance', reading), 'planner')).toBe(
      'I have not read your week yet',
    );
    expect(
      at(swap(english.modules, 'competitor-new-ads-alert', missing('no_data')), 'competition'),
    ).toBe('You do not follow any competitor yet');
  });
});

// «Vas en línea con el plan» is the plan's own «En línea con el plan». The month folds whenever
// it is not 10% off (signal M1), so a month with no plan, or 5–10% under it, folds too: its line
// says the read's own status. Away from the month's last two days, which always raise it.
describe('the month folded: its line says where it stands', () => {
  const source = { surface: 'http', endpoint: '/x' } as const;
  const scene = ahoraScene('quiet', 'es');
  const now = Date.parse('2026-12-15T15:18:10.000Z');
  const money = (label: string, value: number | null) => ({
    label,
    value,
    unit: 'currency',
    currency: 'MXN',
  });
  const month = (status: { label: string; tone: string } | null, plan: number | null) => {
    const expected = plan === null ? null : plan / 2;
    const spent = plan === null ? 4_000 : (expected as number) * 0.93;
    return {
      ...(scene.modules[1] as LiveModule),
      id: '00000000-0000-4000-8000-0000000000aa',
      type: 'paid-budget-pacing',
      title: 'Ritmo del mes',
      envelope: {
        status: 'ready',
        data: {
          columns: [{ key: 'scope', label: 'Cuenta o campaña', kind: 'text' }],
          rows: [
            {
              key: 'account',
              cells: {
                scope: { text: 'Cuenta' },
                ...(status ? { status: { badge: status } } : {}),
                spent: { figure: money('Gastado', spent) },
                expected: { figure: money('Esperado a hoy', expected) },
                projected: { figure: money('Cierre proyectado', spent * 2) },
                plan: { figure: money('Plan del periodo', plan) },
              },
            },
          ],
        },
        asOf: '2026-12-15T15:00:00.000Z',
        source,
      } as LiveEnvelope,
    } as LiveModule;
  };
  const lineOf = (pacing: LiveModule) => {
    const modules = [...scene.modules, pacing];
    const plan = buildLiveAhoraPlan({
      modules,
      order: modules.map((module) => module.id),
      now,
      timeZone: AHORA_TIME_ZONE,
    });
    expect(plan.quiet).toContain('pacing');
    return laidOut(plan, plan, modules).quiet.find((line) => line.id === 'pacing');
  };

  it('on plan: «Vas en línea con el plan»', () => {
    const line = lineOf(month({ label: 'En línea con el plan', tone: 'good' }, 10_000));
    expect(line?.note).toBe('Vas en línea con el plan');
    expect(line?.nodata).toBeUndefined();
  });

  it('with no spend plan: «Sin plan», never «on plan»', () => {
    const labelled = lineOf(month({ label: 'Sin plan', tone: 'neutral' }, null));
    expect(labelled?.note).toBe('Sin plan');
    const bare = lineOf(month(null, null));
    expect(bare?.note).toBe('Sin plan de gasto para este mes');
    // Nothing to compare the spend against: the grey dot (owner 2026-12-30).
    expect(labelled?.nodata).toBe(true);
    expect(bare?.nodata).toBe(true);
  });

  it('under the plan by less than 10%: the read’s own «Por debajo del plan»', () => {
    const line = lineOf(month({ label: 'Por debajo del plan', tone: 'warning' }, 10_000));
    expect(line?.note).toBe('Por debajo del plan');
    expect(line?.nodata).toBeUndefined();
  });
});

// The ficha pane: what a project tab draws from the engine's proposal (base, one column per
// variation with its formats, image and hook), what it leaves out because the proposal cannot say
// it, that it is a read and nothing else, that a card's decision makes it read again, and that
// only a project tab draws it. Stand-in: the HTTP client.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { CreativeProposal } from '@continuum/contracts';
import { creativeCanvasPath, creativeProposalSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api/errors';
import { buildCanvasIndex } from '../../index/model';
import { readTabIndexEntry, tabIndexKey } from '../../index/store';
import {
  CREATIVE_BRAND_ID,
  CREATIVE_CANVAS_ID,
  CREATIVE_NOW,
  CREATIVE_ROOM_ID,
  CREATIVE_SESSION_ID,
  campaignPlan,
  creativeFixtures as fx,
  creativePreviews,
  creativeProject,
} from '../__fixtures__/proposals';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
/** What the engine holds now: every read answers it, a decision moves it. */
let current: CreativeProposal | null = null;
let afterDecide: CreativeProposal | null = null;
let projectsDown = false;

mock.module('@/lib/api/http', () => {
  const request = async ({ path, method = 'GET', body }: { path: string; method?: string; body?: unknown }) => {
    sent.push({ path, method, body });
    if (path.startsWith('/api/live/projects?')) {
      if (projectsDown) throw new ApiError('down', 503, undefined, { error: 'not_deployed' } as never);
      return { projects: [creativeProject] };
    }
    if (path.endsWith('/decide')) {
      current = afterDecide;
      return { project: creativeProject, sessionId: CREATIVE_SESSION_ID, outcome: 'applied', reason: null, proposal: current, campaign: null };
    }
    return {
      project: creativeProject,
      sessionId: CREATIVE_SESSION_ID,
      proposal: current,
      previews: current?.status === 'proposed' ? creativePreviews : null,
      mine: true,
      openUrl: creativeCanvasPath(CREATIVE_ROOM_ID, CREATIVE_SESSION_ID),
      campaign: null,
    };
  };
  return { request, http: { request } };
});

let CreativeProjectPaneView: typeof import('./CreativeProjectPane').CreativeProjectPaneView;
let CreativeProjectPane: typeof import('./CreativeProjectPane').CreativeProjectPane;
let LiveProjectTabBody: typeof import('./LiveProjectTabBody').LiveProjectTabBody;
let LiveCreativeCard: typeof import('../LiveCreativeCard').LiveCreativeCard;
beforeAll(async () => {
  ({ CreativeProjectPaneView, CreativeProjectPane } = await import('./CreativeProjectPane'));
  ({ LiveProjectTabBody } = await import('./LiveProjectTabBody'));
  ({ LiveCreativeCard } = await import('../LiveCreativeCard'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  current = null;
  afterDecide = null;
  projectsDown = false;
});

/** Wired reads use the real clock: give their quotes a far expiry. */
const fresh = (p: CreativeProposal): CreativeProposal =>
  creativeProposalSchema.parse({
    ...p,
    quote: p.quote && { ...p.quote, expires_at: '2999-01-01T00:00:00.000Z' },
  });

const view = (proposal: CreativeProposal | null, extra: Record<string, unknown> = {}) =>
  render(
    <CreativeProjectPaneView
      project={creativeProject}
      proposal={proposal}
      locale="es"
      canvasHref="/organic?roomId=r"
      timeZone="UTC"
      now={CREATIVE_NOW}
      {...extra}
    />,
  );

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe('CreativeProjectPaneView', () => {
  it('draws the base, then each variation with its formats, a provisional photo and its hook', () => {
    view(fx.review);
    expect(screen.getByTestId('creative-pane-title').textContent).toBe(
      'Así serán las 3 variaciones antes de crearlas',
    );
    expect(screen.getByTestId('creative-pane-base').textContent).toContain('Parte de una pieza de tu Canvas');
    const columns = screen.getAllByTestId('creative-pane-variation');
    expect(columns.map((column) => column.querySelector('h3')?.textContent)).toEqual([
      'Variación 1 · 4:5 y 9:16',
      'Variación 2 · 4:5 y 9:16',
      'Variación 3 · 4:5 y 9:16',
    ]);
    expect(screen.getAllByTestId('creative-pane-hook').map((hook) => hook.textContent)).toEqual([
      'Gancho “Tu primera clase va por nosotros”',
      'Gancho “Tu primera clase: $0”',
      'Gancho “¿Primera vez? La clase va por nosotros”',
    ]);
    // No sketches in the read: every variation shows the grey stand-in, marked as such.
    const placeholders = screen.getAllByTestId('creative-pane-placeholder');
    expect(placeholders).toHaveLength(3);
    expect(placeholders.every((tile) => tile.textContent === 'Foto provisional')).toBe(true);
    expect(screen.getByTestId('creative-pane-open-canvas').getAttribute('href')).toBe('/organic?roomId=r');
  });

  it('writes nothing the proposal cannot say', () => {
    view(fx.review);
    const text = screen.getByTestId('creative-pane').textContent ?? '';
    for (const missing of ['Igual', 'Foto nueva', 'Foto la misma', 'Antes en este proyecto', 'Post de', 'Colores', 'Tipografía', 'Tono'])
      expect(text).not.toContain(missing);
    // Decisions stay on the chat card.
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('draws option B’s sketch for a variation when the read carries one', () => {
    view(fx.review, { previews: creativePreviews });
    const tiles = screen.getAllByTestId('creative-sketch-tile');
    expect(tiles).toHaveLength(3);
    expect(tiles.map((tile) => tile.dataset.provisional)).toEqual(['false', 'true', 'true']);
    // One label per stand-in photo: on the image, never a second one from the tile.
    expect(tiles.every((tile) => !tile.textContent?.includes('Foto provisional'))).toBe(true);
    expect(screen.queryByTestId('creative-pane-placeholder')).toBeNull();
    expect(screen.getByTestId('creative-pane-skipped-videos').textContent).toBe(
      '2 videos sin boceto: se ven al crearlos',
    );
    cleanup();
    view(fx.review, { previews: { ...creativePreviews, status: 'pending' } });
    expect(screen.getAllByTestId('creative-pane-placeholder')).toHaveLength(3);
    expect(screen.queryByTestId('creative-pane-skipped-videos')).toBeNull();
  });

  it('shows References only with the logo the brand already has', () => {
    view(fx.review);
    expect(screen.queryByTestId('creative-pane-references')).toBeNull();
    cleanup();
    view(fx.review, { logoUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>' });
    expect(screen.getByTestId('creative-pane-references').textContent).toBe('ReferenciasLogo');
  });

  it('follows the proposal through creating, ready, a partial placement and delivery', () => {
    view(fx.creating);
    expect(screen.queryByTestId('creative-pane-open-planner')).toBeNull();
    expect(screen.getByTestId('creative-pane-title').textContent).toBe('Creando las 3 variaciones');
    expect(screen.getAllByTestId('creative-pane-placeholder')[0]?.textContent).toBe('Foto provisional');
    cleanup();
    view(fx.ready);
    expect(screen.getByTestId('creative-pane-title').textContent).toBe('3 variaciones listas');
    // The run made the pieces: no tile calls their photo provisional, and none fakes a picture.
    const made = screen.getAllByTestId('creative-pane-placeholder');
    expect(made.every((tile) => tile.textContent === '' && tile.dataset.made === 'true')).toBe(true);
    cleanup();
    view(fx.partial);
    expect(screen.getByTestId('creative-pane-sub').textContent).toBe(
      'Algunos borradores no se guardaron. Revisa los que faltan.',
    );
    cleanup();
    view(fx.scheduled);
    expect(screen.getByTestId('creative-pane-title').textContent).toBe(
      'Programado para el sábado, 2 de enero, 16:00',
    );
    expect(screen.getByTestId('creative-pane-sub').textContent).toBe('Instagram y Facebook · confirmado al releer');
    expect(screen.getByTestId('creative-pane-open-planner').getAttribute('href')).toContain(
      '/organic?tab=planner&draftId=00000000-0000-4000-8000-0000000d01a0',
    );
    cleanup();
    view(fx.published);
    expect(screen.getByTestId('creative-pane-title').textContent).toBe('Publicado en Instagram y Facebook');
  });

  it('reads the base, each change and what stays when the proposal says them', () => {
    view(fx.variation, { baseUrl: 'https://signed.example/base.webp' });
    const base = screen.getByTestId('creative-pane-base');
    expect(base.textContent).toContain('Carrusel de la clase gratis');
    expect(base.textContent).toContain('12 de diciembre de 2026');
    expect(screen.getByTestId('creative-base-thumb').getAttribute('src')).toBe('https://signed.example/base.webp');
    expect(screen.getByTestId('creative-pane-keeps').textContent).toBe('Igual el texto');
    expect(screen.getAllByTestId('creative-pane-change')).toHaveLength(4);
  });

  it('pieces sent to a campaign are never called published: the plan says where they are', () => {
    view(fx.campaignSent, { campaign: campaignPlan() });
    expect(screen.getByTestId('creative-pane-title').textContent).toBe('3 variaciones para probar otro gancho');
    expect(screen.getByTestId('creative-pane-sub').textContent).toContain('en pausa');
    cleanup();
    view(fx.campaignSent, { campaign: campaignPlan({ status: 'unknown', ads: [] }) });
    expect(screen.getByTestId('creative-pane-sub').textContent).toContain('No pudimos leer el plan');
  });

  it('a project without a proposal says how to start one', () => {
    view(null);
    expect(screen.getByTestId('creative-pane-empty').textContent).toContain(
      'Todavía no hay una ficha en este proyecto',
    );
    cleanup();
    view(null, { loading: true });
    expect(screen.getByTestId('creative-pane').dataset.state).toBe('loading');
  });

  it('speaks English for an English brand', () => {
    view(fx.review, { locale: 'en' });
    expect(screen.getByTestId('creative-pane-title').textContent).toBe(
      'Your 3 variations, before they are created',
    );
    expect(screen.getAllByTestId('creative-pane-hook')[0]?.textContent).toBe(
      'Hook “Tu primera clase va por nosotros”',
    );
  });
});

describe('CreativeProjectPane', () => {
  it('reads the project’s proposal (the newest conversation in its room) and draws it', async () => {
    current = fresh(fx.review);
    render(
      <QueryClientProvider client={client()}>
        <CreativeProjectPane brandId={CREATIVE_BRAND_ID} project={creativeProject} />
      </QueryClientProvider>,
    );
    await waitFor(() => screen.getByTestId('creative-pane-title'));
    const read = sent.find((s) => s.path.endsWith('/proposal'));
    expect(read?.path).toBe(`/api/live/projects/${CREATIVE_CANVAS_ID}/proposal`);
    expect(read?.body).toEqual({ brandId: CREATIVE_BRAND_ID });
    // The read's free sketches are drawn, one per variation.
    expect(screen.getAllByTestId('creative-sketch-tile')).toHaveLength(3);
    expect(screen.getByTestId('creative-pane-open-canvas').getAttribute('href')).toContain(
      `sessionId=${CREATIVE_SESSION_ID}`,
    );
  });

  it('reads again after the chat card approves, so it never shows the state before', async () => {
    current = fresh(fx.review);
    afterDecide = fx.creating;
    render(
      <QueryClientProvider client={client()}>
        <LiveCreativeCard brandId={CREATIVE_BRAND_ID} canvasId={CREATIVE_CANVAS_ID} sessionId={CREATIVE_SESSION_ID} />
        <CreativeProjectPane brandId={CREATIVE_BRAND_ID} project={creativeProject} />
      </QueryClientProvider>,
    );
    await waitFor(() => screen.getByTestId('creative-card-create'));
    await waitFor(() => screen.getByTestId('creative-pane-title'));
    expect(screen.getByTestId('creative-pane-title').textContent).toBe(
      'Así serán las 3 variaciones antes de crearlas',
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('creative-card-create'));
    });
    await waitFor(() =>
      expect(screen.getByTestId('creative-pane-title').textContent).toBe('Creando las 3 variaciones'),
    );
    // The pane's own read (no conversation named) went out again after the decision.
    const decideAt = sent.findIndex((s) => s.path.endsWith('/decide'));
    const paneReadsAfter = sent
      .slice(decideAt + 1)
      .filter((s) => s.path.endsWith('/proposal') && !(s.body as { sessionId?: string }).sessionId);
    expect(paneReadsAfter.length).toBeGreaterThanOrEqual(1);
  });
});

describe('LiveProjectTabBody', () => {
  const body = (canvasId: string | null) =>
    render(
      <QueryClientProvider client={client()}>
        <LiveProjectTabBody brandId={CREATIVE_BRAND_ID} canvasId={canvasId}>
          <div data-testid="module-board" />
        </LiveProjectTabBody>
      </QueryClientProvider>,
    );

  it('a project tab draws the pane in place of its board', async () => {
    current = fresh(fx.review);
    body(CREATIVE_CANVAS_ID);
    await waitFor(() => screen.getByTestId('creative-pane'));
    expect(screen.queryByTestId('module-board')).toBeNull();
  });

  it("the pane publishes its tab's index, with no parts, and takes it back when it leaves", async () => {
    const key = tabIndexKey(CREATIVE_BRAND_ID, CREATIVE_CANVAS_ID);
    current = fresh(fx.review);
    body(CREATIVE_CANVAS_ID);
    await waitFor(() => screen.getByTestId('creative-pane'));
    const base = readTabIndexEntry(key)?.base;
    expect(base).toBeDefined();
    expect(buildCanvasIndex({ base: base ?? null })).toEqual({ parts: 0, questions: 0, groups: [] });
    cleanup();
    expect(readTabIndexEntry(key)).toBeUndefined();
  });

  it('a saved tab that keeps its board publishes nothing for it', async () => {
    const other = '00000000-0000-4000-8000-00000000ffff';
    body(other);
    await waitFor(() => expect(sent.some((s) => s.path.startsWith('/api/live/projects?'))).toBe(true));
    expect(readTabIndexEntry(tabIndexKey(CREATIVE_BRAND_ID, other))).toBeUndefined();
  });

  it('any other saved tab keeps its board', async () => {
    body('00000000-0000-4000-8000-00000000ffff');
    await waitFor(() => expect(sent.some((s) => s.path.startsWith('/api/live/projects?'))).toBe(true));
    expect(screen.getByTestId('module-board')).toBeTruthy();
    expect(screen.queryByTestId('creative-pane')).toBeNull();
  });

  it('Now reads no project list, and a Backend without project tabs keeps the board', async () => {
    body(null);
    expect(screen.getByTestId('module-board')).toBeTruthy();
    expect(sent).toHaveLength(0);
    cleanup();
    projectsDown = true;
    body(CREATIVE_CANVAS_ID);
    await waitFor(() => expect(sent.some((s) => s.path.startsWith('/api/live/projects?'))).toBe(true));
    expect(screen.getByTestId('module-board')).toBeTruthy();
  });
});

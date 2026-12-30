// The creative card (option A): what it draws in each phase from the engine's proposal, and that
// each button reaches the project's decide route on the exact revision shown, re-reads after it,
// and says why when the Backend refuses (with the new price). Stand-in: the HTTP client.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type CreativeProposal,
  creativeProposalSchema,
  type LiveProjectDecideResponse,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api/errors';
import {
  CREATIVE_BRAND_ID,
  CREATIVE_CANVAS_ID,
  CREATIVE_NOW,
  CREATIVE_SESSION_ID,
  creativeFixtures as fx,
  creativePreviews,
  creativeProject,
} from './__fixtures__/proposals';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
let reads: CreativeProposal[] = [];
let decideAnswer: Partial<LiveProjectDecideResponse> = {};
let refusal: { status: number; body: unknown } | null = null;
/** Holds proposal reads until opened, to look at the card before the read lands. */
let gate: { promise: Promise<void>; open: () => void } | null = null;

mock.module('@/lib/api/http', () => {
  const request = async ({ path, method = 'GET', body }: { path: string; method?: string; body?: unknown }) => {
    sent.push({ path, method, body });
    if (path.endsWith('/decide')) {
      if (refusal) throw new ApiError('refused', refusal.status, undefined, refusal.body as never);
      return {
        project: creativeProject,
        sessionId: CREATIVE_SESSION_ID,
        outcome: 'applied',
        reason: null,
        proposal: reads[0] ?? null,
        ...decideAnswer,
      };
    }
    if (gate) await gate.promise;
    const proposal = reads.length > 1 ? reads.shift() : reads[0];
    return { project: creativeProject, sessionId: CREATIVE_SESSION_ID, proposal: proposal ?? null };
  };
  return { request, http: { request } };
});

let CreativeCardView: typeof import('./LiveCreativeCard').CreativeCardView;
let CreativeSketchTile: typeof import('./CreativeSketchTile').CreativeSketchTile;
let LiveCreativeCard: typeof import('./LiveCreativeCard').LiveCreativeCard;
let LIVE_CREATIVE_ADJUST_EVENT: string;
let liveProjectKeys: typeof import('@/lib/live/projects').liveProjectKeys;
beforeAll(async () => {
  ({ liveProjectKeys } = await import('@/lib/live/projects'));
  ({ CreativeCardView, LiveCreativeCard } = await import('./LiveCreativeCard'));
  ({ CreativeSketchTile } = await import('./CreativeSketchTile'));
  ({ LIVE_CREATIVE_ADJUST_EVENT } = await import('./events'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  reads = [];
  decideAnswer = {};
  refusal = null;
  gate = null;
});

/** The wired card reads the real clock: give its quotes a far expiry. */
const fresh = (p: CreativeProposal): CreativeProposal =>
  creativeProposalSchema.parse({
    ...p,
    quote: p.quote && { ...p.quote, expires_at: '2999-01-01T00:00:00.000Z' },
  });

const view = (proposal: CreativeProposal, extra: Record<string, unknown> = {}) =>
  render(
    <CreativeCardView
      proposal={proposal}
      locale="es"
      canvasHref="/organic?roomId=r"
      timeZone="UTC"
      now={CREATIVE_NOW}
      onDecide={() => {}}
      onAdjust={() => {}}
      {...extra}
    />,
  );

function Wired({ client }: { client?: QueryClient }) {
  return (
    <QueryClientProvider client={client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LiveCreativeCard brandId={CREATIVE_BRAND_ID} canvasId={CREATIVE_CANVAS_ID} sessionId={CREATIVE_SESSION_ID} />
    </QueryClientProvider>
  );
}

const click = async (testId: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testId));
  });
};

describe('CreativeCardView', () => {
  it('shows the ficha before Crear: what changes, formats, destination and one price', () => {
    view(fx.review);
    expect(screen.getByTestId('creative-card-pill').textContent).toBe('Por aprobar');
    expect(screen.getByTestId('creative-card-title').textContent).toBe(
      '3 variaciones de tu carrusel de la clase gratis',
    );
    const spec = screen.getByTestId('creative-card-spec').textContent ?? '';
    // Cambia, from each variation's caption: its hook, with its formats.
    expect(screen.getByTestId('creative-card-changes').textContent).toBe('el gancho en las 3');
    expect(
      [...screen.getByTestId('creative-card-variations').children].map((line) => line.textContent),
    ).toEqual([
      '1 · “Tu primera clase va por nosotros” · 4:5 y 9:16',
      '2 · “Tu primera clase: $0” · 4:5 y 9:16',
      '3 · “¿Primera vez? La clase va por nosotros” · 4:5 y 9:16',
    ]);
    expect(spec).toContain('4:5 para el feed y 9:16 para historias');
    expect(spec).toContain('desde el sábado, 2 de enero, 16:00 · 6 publicaciones');
    expect(spec).toContain('Instagram');
    expect(spec).toContain('Facebook');
    expect(screen.getByTestId('creative-card-price').textContent).toContain('24 créditos como máximo');
    expect(screen.getByTestId('creative-card-create').textContent).toBe('Crear · 24 créditos');
    expect(screen.getByTestId('creative-card-adjust').textContent).toBe('Ajustar');
    expect(screen.getByTestId('creative-card-open-canvas').getAttribute('href')).toBe('/organic?roomId=r');
    // Nothing the proposal cannot say: no "Igual" row until the engine carries it.
    expect(spec).not.toContain('Igual');
  });

  it('without captions, Cambia says what is new and that it starts from the base', () => {
    view(fx.noDestination);
    expect(screen.getByTestId('creative-card-changes').textContent).toBe(
      '6 imágenes nuevas a partir de tu pieza base',
    );
    expect(screen.queryByTestId('creative-card-variations')).toBeNull();
  });

  it('shows no price and no approve button until a read made after it appeared', () => {
    view(fx.review, { reading: true });
    expect(screen.getByTestId('creative-card-reading').textContent).toBe('Releyendo la propuesta…');
    expect(screen.queryByTestId('creative-card-price')).toBeNull();
    expect(screen.queryByTestId('creative-card-create')).toBeNull();
    cleanup();
    view(fx.ready, { reading: true });
    expect(screen.queryByTestId('creative-card-schedule')).toBeNull();
  });

  it('a placement that left posts out says so and offers placing again', () => {
    view(fx.partial);
    expect(screen.getByTestId('creative-card-failure').textContent).toBe(
      'Algunos borradores no se guardaron. Revisa los que faltan.',
    );
    expect(screen.getByTestId('creative-card-schedule').textContent).toBe('Programar');
  });

  it('asks for a fresh price instead of Crear once the quote expired', () => {
    view(fx.expired, { onReprice: () => {} });
    expect(screen.queryByTestId('creative-card-create')).toBeNull();
    expect(screen.getByTestId('creative-card-reprice').textContent).toBe('Actualizar precio');
    expect(screen.getByTestId('creative-card-price').textContent).toContain('El precio venció');
  });

  it('shows the creating and ready steps with Programar and Publicar ahora', () => {
    view(fx.creating);
    expect(screen.getByTestId('creative-card-creating').textContent).toContain('Creando 6 imágenes');
    cleanup();
    view(fx.ready);
    expect(screen.getByTestId('creative-card-pill').textContent).toBe('Listas');
    expect(screen.getByTestId('creative-card-title').textContent).toBe('6 imágenes listas');
    expect(screen.getByText('+ 2 textos más')).toBeTruthy();
    expect(screen.getByTestId('creative-card-schedule').textContent).toBe('Programar');
    expect(screen.getByTestId('creative-card-publish').textContent).toBe('Publicar ahora');
    expect(screen.queryByTestId('creative-card-create')).toBeNull();
  });

  it('confirms a delivery only with the time a read confirmed it', () => {
    view(fx.scheduled);
    expect(screen.getByTestId('creative-card-pill').textContent).toBe('Programado');
    // Titled by the hook of the post's caption, not the whole caption.
    expect(screen.getByTestId('creative-card-title').textContent).toBe(
      '“¿Primera vez? La clase va por nosotros”',
    );
    expect(screen.queryByTestId('creative-card-confirmed')).toBeNull();
    cleanup();
    view(fx.published, { confirmedAt: '2026-12-28T10:51:00.000Z' });
    expect(screen.getByTestId('creative-card-pill').textContent).toBe('Publicado');
    expect(screen.getByTestId('creative-card-confirmed').textContent).toBe('Confirmado al releer · 10:51');
  });

  it('once a slot is a planner draft, «Ver en el planner» opens the planner on it', () => {
    view(fx.ready);
    expect(screen.queryByTestId('creative-card-open-planner')).toBeNull();
    cleanup();
    view(fx.scheduled);
    const link = screen.getByTestId('creative-card-open-planner');
    expect(link.textContent).toBe('Ver en el planner');
    const draftId = '00000000-0000-4000-8000-0000000d01a0';
    expect(link.getAttribute('href')).toMatch(
      new RegExp(`^/organic\\?tab=planner&draftId=${draftId}&weekStartId=\\d{4}-\\d{2}-\\d{2}$`),
    );
  });

  it('notes free sketches (option B), leaving the stand-in label to the image itself', () => {
    view(fx.review, { previews: { ...creativePreviews, status: 'pending' } });
    expect(screen.queryByTestId('creative-card-sketches')).toBeNull();
    cleanup();
    view(fx.review, { previews: creativePreviews });
    expect(screen.getByTestId('creative-card-sketches').textContent).toBe(
      'Bocetos gratis en el lienzo, con tus textos y tu logo ya puestos. Las 2 fotos en gris son provisionales: las nuevas las hace la IA al crear.2 videos sin boceto: se ven al crearlos',
    );
    expect(screen.getByTestId('creative-card-skipped-videos').textContent).toBe(
      '2 videos sin boceto: se ven al crearlos',
    );
    cleanup();
    // Only videos: the quiet line alone, no sentence about sketches that were not drawn.
    view(fx.review, { previews: { status: 'ready', items: [], skipped: 1, skippedVideos: 1 } });
    expect(screen.getByTestId('creative-card-sketches').textContent).toBe('1 video sin boceto: se ve al crearlo');
    cleanup();
    const [finalPiece, standIn] = creativePreviews.items;
    if (!finalPiece || !standIn) throw new Error('fixture');
    render(<CreativeSketchTile sketch={standIn} locale="es" />);
    // The stand-in pill is on the image (option B draws it): the tile adds no second label.
    expect(screen.getByTestId('creative-sketch-tile').textContent).toBe('Boceto');
    expect(screen.getByTestId('creative-sketch-tile').dataset.provisional).toBe('true');
    cleanup();
    render(<CreativeSketchTile sketch={finalPiece} locale="es" />);
    expect(screen.getByTestId('creative-sketch-tile').textContent).toBe('Boceto');
  });

  it('speaks English for an English brand', () => {
    view(fx.review, { locale: 'en' });
    expect(screen.getByTestId('creative-card-create').textContent).toBe('Create · 24 credits');
    expect(screen.getByTestId('creative-card-pill').textContent).toBe('To approve');
  });
});

describe('LiveCreativeCard', () => {
  it('Crear sends run on the revision shown, then reads the project again', async () => {
    reads = [fresh(fx.review), fx.creating];
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-card-create'));
    await click('creative-card-create');
    await waitFor(() => expect(screen.getByTestId('creative-card').dataset.phase).toBe('creating'));
    const decide = sent.find((s) => s.path.endsWith('/decide'));
    expect(decide?.path).toBe(`/api/live/projects/${CREATIVE_CANVAS_ID}/decide`);
    expect(decide?.body).toEqual({
      brandId: CREATIVE_BRAND_ID,
      sessionId: CREATIVE_SESSION_ID,
      decision: { id: fx.review.id, revision: 3, action: 'run' },
    });
    expect(sent.filter((s) => s.path.endsWith('/proposal')).length).toBeGreaterThanOrEqual(2);
  });

  it('a chat frame only points: the card reads again before it shows a price or Crear', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // What the chat had on hand: revision 3 at 24 credits. The engine is at revision 5, 30 credits.
    client.setQueryData(liveProjectKeys.proposal(CREATIVE_BRAND_ID, CREATIVE_CANVAS_ID, CREATIVE_SESSION_ID), {
      project: creativeProject,
      sessionId: CREATIVE_SESSION_ID,
      proposal: fresh(fx.review),
    });
    let open = () => {};
    gate = { promise: new Promise<void>((resolve) => (open = resolve)), open: () => open() };
    reads = [fresh(fx.priceMoved)];
    render(<Wired client={client} />);
    expect(screen.getByTestId('creative-card-reading')).toBeTruthy();
    expect(screen.queryByTestId('creative-card-create')).toBeNull();
    await act(async () => gate?.open());
    await waitFor(() => screen.getByTestId('creative-card-create'));
    expect(screen.getByTestId('creative-card-create').textContent).toBe('Crear · 30 créditos');
    expect(screen.getByTestId('creative-card').dataset.revision).toBe('5');
  });

  it('a moved price comes back refused with the new price shown', async () => {
    reads = [fresh(fx.review), fresh(fx.priceMoved)];
    decideAnswer = { outcome: 'refused', reason: 'price_changed', proposal: fresh(fx.priceMoved) };
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-card-create'));
    await click('creative-card-create');
    await waitFor(() => screen.getByTestId('creative-card-refusal'));
    expect(screen.getByTestId('creative-card-refusal').textContent).toContain('ahora son 30 créditos');
    expect(screen.getByTestId('creative-card-create').textContent).toBe('Crear · 30 créditos');
    expect(screen.getByTestId('creative-card').dataset.revision).toBe('5');
  });

  it('Programar sends schedule; the card says confirmed only after the read shows it', async () => {
    reads = [fx.ready, fx.scheduled];
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-card-schedule'));
    await click('creative-card-schedule');
    await waitFor(() => screen.getByTestId('creative-card-confirmed'));
    const decide = sent.find((s) => s.path.endsWith('/decide'));
    expect((decide?.body as { decision: { action: string } }).decision.action).toBe('schedule');
  });

  it('no credits reads as the workspace reason, not a stale card', async () => {
    reads = [fresh(fx.review)];
    refusal = {
      status: 402,
      body: {
        error: 'credits_exhausted',
        product: 'studio',
        planCode: null,
        brandId: CREATIVE_BRAND_ID,
        productName: 'Studio',
        message: 'Sin créditos.',
        action: { kind: 'buy_credits', planCode: null },
      },
    };
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-card-create'));
    await click('creative-card-create');
    await waitFor(() => screen.getByTestId('creative-card-refusal'));
    expect(screen.getByTestId('creative-card-refusal').dataset.reason).toBe('insufficient_credits');
  });

  it('Ajustar hands the proposal to the chat by window event', async () => {
    reads = [fx.review];
    const heard: unknown[] = [];
    const listener = (event: Event) => heard.push((event as CustomEvent).detail);
    window.addEventListener(LIVE_CREATIVE_ADJUST_EVENT, listener);
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-card-adjust'));
    await click('creative-card-adjust');
    window.removeEventListener(LIVE_CREATIVE_ADJUST_EVENT, listener);
    expect(heard).toEqual([
      { canvasId: CREATIVE_CANVAS_ID, proposalId: fx.review.id, revision: 3, title: fx.review.input.title },
    ]);
  });
});

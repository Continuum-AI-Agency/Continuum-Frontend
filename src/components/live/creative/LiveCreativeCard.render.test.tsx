// The creative card (option A): what it draws in each phase from the engine's proposal, and that
// each button reaches the project's decide route on the exact revision shown, re-reads after it,
// and says why when the Backend refuses (with the new price). Stand-in: the HTTP client.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type CreativeProposal,
  type CreativeSketches,
  creativeProposalSchema,
  creativeCanvasPath,
  type LiveProjectCampaign,
  type LiveProjectDecideResponse,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api/errors';
import {
  adsIn,
  CREATIVE_BASE_ASSET_ID,
  CREATIVE_BASE_VERSION_ID,
  CREATIVE_BRAND_ID,
  CREATIVE_CANVAS_ID,
  CREATIVE_NOW,
  CREATIVE_ROOM_ID,
  CREATIVE_SESSION_ID,
  campaignPlan,
  creativeFixtures as fx,
  creativePreviews,
  creativeProject,
} from './__fixtures__/proposals';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const realFetch = globalThis.fetch;

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
let reads: CreativeProposal[] = [];
let decideAnswer: Partial<LiveProjectDecideResponse> = {};
/** The plan as the platform has it now; "Activar" answers `turnOnAnswer`, or fails without one. */
let campaign: LiveProjectCampaign | null = null;
let turnOnAnswer: LiveProjectCampaign | null = null;
let mine = true;
/** The free sketches each read answers, the last one repeated. */
let sketches: (CreativeSketches | null)[] = [null];
let turnOnRefusal: { status: number; body: unknown } | null = null;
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
        campaign,
        ...decideAnswer,
      };
    }
    if (path.endsWith('/turn-on')) {
      if (turnOnRefusal)
        throw new ApiError('refused', turnOnRefusal.status, undefined, turnOnRefusal.body as never);
      if (!turnOnAnswer) throw new ApiError('lost', 500, undefined, {} as never);
      campaign = turnOnAnswer;
      return campaign;
    }
    if (gate) await gate.promise;
    const proposal = reads.length > 1 ? reads.shift() : reads[0];
    return {
      project: creativeProject,
      sessionId: CREATIVE_SESSION_ID,
      proposal: proposal ?? null,
      previews: sketches.length > 1 ? sketches.shift() : sketches[0],
      mine,
      openUrl: creativeCanvasPath(CREATIVE_ROOM_ID, mine ? CREATIVE_SESSION_ID : null),
      campaign,
    };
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
  campaign = null;
  turnOnAnswer = null;
  mine = true;
  sketches = [null];
  turnOnRefusal = null;
  globalThis.fetch = realFetch;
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

  it('once a slot is a planner draft, «Ver en el Planner» opens the planner on it', () => {
    view(fx.ready);
    expect(screen.queryByTestId('creative-card-open-planner')).toBeNull();
    cleanup();
    view(fx.scheduled);
    const link = screen.getByTestId('creative-card-open-planner');
    expect(link.textContent).toBe('Ver en el Planner');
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

  it('a proposal that says what was asked for is read as said, not derived', () => {
    view(fx.variation, { baseUrl: 'https://signed.example/base.webp' });
    expect(screen.getByTestId('creative-card-title').textContent).toBe('3 variaciones para probar otro gancho');
    expect(screen.getByTestId('creative-card-kind').textContent).toBe('Variación de Carrusel de la clase gratis');
    const base = screen.getByTestId('creative-card-base');
    expect(base.textContent).toContain('Tu primera clase es gratis. Reserva hoy.');
    expect(screen.getByTestId('creative-card-base-date').textContent).toBe('12 de diciembre de 2026');
    expect(screen.getByTestId('creative-base-thumb').getAttribute('src')).toBe('https://signed.example/base.webp');
    expect([...screen.getByTestId('creative-card-variations').children].map((group) => group.textContent)).toEqual([
      '1 · 4:5 y 9:16Gancho: Tu primera clase va por nosotros',
      '2 · 4:5 y 9:16Gancho: Tu primera clase: $0',
      '3 · 4:5 y 9:16Gancho: ¿Primera vez? Va por nosotrosFoto: Una persona entrando por primera vez',
    ]);
    expect(screen.getByTestId('creative-card-keeps').textContent).toBe('el texto');
  });

  it('a new piece says so and claims no base; an older proposal says neither', () => {
    view(fx.freshPiece);
    expect(screen.getByTestId('creative-card-kind').textContent).toBe('Piezas nuevas');
    expect(screen.queryByTestId('creative-card-base')).toBeNull();
    expect(screen.getByTestId('creative-card-spec').textContent).toContain('Crea6 imágenes nuevas');
    cleanup();
    view(fx.review);
    expect(screen.queryByTestId('creative-card-kind')).toBeNull();
    expect(screen.getByTestId('creative-card-base').textContent).toContain('Parte de una pieza de tu Canvas');
    expect(screen.queryByTestId('creative-card-keeps')).toBeNull();
  });

  it('says credits as spent only when the proposal carries them; else they stay a maximum', () => {
    view(fx.campaignReview);
    expect(screen.getByTestId('creative-card-price').textContent).toContain('24 créditos como máximo');
    cleanup();
    view(fx.campaignReady);
    expect(screen.getByTestId('creative-card-cost').textContent).toBe('21 créditos gastados');
    cleanup();
    view(fx.ready);
    expect(screen.getByTestId('creative-card-cost').textContent).toBe('Crear aprobado · 24 créditos como máximo');
    expect(screen.getByTestId('creative-card').textContent).not.toContain('gastados');
  });

  it('does not say nothing was spent on a proposal discarded after it ran', () => {
    view(creativeProposalSchema.parse({ ...fx.ready, status: 'rejected' }));
    expect(screen.getByTestId('creative-card').textContent).not.toContain('No se gastó nada');
    cleanup();
    view(creativeProposalSchema.parse({ ...fx.review, status: 'rejected' }));
    expect(screen.getByTestId('creative-card').textContent).toContain('No se gastó nada');
  });

  it('a teammate’s proposal is named as such and can still be decided', () => {
    view(fx.review);
    expect(screen.queryByTestId('creative-card-teammate')).toBeNull();
    cleanup();
    view(fx.review, { mine: false });
    expect(screen.getByTestId('creative-card-teammate').textContent).toContain('alguien de tu equipo');
    expect((screen.getByTestId('creative-card-create') as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows the campaign before a run, and one button that says the ads are created paused', () => {
    view(fx.campaignReview);
    const spec = screen.getByTestId('creative-card-spec').textContent ?? '';
    for (const part of ['Reservas enero', 'Mujeres 25-40', '3 anuncios nuevos, en pausa']) expect(spec).toContain(part);
    expect(screen.getByTestId('creative-card-replaces').textContent).toContain(
      '“Clase gratis 1” reemplaza al anuncio 120001',
    );
    expect(screen.queryByTestId('creative-card-add-to-campaign')).toBeNull();
    cleanup();
    view(fx.campaignReady);
    expect(screen.getByTestId('creative-card-add-to-campaign').textContent).toBe('Subir a la campaña');
    expect(screen.getByTestId('creative-card-campaign-note').textContent).toContain('se crean en pausa');
    expect(screen.queryByTestId('creative-card-schedule')).toBeNull();
    cleanup();
    view(fx.campaignNotFiled, { locale: 'en' });
    expect(screen.getByTestId('creative-card-failure').textContent).toContain('Nothing was created in the campaign');
    expect(screen.getByTestId('creative-card-add-to-campaign').textContent).toBe('Add to campaign');
  });

  it('lists each ad with its state and a review link in a new tab', () => {
    view(fx.campaignSent, { campaign: campaignPlan({ ads: adsIn('paused', 'on', 'unverified') }) });
    const rows = screen.getAllByTestId('creative-card-ad');
    expect(rows.map((row) => row.querySelector('span')?.textContent)).toEqual(['En pausa', 'Activo', 'Sin verificar']);
    const link = rows[0]?.querySelector('a');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toContain('noopener');
    expect(screen.getByTestId('creative-card-pill').textContent).toBe('Sin verificar');
    expect(screen.getByTestId('creative-card-campaign-status').textContent).toContain('no pudimos verificar');
  });

  it('never calls an ad created or on while its plan is open, waiting or unread', () => {
    const states = [
      { patch: { status: 'scheduled', waitingFor: 'admin' as const, ads: [] }, pill: 'Espera a un admin', says: 'un admin' },
      { patch: { status: 'pending_approval', ads: [] }, pill: 'Por aprobar', says: 'con una nota en Ejecutar' },
      { patch: { status: 'running', ads: adsIn('on') }, pill: 'En curso', says: 'en curso' },
      { patch: { status: 'unknown', ads: adsIn('on') }, pill: 'Sin verificar', says: 'No pudimos leer el plan' },
    ];
    for (const { patch, pill, says } of states) {
      view(fx.campaignSent, { campaign: campaignPlan(patch), onTurnOn: () => {} });
      expect(screen.getByTestId('creative-card-pill').textContent).toBe(pill);
      expect(screen.getByTestId('creative-card-campaign-status').textContent).toContain(says);
      expect(screen.queryAllByTestId('creative-card-ad').every((row) => row.dataset.state === 'unverified')).toBe(true);
      expect(screen.queryByTestId('creative-card-turn-on')).toBeNull();
      expect(screen.getByTestId('creative-card-open-plan').textContent).toBe('Ver en Ejecutar');
      cleanup();
    }
  });

  it('a plan that failed shows the ads it made and points to Ejecutar for the retry', () => {
    view(fx.campaignSent, { campaign: campaignPlan({ status: 'failed', ads: adsIn('paused') }), onTurnOn: () => {} });
    expect(screen.getByTestId('creative-card-pill').textContent).toBe('No se completó');
    expect(screen.getByTestId('creative-card-ad').dataset.state).toBe('paused');
    expect(screen.getByTestId('creative-card-campaign-status').textContent).toContain('Reinténtalo en Ejecutar');
    expect(screen.queryByTestId('creative-card-turn-on')).toBeNull();
  });

  it('turning on that waits for an admin or runs says so in place of the button', () => {
    const turnOn = { executionId: 'plan-2', status: 'scheduled', waitingFor: 'admin' as const };
    view(fx.campaignSent, { campaign: campaignPlan({ turnOn }), onTurnOn: () => {} });
    expect(screen.getByTestId('creative-card-turn-on-status').textContent).toContain('un admin');
    expect(screen.queryByTestId('creative-card-turn-on')).toBeNull();
    cleanup();
    view(fx.campaignSent, {
      campaign: campaignPlan({ turnOn: { ...turnOn, status: 'running', waitingFor: null } }),
      onTurnOn: () => {},
    });
    expect(screen.getByTestId('creative-card-pill').textContent).toBe('Activando');
    expect(screen.queryByTestId('creative-card-turn-on')).toBeNull();
    cleanup();
    view(fx.campaignSent, {
      campaign: campaignPlan({ turnOn: { ...turnOn, status: 'undone', waitingFor: null } }),
      onTurnOn: () => {},
    });
    expect(screen.getByTestId('creative-card-turn-on').textContent).toBe('Activar');
  });

  it('Activar asks first, says the budget is spent from then on, and can be left', () => {
    let asked = 0;
    view(fx.campaignSent, { campaign: campaignPlan(), onTurnOn: () => (asked += 1) });
    fireEvent.click(screen.getByTestId('creative-card-turn-on'));
    expect(asked).toBe(0);
    const question = screen.getByRole('alertdialog');
    expect(question.textContent).toContain('¿Activar los 3 anuncios?');
    expect(question.textContent).toContain('se gasta el presupuesto de la campaña “Reservas enero”');
    expect(question.textContent).toContain('se pausa cuando el nuevo esté activo');
    expect(document.activeElement).toBe(screen.getByTestId('creative-card-turn-on-no'));
    fireEvent.keyDown(question, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('creative-card-turn-on'));
    fireEvent.click(screen.getByTestId('creative-card-turn-on'));
    fireEvent.click(screen.getByTestId('creative-card-turn-on-yes'));
    expect(asked).toBe(1);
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
      mine: true,
      openUrl: creativeCanvasPath(CREATIVE_ROOM_ID, CREATIVE_SESSION_ID),
      campaign: null,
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

  it('opens Canvas with the link the read gives, which for a teammate’s leaves their chat out', async () => {
    mine = false;
    reads = [fresh(fx.review)];
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-card-teammate'));
    expect(screen.getByTestId('creative-card-open-canvas').getAttribute('href')).toBe(
      creativeCanvasPath(CREATIVE_ROOM_ID),
    );
  });

  it('signs the base’s thumbnail by the exact version reviewed', async () => {
    const asked: unknown[] = [];
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      asked.push(JSON.parse(String(init?.body)));
      return Response.json({ signedUrl: 'https://signed.example/v.webp' });
    }) as typeof fetch;
    reads = [fresh(fx.variation)];
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-base-thumb'));
    expect(asked).toEqual([
      { brandId: CREATIVE_BRAND_ID, assetId: CREATIVE_BASE_ASSET_ID, versionId: CREATIVE_BASE_VERSION_ID },
    ]);
  });

  it('Subir a la campaña sends campaign, then shows the paused ads the read gives', async () => {
    reads = [fx.campaignReady, fx.campaignSent];
    campaign = campaignPlan();
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-card-add-to-campaign'));
    await click('creative-card-add-to-campaign');
    await waitFor(() => expect(screen.getAllByTestId('creative-card-ad')).toHaveLength(3));
    const decide = sent.find((s) => s.path.endsWith('/decide'));
    expect((decide?.body as { decision: unknown }).decision).toEqual({
      id: fx.campaignReady.id,
      revision: 6,
      action: 'campaign',
    });
    expect(screen.getByTestId('creative-card-pill').textContent).toBe('En pausa');
    expect(sent.some((s) => s.path.endsWith('/turn-on'))).toBe(false);
  });

  it('Activar goes to its own route after the question, and says on only from the read', async () => {
    reads = [fx.campaignSent];
    campaign = campaignPlan();
    turnOnAnswer = campaignPlan({
      ads: adsIn('on', 'on', 'on'),
      turnOn: { executionId: 'plan-2', status: 'done', waitingFor: null },
    });
    render(<Wired />);
    await waitFor(() => expect((screen.getByTestId('creative-card-turn-on') as HTMLButtonElement).disabled).toBe(false));
    await click('creative-card-turn-on');
    expect(sent.some((s) => s.path.endsWith('/turn-on'))).toBe(false);
    await click('creative-card-turn-on-yes');
    await waitFor(() => expect(screen.getByTestId('creative-card-pill').textContent).toBe('Activo'));
    const call = sent.findIndex((s) => s.path.endsWith('/turn-on'));
    expect(sent[call]).toEqual({
      path: `/api/live/projects/${CREATIVE_CANVAS_ID}/turn-on`,
      method: 'POST',
      body: { brandId: CREATIVE_BRAND_ID, sessionId: CREATIVE_SESSION_ID, proposalId: fx.campaignSent.id },
    });
    expect(sent.slice(call + 1).some((s) => s.path.endsWith('/proposal'))).toBe(true);
  });

  it('a lost answer to Activar is said as not confirmed, and the project is read again', async () => {
    reads = [fx.campaignSent];
    campaign = campaignPlan();
    render(<Wired />);
    await waitFor(() => expect((screen.getByTestId('creative-card-turn-on') as HTMLButtonElement).disabled).toBe(false));
    await click('creative-card-turn-on');
    await click('creative-card-turn-on-yes');
    await waitFor(() => screen.getByTestId('creative-card-turn-on-failed'));
    expect(screen.getAllByTestId('creative-card-ad').every((row) => row.dataset.state === 'paused')).toBe(true);
    const call = sent.findIndex((s) => s.path.endsWith('/turn-on'));
    await waitFor(() => expect(sent.slice(call + 1).some((s) => s.path.endsWith('/proposal'))).toBe(true));
  });

  it('"Activar" refused by Ejecutar says why, in the reader’s words', async () => {
    reads = [fx.campaignSent];
    campaign = campaignPlan();
    turnOnRefusal = { status: 409, body: { error: 'too_many_rounds', message: 'raw English' } };
    render(<Wired />);
    await waitFor(() => expect((screen.getByTestId('creative-card-turn-on') as HTMLButtonElement).disabled).toBe(false));
    await click('creative-card-turn-on');
    await click('creative-card-turn-on-yes');
    await waitFor(() => screen.getByTestId('creative-card-turn-on-failed'));
    expect(screen.getByTestId('creative-card-turn-on-failed').textContent).toBe(
      'Estos anuncios ya se activaron y deshicieron demasiadas veces. Actívalos en Meta.',
    );
  });

  it('reads again while the free sketches are drawn, and stops once they are ready', async () => {
    reads = [fresh(fx.review)];
    sketches = [{ status: 'pending', items: [] }, creativePreviews];
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-card-create'));
    expect(screen.queryByTestId('creative-card-sketches')).toBeNull();
    await waitFor(() => screen.getByTestId('creative-card-sketches'), { timeout: 5_000 });
    const calls = sent.length;
    expect(calls).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 1_800));
    expect(sent).toHaveLength(calls);
  }, 15_000);

  it('says nothing while the first read is out, and shows the stand-in when there is no proposal', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LiveCreativeCard
          brandId={CREATIVE_BRAND_ID}
          canvasId={CREATIVE_CANVAS_ID}
          sessionId={CREATIVE_SESSION_ID}
          fallback={<p>stand-in</p>}
        />
      </QueryClientProvider>,
    );
    expect(screen.queryByText('stand-in')).toBeNull();
    await waitFor(() => screen.getByText('stand-in'));
  });

  it('the plan opens in Ejecutar, where it is undone', async () => {
    reads = [fx.campaignSent];
    campaign = campaignPlan();
    const heard: unknown[] = [];
    const listener = (event: Event) => heard.push((event as CustomEvent).detail);
    window.addEventListener('live:open-execute', listener);
    render(<Wired />);
    await waitFor(() => screen.getByTestId('creative-card-open-plan'));
    expect(screen.getByTestId('creative-card-open-plan').textContent).toBe('Ver o deshacer en Ejecutar');
    await click('creative-card-open-plan');
    window.removeEventListener('live:open-execute', listener);
    expect(heard).toEqual([{ executionId: 'plan-1' }]);
  });
});

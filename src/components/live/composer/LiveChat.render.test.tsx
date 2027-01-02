// <LiveChat/> — Jaina's one chat box (Live's drawer and the /jaina page) — on synthetic facade
// turns: the parts `POST /api/jaina/chat/stream` writes (contracts `jaina-turn.ts`), stubbed at
// the one stream client (`useJainaTurnChat`). Every question goes to that one client in ONE thread,
// with no router call before it and no agent to pick; the answer is drawn from the facade's parts:
// the working line names what is being read, a plan the brand lacks is a button, a runtime that
// failed is a line in the reader's words, and organic cards are drawn only on the Jaina page.
// The data is invented (no brand, account or figure of a real client).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type CreativeProposal,
  creativeProposalSchema,
  describeLiveSelection,
  type LiveCanvas,
  type LiveModule,
  type LiveNowResponse,
  type LiveProject,
  type LiveSelection,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useCallback, useState } from 'react';
import { ApiError } from '@/lib/api/errors';
import { moduleOf, RECORDED, type RecordedEntry } from '../archetypes/__fixtures__';
import {
  CREATIVE_CANVAS_ID,
  creativeFixtures,
  creativeProject,
} from '../creative/__fixtures__/proposals';
import { openCreativeAdjust } from '../creative/events';
import type * as ComposerModule from './index';

// The composer's push-to-talk button reads through React Query, as the app's shell provides.
const queryClient = new QueryClient();

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const BRAND = '00000000-0000-4000-8000-00000000b001';
const ACCOUNT = 'act_100000000000001';

const PAID_Q = '¿Cómo van mis campañas esta semana?';
const ORGANIC_Q = '¿Qué publico esta semana en Instagram?';
const GATED_Q = '¿Qué reel me conviene grabar?';
const FAILED_Q = '¿Cómo van mis anuncios y mis publicaciones?';
const DISPATCH_FAIL_Q = 'Esta pregunta no llega';
const BUILD_Q = 'Hagamos una campaña de mensajes para todas las sucursales';
const ASKED_BACK = '¿Qué presupuesto diario le damos a la campaña?';
const LET_JAINA = 'Decide tú lo que falte';
const LONG_Q = '¿Por qué subió el costo por resultado?';
/** A long answer: a summary paragraph, three titled parts, and an option line. */
const LONG_ANSWER = [
  'Subió 18% porque un anuncio se cansó. En los últimos 7 días el costo por resultado llegó a $168.',
  '',
  '## Qué pasó',
  'La frecuencia del anuncio llegó a 4.6 y cada clic cuesta 22% más desde el martes.',
  '',
  '## Por qué',
  'Los otros dos anuncios siguen en su costo de siempre.',
  '',
  '## Qué haría',
  'Pausar el anuncio y pasar su presupuesto al carrusel.',
  '',
  '[option: Pausar el anuncio]',
].join('\n');

// ---- HTTP: nothing is read before a turn; a reopened thread is read here -----------------------
const httpCalls: string[] = [];
const storedThread = {
  threadId: 'thread-held-1',
  title: 'Gasto de ayer',
  legs: ['paid'],
  messages: [
    {
      id: 'paid:1',
      threadId: 'thread-held-1',
      leg: 'paid',
      role: 'user',
      content: '¿Cuánto gastamos ayer?',
      createdAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'paid:2',
      threadId: 'thread-held-1',
      leg: 'paid',
      role: 'assistant',
      content: 'Ayer gastaste lo previsto en todas las campañas.',
      createdAt: '2026-12-01T10:00:05Z',
    },
  ],
};
// A thread a teammate started in the studio, where the reader then asked about ads.
const sharedThread = {
  threadId: 'thread-shared-1',
  title: 'Reels de la semana',
  legs: ['organic', 'paid'],
  messages: [
    {
      id: 'organic:1',
      leg: 'organic',
      role: 'user',
      content: '¿Qué reels grabamos?',
      author: { name: 'Ana' },
    },
    { id: 'organic:2', leg: 'organic', role: 'assistant', content: 'Dos reels con el coach.' },
    { id: 'paid:3', leg: 'paid', role: 'user', content: '¿Y cuánto gastamos?' },
    { id: 'paid:4', leg: 'paid', role: 'assistant', content: 'Llevas lo previsto este mes.' },
  ].map((message, i) => ({
    ...message,
    threadId: 'thread-shared-1',
    createdAt: `2026-12-28T15:0${i}:00Z`,
  })),
};
// A conversation whose answer filed a proposal: the frame is stored with the answer.
const creativeThread = {
  threadId: 'thread-creative-1',
  title: 'Posts del jueves',
  legs: ['organic'],
  messages: [
    { id: 'organic:1', leg: 'organic', role: 'user', content: 'Hazme tres posts' },
    {
      id: 'organic:2',
      leg: 'organic',
      role: 'assistant',
      content: 'Te dejé la propuesta.',
      uiCards: [
        {
          type: 'ui.creative_proposal',
          data: {
            sessionId: 'thread-creative-1',
            roomId: '00000000-0000-4000-8000-00000000c0a1',
            proposalId: '00000000-0000-4000-8000-00000000c0a2',
            revision: 1,
            status: 'proposed',
          },
        },
      ],
    },
  ].map((message, i) => ({
    ...message,
    threadId: 'thread-creative-1',
    createdAt: `2026-12-28T15:0${i}:00Z`,
  })),
};
// The brand's project tabs, and what a project's proposal read answers (null: the read fails).
let projectTabs: LiveProject[] = [];
let projectProposal: CreativeProposal | null = null;
const proposalReads: { path: string; body: unknown }[] = [];
mock.module('@/lib/api/http', () => ({
  request: async ({ path, method, body }: { path: string; method?: string; body?: unknown }) => {
    httpCalls.push(path);
    if (path.startsWith('/api/jaina/chat/threads/thread-creative-1/messages'))
      return creativeThread;
    if (path.startsWith('/api/live/projects?')) return { projects: projectTabs };
    if (path === '/api/live/projects' && method === 'POST') {
      const made = { ...projectOf('Rebajas'), canvasId: '00000000-0000-4000-8000-00000000c0f9' };
      projectTabs = [...projectTabs, made];
      // Read with contracts' schema, as the Backend's answer is: a whole saved canvas.
      const canvas = {
        id: made.canvasId,
        brandId: made.brandId,
        name: made.name,
        kind: 'saved',
        locked: false,
        moduleIds: [],
        turn: 0,
        createdBy: null,
        createdAt: '2026-12-31T12:00:00.000Z',
        updatedAt: '2026-12-31T12:00:00.000Z',
      };
      return { project: made, canvas };
    }
    if (path.endsWith('/proposal')) {
      proposalReads.push({ path, body });
      if (!projectProposal) throw new ApiError('down', 503, undefined, {} as never);
      return {
        project: projectTabs[0],
        sessionId: (body as { sessionId?: string }).sessionId ?? null,
        proposal: projectProposal,
        previews: null,
        mine: true,
        openUrl: '/organic',
        campaign: null,
      };
    }
    if (path.startsWith('/api/jaina/chat/threads/thread-held-1/messages')) return storedThread;
    if (path.startsWith('/api/jaina/chat/threads/thread-shared-1/messages')) return sharedThread;
    throw new Error(`unexpected ${path}`);
  },
}));

// ---- The one stream client, answering with the facade's parts ----------------------------------
type Sent = Record<string, unknown> & {
  query: string;
  displayText?: string;
  silent?: boolean;
  chatId: string;
  onDispatchError?: (message: string) => void;
};
const sent: Sent[] = [];
type UiMessage = {
  id: string;
  role: 'user' | 'assistant';
  parts: Array<Record<string, unknown>>;
  metadata?: Record<string, unknown>;
};
const stream: { hold: boolean; finish: (() => void) | null; fail: (() => void) | null } = {
  hold: false,
  finish: null,
  fail: null,
};

const route = (threadId: string, mode: string, legs: string[], gated: string[] = []) => ({
  type: 'data-jaina-route',
  id: 'route',
  data: {
    threadId,
    mode,
    legs,
    gated,
    reason: { es: 'razón', en: 'reason' },
    confidence: 0.9,
    classifierMs: 1,
  },
});
const leg = (threadId: string, name: string, status: string, extra: object = {}) => ({
  type: 'data-jaina-leg',
  id: `leg:${name}`,
  data: { leg: name, status, sessionId: threadId, position: null, ...extra },
});

const projectOf = (name: string): LiveProject => ({ ...creativeProject, brandId: BRAND, name });
/** The last question the picker's answer, or a plain message, brought: what Jaina files next. */
const FILE_Q = 'Cámbiale el gancho';
const ASK_TAB_Q = 'Hazme un creativo nuevo';

// A Canvas proposal filed in the studio's room: a small card in every chat.
const CREATIVE_Q = 'Hazme tres posts para el jueves con la foto de la tienda';
const ROOM = '00000000-0000-4000-8000-00000000c0a1';
const PROPOSAL = '00000000-0000-4000-8000-00000000c0a2';

function answerFor(input: Sent, threadId: string, n: number): Array<Record<string, unknown>> {
  if (input.silent) {
    return [
      route(threadId, 'organic', ['organic']),
      leg(threadId, 'organic', 'done'),
      { type: 'text', text: `Listo, seguí con lo aprobado #${n}.` },
    ];
  }
  if (input.query === ORGANIC_Q) {
    return [
      route(threadId, 'organic', ['organic']),
      leg(threadId, 'organic', 'running'),
      {
        type: 'dynamic-tool',
        toolName: 'getTopPosts',
        toolCallId: `t${n}`,
        state: 'output-available',
        input: {},
        output: {},
      },
      { type: 'text', text: `Jaina responde sobre orgánico #${n}` },
      {
        type: 'data-jaina-organic',
        id: `organic:run-1:${n}`,
        data: { type: 'ui.plan_card', data: { planId: 'plan-1', items: [] }, seq: n },
      },
      {
        type: 'data-jaina-organic',
        id: `organic:run-1:approval-${n}`,
        data: { type: 'tool.approval_required', data: { approvalId: 'ap-1' }, seq: n + 1 },
      },
      leg(threadId, 'organic', 'done'),
    ];
  }
  if (input.query === CREATIVE_Q) {
    const proposal = (revision: number, title: string) => ({
      sessionId: threadId,
      roomId: ROOM,
      proposalId: PROPOSAL,
      revision,
      status: 'proposed',
      title,
      slots: 3,
      worstCaseMinor: 24,
      currency: 'USD',
    });
    return [
      route(threadId, 'organic', ['organic']),
      { type: 'text', text: 'Te dejé la propuesta en tu Canvas.' },
      {
        type: 'data-jaina-organic',
        id: `organic:run-1:p1-${n}`,
        data: { type: 'ui.creative_proposal', data: proposal(1, 'Borrador'), seq: 1 },
      },
      {
        type: 'data-jaina-organic',
        id: `organic:run-1:p2-${n}`,
        data: { type: 'ui.creative_proposal', data: proposal(2, 'Tres posts del jueves'), seq: 2 },
      },
      leg(threadId, 'organic', 'done'),
    ];
  }
  if (input.query === ASK_TAB_Q) {
    return [
      route(threadId, 'organic', ['organic']),
      { type: 'text', text: '¿En qué proyecto lo hago?' },
      {
        type: 'data-jaina-organic',
        id: `organic:run-1:need-${n}`,
        data: { type: 'ui.creative_project_needed', data: { sessionId: threadId }, seq: 1 },
      },
      leg(threadId, 'organic', 'done'),
    ];
  }
  if (input.query === FILE_Q) {
    return [
      route(threadId, 'organic', ['organic']),
      { type: 'text', text: 'Listo, cambié el gancho.' },
      {
        type: 'data-jaina-organic',
        id: `organic:run-2:p-${n}`,
        data: {
          type: 'ui.creative_proposal',
          data: {
            sessionId: threadId,
            roomId: ROOM,
            proposalId: PROPOSAL,
            revision: 3,
            status: 'proposed',
            title: 'Con otro gancho',
          },
          seq: 1,
        },
      },
      leg(threadId, 'organic', 'done'),
    ];
  }
  if (input.query === GATED_Q) {
    return [
      route(threadId, 'gated', [], ['organic']),
      { type: 'text', text: 'Para tu contenido orgánico necesitas Organic Plus.' },
      {
        type: 'data-jaina-plan-required',
        id: 'plan:organic_agent',
        data: {
          leg: 'organic',
          product: 'organic_agent',
          planCode: 'organic_studio',
          planName: 'Organic Plus',
          locale: 'es',
          text: 'Para tu contenido orgánico necesitas Organic Plus.',
          action: { kind: 'subscribe', href: '/settings/billing?need=organic_agent' },
        },
      },
    ];
  }
  if (input.query === BUILD_Q) {
    return [
      route(threadId, 'paid', ['paid']),
      leg(threadId, 'paid', 'done'),
      { type: 'tool-paid_scaffold_propose', toolCallId: `t${n}`, state: 'output-available' },
      { type: 'text', text: 'Antes de proponerla necesito un dato.' },
      {
        type: 'data-jaina-clarification',
        id: `run-${n}:clarification`,
        data: {
          clarification: {
            id: `clar_scaffold_${n}`,
            question: ASKED_BACK,
            requested_at: '2026-12-01T00:00:00.000Z',
            source_scope: 'core',
            source_agent: 'Jaina_scaffold_planner',
            choices: [LET_JAINA],
          },
        },
      },
    ];
  }
  if (input.query === LONG_Q) {
    return [
      route(threadId, 'paid', ['paid']),
      leg(threadId, 'paid', 'done'),
      { type: 'text', text: LONG_ANSWER },
    ];
  }
  if (input.query === FAILED_Q) {
    return [
      route(threadId, 'mixed', ['paid', 'organic']),
      leg(threadId, 'paid', 'done', { position: 'lead' }),
      { type: 'text', text: `Tu pauta va bien #${n}` },
      leg(threadId, 'organic', 'failed', {
        position: 'append',
        error: 'organic upstream returned 503 after 3 retries',
      }),
    ];
  }
  return [
    route(threadId, 'paid', ['paid']),
    leg(threadId, 'paid', 'done'),
    { type: 'tool-get_campaigns', toolCallId: `t${n}`, state: 'output-available' },
    { type: 'text', text: `Jaina responde #${n}` },
  ];
}

mock.module('@/hooks/useJainaTurnChat', () => ({
  useJainaTurnChat: ({ sessionId }: { sessionId: string }) => {
    const [messages, setMessages] = useState<UiMessage[]>([]);
    const [status, setStatus] = useState<'ready' | 'streaming' | 'error'>('ready');
    const [error, setError] = useState<Error | undefined>(undefined);
    const sendTurn = useCallback(
      (input: Sent) => {
        sent.push({ ...input, chatId: sessionId });
        setError(undefined);
        const n = sent.length;
        if (input.query === DISPATCH_FAIL_Q) {
          input.onDispatchError?.('TypeError: Failed to fetch (net::ERR_CONNECTION_RESET)');
          return Promise.resolve();
        }
        const parts = answerFor(input, sessionId, n);
        const user: UiMessage = {
          id: `u${n}`,
          role: 'user',
          parts: [{ type: 'text', text: input.displayText ?? input.query }],
          ...(input.silent ? { metadata: { silent: true } } : {}),
        };
        if (stream.hold) {
          // The facade's first part only: the route, written before any runtime answers.
          setMessages((current) => [
            ...current,
            user,
            { id: `a${n}`, role: 'assistant', parts: parts.slice(0, 1) },
          ]);
          setStatus('streaming');
          stream.finish = () => {
            setMessages((current) =>
              current.map((message) => (message.id === `a${n}` ? { ...message, parts } : message)),
            );
            setStatus('ready');
          };
          // The stream dropped before the answer: the SDK's `error` status.
          stream.fail = () => {
            setError(new Error('stream dropped'));
            setStatus('error');
          };
          return Promise.resolve();
        }
        setMessages((current) => [...current, user, { id: `a${n}`, role: 'assistant', parts }]);
        return Promise.resolve();
      },
      [sessionId],
    );
    return {
      messages,
      status,
      error,
      sendTurn,
      setMessages,
      resumeSettledSessionId: null,
      resumeStream: async () => {},
      stop: async () => {},
    };
  },
}));

mock.module('@/components/ui/SafeMarkdownLazy', () => ({
  SafeMarkdown: ({ content }: { content: string }) => <div data-testid="markdown">{content}</div>,
}));
mock.module('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

let Composer: typeof ComposerModule;
beforeAll(async () => {
  Composer = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  httpCalls.length = 0;
  sent.length = 0;
  stream.hold = false;
  stream.finish = null;
  stream.fail = null;
  projectTabs = [];
  projectProposal = null;
  proposalReads.length = 0;
  queryClient.clear();
});

function chatTree(props: Partial<ComposerModule.LiveChatProps> = {}, locale = 'es') {
  return (
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
        <Composer.LiveChat
          brandId={BRAND}
          brandName="Brand A"
          userId="user-1"
          adAccountId={ACCOUNT}
          {...props}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const renderChat = (props: Partial<ComposerModule.LiveChatProps> = {}, locale = 'es') =>
  render(chatTree(props, locale));

async function askText(text: string) {
  const input = screen.getByTestId('live-chat-input');
  fireEvent.change(input, { target: { value: text } });
  await act(async () => {
    fireEvent.submit(screen.getByTestId('live-chat-form'));
  });
}

const nowOf = (module: LiveModule): LiveCanvas =>
  ({
    id: module.canvasId ?? '00000000-0000-4000-8000-0000000000c0',
    brandId: BRAND,
    name: 'Now',
    kind: 'now',
    locked: false,
    moduleIds: [],
    turn: 1,
    createdBy: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  }) as LiveCanvas;

const POINTED: LiveSelection = {
  brandId: BRAND,
  moduleId: '00000000-0000-4000-8000-0000000000d1',
  type: 'paid-cheapest-placements',
  title: 'Ubicaciones más baratas',
  params: {},
  elements: [{ kind: 'row', label: 'Placement A' }],
  surface: 'web',
} as LiveSelection;
const POINTED_Q = '¿Por qué esta ubicación es más barata?';

const turns = () => screen.getAllByTestId('live-chat-turn');
const sessionOf = () => screen.getByTestId('live-chat').getAttribute('data-session-id');

describe('LiveChat: one Jaina', () => {
  it('sends a paid and an organic question to the one stream in ONE thread, with no router and no picker', async () => {
    renderChat();
    const session = sessionOf();
    expect(session).toBeTruthy();

    await askText(PAID_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      query: PAID_Q,
      brandId: BRAND,
      sessionId: session,
      adAccountId: ACCOUNT,
      locale: 'es',
      live: { canvasId: null, locale: 'es' },
    });
    expect(sent[0]?.chatId).toBe(session ?? '');
    expect(sent[0]?.lastLeg).toBeUndefined();

    await askText(ORGANIC_Q);
    await waitFor(() => expect(sent).toHaveLength(2));
    // The follow-up tells the facade which runtime answered last; it still decides on its own.
    expect(sent[1]?.lastLeg).toBe('paid');
    expect(sent[1]?.sessionId).toBe(session);

    // Nothing is asked of a router before a turn, and nobody is asked to choose.
    expect(httpCalls).toEqual([]);
    expect(screen.queryByTestId('live-chat-agent-chip')).toBeNull();
    expect(screen.queryByTestId('live-chat-ask')).toBeNull();
    expect(screen.queryByTestId('live-chat-pick')).toBeNull();

    const [paid, organic] = turns();
    const paidAnswer = within(paid as HTMLElement).getByTestId('live-chat-answer');
    expect(paidAnswer.getAttribute('data-topic')).toBe('paid');
    expect(paidAnswer.textContent).toContain('Jaina responde #1');
    expect(paidAnswer.hasAttribute('data-agent')).toBe(false);
    const organicAnswer = within(organic as HTMLElement).getByTestId('live-chat-answer');
    expect(organicAnswer.getAttribute('data-topic')).toBe('organic');
    expect(organicAnswer.textContent).toContain('Jaina responde sobre orgánico #2');
    // What Jaina read folds into one line once she answered, and opens again on a click.
    const steps = within(organic as HTMLElement).getByTestId('live-chat-steps-toggle');
    expect(steps.textContent).toBe('Leyó 1 fuente');
    fireEvent.click(steps);
    expect(within(organic as HTMLElement).getByTestId('live-chat-step').textContent).toBe(
      'Leyó publicaciones',
    );
  });

  // cq 2026-W53 portfolio-card: the chat draws the portfolio card, so every turn asks the server for
  // that plan kind, in Live and on the Jaina page alike (a server that does not know it drops it).
  it('asks for the portfolio plan kind on every turn, in Live and on the Jaina page', async () => {
    renderChat();
    await askText(PAID_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.planKinds).toEqual(['optimizer_portfolio']);
    cleanup();
    renderChat({ surface: 'page' });
    await askText(PAID_Q);
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.planKinds).toEqual(['optimizer_portfolio']);
  });

  it('names what is being read from the first part, before any runtime answers, then folds it', async () => {
    stream.hold = true;
    let answered = 0;
    renderChat({ onAnswered: () => (answered += 1) });
    await askText(PAID_Q);
    const working = await screen.findByTestId('live-chat-working');
    expect(working.textContent).toBe('Leyendo tu pauta');
    expect(screen.queryByTestId('live-chat-answer')).toBeNull();

    await act(async () => {
      stream.finish?.();
    });
    await waitFor(() => expect(screen.getByTestId('live-chat-answer')).toBeTruthy());
    expect(screen.queryByTestId('live-chat-working')).toBeNull();
    expect(screen.getByTestId('live-chat-jaina-text').textContent).toBe('Jaina responde #1');
    expect(answered).toBe(1);
  });

  it('answers a question the plan does not cover with the plan and its button, never an error', async () => {
    renderChat();
    await askText(GATED_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(screen.getByTestId('live-chat-jaina-text').textContent).toContain(
      'necesitas Organic Plus',
    );
    const subscribe = screen.getByTestId('live-chat-plan-required');
    expect(subscribe.getAttribute('data-product')).toBe('organic_agent');
    expect(subscribe.textContent).toBe('Activar Organic Plus');
    expect(subscribe.getAttribute('href')).toBe(
      '/settings/billing?need=organic_agent&from=%2Fdashboard',
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it("says in the reader's words that one part could not be read, never the runtime's error", async () => {
    renderChat();
    await askText(FAILED_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(screen.getByTestId('live-chat-jaina-text').textContent).toBe('Tu pauta va bien #1');
    const failed = screen.getByTestId('live-chat-leg-failed');
    expect(failed.textContent).toBe(
      'Esta vez no pude leer tu contenido orgánico. Vuelve a preguntar en un momento.',
    );
    expect(screen.getByTestId('live-chat').textContent).not.toContain('503');
  });

  // The campaign builder asks before it proposes; its question travels as a clarification part,
  // which the chat did not read, so the person saw "Antes de proponerla necesito un dato." and
  // nothing to answer.
  it('shows the question Jaina asked back, with its answer as an option that sends it', async () => {
    renderChat();
    await askText(BUILD_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    const text = screen.getByTestId('live-chat-jaina-text').textContent ?? '';
    expect(text).toContain('Antes de proponerla necesito un dato.');
    expect(text).toContain(ASKED_BACK);
    const options = screen.getAllByTestId('live-chat-option');
    expect(options.map((option) => option.textContent)).toEqual([LET_JAINA]);

    await act(async () => {
      options[0]?.click();
    });
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.query).toBe(LET_JAINA);
  });

  it('marks a turn that never reached Jaina as failed, in plain words', async () => {
    renderChat();
    await askText(DISPATCH_FAIL_Q);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).not.toContain('Failed to fetch');
    expect(turns()[0]?.getAttribute('data-status')).toBe('failed');
  });

  it('in Live, draws no organic card and opens the whole conversation on the Jaina page', async () => {
    renderChat();
    const session = sessionOf();
    await askText(ORGANIC_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(screen.queryByTestId('organic-cards-slot')).toBeNull();
    expect(screen.getByTestId('live-chat-open-full').getAttribute('href')).toBe(
      `/jaina?sessionId=${session}`,
    );
  });

  it('in Live, a Canvas proposal is a small card that opens the studio with its room', async () => {
    renderChat();
    await askText(CREATIVE_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    const cards = await screen.findAllByTestId('creative-proposal-card');
    // Re-filed in the same turn: one card, at its latest revision.
    expect(cards).toHaveLength(1);
    const card = cards[0] as HTMLElement;
    expect(card.textContent).toContain('Propuesta creativa');
    expect(card.textContent).toContain('Tres posts del jueves');
    expect(within(card).getByTestId('creative-proposal-facts').textContent).toBe(
      '3 publicaciones · Hasta 24 créditos',
    );
    const open = within(card).getByTestId('creative-proposal-open');
    expect(open.textContent).toContain('Abrir en Canvas');
    const href = new URL(open.getAttribute('href') ?? '', 'https://app.example');
    expect(href.pathname).toBe('/organic');
    expect(href.searchParams.get('roomId')).toBe(ROOM);
    expect(href.searchParams.get('sessionId')).toBe(sessionOf());
    expect(href.searchParams.get('panes')).toBe('chat,canvas');
    // Live draws it itself: no "read it on the Jaina page" note for it.
    expect(screen.queryByTestId('live-chat-open-full')).toBeNull();
  });

  describe('creative projects', () => {
    const inRoom = (name = 'Promo enero'): LiveProject => ({ ...projectOf(name), roomId: ROOM });
    const priced = () =>
      creativeProposalSchema.parse({
        ...creativeFixtures.review,
        quote: { ...creativeFixtures.review.quote, expires_at: '2999-01-01T00:00:00.000Z' },
      });

    it('a proposal in a project’s room is the full card, on that project whatever tab is open', async () => {
      const other = {
        ...projectOf('Otro'),
        canvasId: '00000000-0000-4000-8000-00000000c0f1',
        roomId: '00000000-0000-4000-8000-00000000c0f2',
      };
      projectTabs = [inRoom(), other];
      projectProposal = priced();
      renderChat({ viewed: { canvasId: other.canvasId, locked: false } });
      await waitFor(() =>
        expect(screen.getByTestId('live-chat-project').textContent).toContain('Otro'),
      );
      await askText(CREATIVE_Q);
      // The open project tab goes with the turn, as its room.
      expect(sent[0]?.canvasRoom).toEqual({ roomId: other.roomId, selection: [] });
      await screen.findByTestId('creative-card-create');
      expect(screen.queryByTestId('creative-proposal-card')).toBeNull();
      expect(proposalReads[0]).toEqual({
        path: `/api/live/projects/${CREATIVE_CANVAS_ID}/proposal`,
        body: { brandId: BRAND, sessionId: sessionOf() },
      });
    });

    it('a newer revision filed by a later turn replaces the older card and is read again', async () => {
      projectTabs = [inRoom()];
      projectProposal = priced();
      renderChat();
      await askText(CREATIVE_Q);
      await screen.findByTestId('creative-card-create');
      const before = proposalReads.length;
      await askText(FILE_Q);
      await waitFor(() => expect(proposalReads.length).toBeGreaterThan(before));
      await screen.findByTestId('creative-card-create');
      expect(screen.getAllByTestId('creative-card')).toHaveLength(1);
      const [first, second] = turns();
      expect(within(first as HTMLElement).queryByTestId('creative-card')).toBeNull();
      expect(within(second as HTMLElement).getByTestId('creative-card')).toBeTruthy();
      // The conversation goes on in the project it filed in, with no tab open.
      await askText('Gracias');
      expect(sent.at(-1)?.canvasRoom).toEqual({ roomId: ROOM, selection: [] });
    });

    it('keeps the small card when the project’s proposal cannot be read', async () => {
      projectTabs = [inRoom()];
      queryClient.setDefaultOptions({ queries: { retry: false } });
      renderChat();
      await askText(CREATIVE_Q);
      expect((await screen.findByTestId('creative-proposal-card')).textContent).toContain(
        'Tres posts del jueves',
      );
      queryClient.setDefaultOptions({});
    });

    it('asked which tab, the tab picked opens and answers for the person, with its room', async () => {
      projectTabs = [inRoom()];
      const opened: (string | null)[] = [];
      renderChat({ onOpenCanvas: (id) => opened.push(id) });
      await askText(ASK_TAB_Q);
      expect(sent[0]?.canvasRoom).toBeUndefined();
      const pick = await screen.findByTestId('project-tab-picker-project');
      // The question is the chat's own: no "read it on the Jaina page" for it.
      expect(screen.queryByTestId('live-chat-open-full')).toBeNull();
      await act(async () => {
        fireEvent.click(pick);
      });
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent[1]).toMatchObject({
        query: 'En “Promo enero”.',
        sessionId: sessionOf(),
        canvasRoom: { roomId: ROOM, selection: [] },
      });
      expect(opened).toEqual([CREATIVE_CANVAS_ID]);
      // The picker folds to the tab chosen, under the turn that asked.
      expect(screen.queryByTestId('project-tab-picker')).toBeNull();
      const chosen = within(turns()[0] as HTMLElement).getByTestId('project-tab-chosen');
      expect(chosen.textContent).toBe('Pestaña · Promo enero');
      expect(screen.getByTestId('live-chat-project').textContent).toBe(
        'Los creativos van a “Promo enero”',
      );
    });

    it('a project made in the picker is the answer too', async () => {
      renderChat({}, 'en');
      await askText(ASK_TAB_Q);
      await act(async () => {
        fireEvent.click(await screen.findByTestId('project-tab-picker-new'));
      });
      fireEvent.change(screen.getByTestId('project-tab-picker-name'), {
        target: { value: 'Rebajas' },
      });
      await act(async () => {
        fireEvent.click(screen.getByTestId('project-tab-picker-make'));
      });
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent[1]?.query).toBe('In “Rebajas”.');
      expect(screen.getByTestId('project-tab-chosen').textContent).toBe(
        'Tab · Rebajas · new project',
      );
    });

    it('a later turn puts an unanswered picker away', async () => {
      projectTabs = [inRoom()];
      renderChat();
      await askText(ASK_TAB_Q);
      await screen.findByTestId('project-tab-picker');
      await askText(PAID_Q);
      expect(screen.queryByTestId('project-tab-picker')).toBeNull();
      expect(sent[1]?.canvasRoom).toBeUndefined();
    });

    it('"Ajustar" opens the chat with the project named, and never over what was typed', async () => {
      projectTabs = [inRoom()];
      const opened: boolean[] = [];
      renderChat({
        viewed: { canvasId: CREATIVE_CANVAS_ID, locked: false },
        onOpenChange: (open) => opened.push(open),
      });
      await screen.findByTestId('live-chat-project');
      const input = screen.getByTestId('live-chat-input') as HTMLTextAreaElement;
      const adjust = () =>
        act(async () => {
          openCreativeAdjust({
            canvasId: CREATIVE_CANVAS_ID,
            proposalId: PROPOSAL,
            revision: 1,
            title: 'Tres posts',
          });
        });
      await adjust();
      expect(input.value).toBe('En “Promo enero”, ajusta “Tres posts”: ');
      expect(opened).toEqual([true]);
      await waitFor(() => expect(document.activeElement).toBe(input));
      fireEvent.change(input, { target: { value: 'ya escribí' } });
      await adjust();
      expect(input.value).toBe('ya escribí');
    });

    it('a conversation opened again shows its card from the stored frame', async () => {
      const realFetch = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ sessions: [], uiMessages: [] }), {
          status: 200,
        })) as typeof fetch;
      try {
        projectTabs = [inRoom()];
        projectProposal = priced();
        renderChat({ sessionId: 'thread-creative-1' });
        await screen.findByTestId('creative-card-create');
        expect(proposalReads[0]?.body).toEqual({ brandId: BRAND, sessionId: 'thread-creative-1' });
        await waitFor(() =>
          expect(screen.getByTestId('live-chat-project').textContent).toContain('Promo enero'),
        );
      } finally {
        globalThis.fetch = realFetch;
      }
    });

    it('the Jaina page has no project tabs: it reads none, asks for none and keeps the small card', async () => {
      projectTabs = [inRoom()];
      renderChat({ surface: 'page' });
      await askText(ASK_TAB_Q);
      await askText(CREATIVE_Q);
      expect(screen.getByTestId('creative-proposal-card')).toBeTruthy();
      expect(screen.queryByTestId('project-tab-picker')).toBeNull();
      expect(sent[1]?.canvasRoom).toBeUndefined();
      expect(httpCalls).toEqual([]);
    });
  });

  it('on the Jaina page, sends no canvas, draws the cards through the slot, and answers them on the same thread', async () => {
    const seen: number[] = [];
    renderChat({
      surface: 'page',
      renderOrganicCards: (slot) => {
        seen.push(slot.frames.length);
        return (
          <div
            data-testid="organic-cards-slot"
            data-frames={slot.frames.map((f) => f.type).join(' ')}
          >
            <button type="button" onClick={() => slot.onApprove('ap-1', true)}>
              approve
            </button>
            <button
              type="button"
              onClick={() =>
                slot.onPlanDecision(
                  { decision: 'approve', planId: 'plan-1' },
                  'Crear los borradores',
                )
              }
            >
              plan
            </button>
          </div>
        );
      },
    });
    const session = sessionOf();
    await askText(ORGANIC_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.live).toBeUndefined();
    const slot = screen.getByTestId('organic-cards-slot');
    expect(slot.getAttribute('data-frames')).toBe('ui.plan_card tool.approval_required');
    expect(screen.queryByTestId('live-chat-open-full')).toBeNull();

    await act(async () => {
      fireEvent.click(within(slot).getByText('approve'));
    });
    expect(sent[1]).toMatchObject({
      silent: true,
      approvals: [{ id: 'ap-1', approved: true }],
      sessionId: session,
    });
    await act(async () => {
      fireEvent.click(within(screen.getByTestId('organic-cards-slot')).getByText('plan'));
    });
    expect(sent[2]).toMatchObject({
      silent: true,
      query: 'Crear los borradores',
      planApproval: { decision: 'approve', planId: 'plan-1' },
    });
    // A card's answer continues the turn it belongs to: no new question appears.
    expect(turns()).toHaveLength(1);
    expect(screen.getByTestId('live-chat-answer').textContent).toContain(
      'Listo, seguí con lo aprobado #3.',
    );
    expect(seen.length).toBeGreaterThan(0);
  });

  it('turns a "point and ask" event into a turn carrying the selection', async () => {
    renderChat();
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(Composer.LIVE_ASK_EVENT, {
          detail: { selection: POINTED, text: POINTED_Q },
        }),
      );
    });
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.query).toBe(`${POINTED_Q}\n\n${describeLiveSelection(POINTED, 'es')}`);
    expect(sent[0]?.displayText).toBe(POINTED_Q);
    expect(sent[0]?.selection).toEqual(POINTED);
    expect(sent[0]?.live).toEqual({
      canvasId: null,
      locale: 'es',
      selectedModuleId: POINTED.moduleId,
    });
    expect(screen.getByTestId('live-chat-selection').textContent).toContain(POINTED.title);
  });

  // JS2 a (owner, 2027-01-01): while Jaina is still writing, the chat does not send a new question.
  // The send button says she is writing and comes back when the turn ends or fails. The server
  // still waits up to 20 s for a question that reaches it anyway (the backstop).
  describe('while Jaina is writing', () => {
    const send = () => screen.getByTestId('live-chat-send');
    const input = () => screen.getByTestId('live-chat-input') as HTMLTextAreaElement;
    const pointAndAsk = async () => {
      await act(async () => {
        window.dispatchEvent(
          new CustomEvent(Composer.LIVE_ASK_EVENT, {
            detail: { selection: POINTED, text: POINTED_Q },
          }),
        );
      });
    };

    it('the send button says she is writing, sends nothing, and comes back when the answer ends', async () => {
      stream.hold = true;
      renderChat();
      await askText(PAID_Q);
      expect(send().getAttribute('aria-busy')).toBe('true');
      expect(send().getAttribute('aria-label')).toBe('Jaina está escribiendo…');
      expect(send().hasAttribute('disabled')).toBe(true);
      expect(within(send()).getByTestId('live-chat-send-busy')).toBeTruthy();

      // A question typed meanwhile stays in the box, unsent.
      await askText(LONG_Q);
      expect(sent).toHaveLength(1);
      expect(input().value).toBe(LONG_Q);

      await act(async () => {
        stream.finish?.();
      });
      expect(send().hasAttribute('aria-busy')).toBe(false);
      expect(send().getAttribute('aria-label')).toBe('Enviar');
      expect(send().hasAttribute('disabled')).toBe(false);
      expect(within(send()).queryByTestId('live-chat-send-busy')).toBeNull();
      await act(async () => {
        fireEvent.submit(screen.getByTestId('live-chat-form'));
      });
      expect(sent).toHaveLength(2);
      expect(sent[1]?.query).toBe(LONG_Q);
    });

    it('comes back when the answer fails', async () => {
      stream.hold = true;
      renderChat();
      await askText(PAID_Q);
      expect(send().getAttribute('aria-busy')).toBe('true');
      await act(async () => {
        stream.fail?.();
      });
      expect(send().hasAttribute('aria-busy')).toBe(false);
      fireEvent.change(input(), { target: { value: LONG_Q } });
      expect(send().hasAttribute('disabled')).toBe(false);
    });

    it('a point-and-ask waits in the box with what was pointed at, and goes with it once she is done', async () => {
      stream.hold = true;
      renderChat();
      await askText(PAID_Q);
      await pointAndAsk();
      expect(sent).toHaveLength(1);
      expect(input().value).toBe(POINTED_Q);
      expect(screen.getByTestId('live-chat-held').textContent).toContain(POINTED.title);

      await act(async () => {
        stream.finish?.();
      });
      await act(async () => {
        fireEvent.submit(screen.getByTestId('live-chat-form'));
      });
      expect(sent).toHaveLength(2);
      expect(sent[1]?.displayText).toBe(POINTED_Q);
      expect(sent[1]?.selection).toEqual(POINTED);
      expect(sent[1]?.query).toBe(`${POINTED_Q}\n\n${describeLiveSelection(POINTED, 'es')}`);
      expect(screen.queryByTestId('live-chat-held')).toBeNull();
    });

    it('what was pointed at can be taken off before sending', async () => {
      stream.hold = true;
      renderChat();
      await askText(PAID_Q);
      await pointAndAsk();
      fireEvent.click(screen.getByTestId('live-chat-held-remove'));
      expect(screen.queryByTestId('live-chat-held')).toBeNull();
      await act(async () => {
        stream.finish?.();
      });
      await act(async () => {
        fireEvent.submit(screen.getByTestId('live-chat-form'));
      });
      expect(sent[1]?.query).toBe(POINTED_Q);
      expect(sent[1]?.selection).toBeUndefined();
    });

    it('a question already typed is kept when a point-and-ask arrives', async () => {
      stream.hold = true;
      renderChat();
      await askText(PAID_Q);
      fireEvent.change(input(), { target: { value: LONG_Q } });
      await pointAndAsk();
      expect(input().value).toBe(`${LONG_Q}\n${POINTED_Q}`);
    });

    it('two asks in the same moment send one question; the second waits in the box', async () => {
      stream.hold = true;
      renderChat();
      await act(async () => {
        for (const text of [POINTED_Q, LONG_Q]) {
          window.dispatchEvent(
            new CustomEvent(Composer.LIVE_ASK_EVENT, { detail: { selection: POINTED, text } }),
          );
        }
      });
      expect(sent).toHaveLength(1);
      expect(sent[0]?.displayText).toBe(POINTED_Q);
      expect(input().value).toBe(LONG_Q);
    });

    it('English: «Jaina is writing…»', async () => {
      stream.hold = true;
      renderChat({}, 'en');
      await askText(PAID_Q);
      expect(send().getAttribute('aria-label')).toBe('Jaina is writing…');
    });
  });

  it('appends a Recipe change as a line, and leaves a needs-agent hand-off to the ask path', async () => {
    renderChat();
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('continuum:live-chat-note', {
          detail: {
            moduleId: 'm-1',
            brandId: BRAND,
            kind: 'changed',
            note: { es: 'Cambió el rango a 30 días', en: 'Range changed to 30 days' },
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent('continuum:live-chat-note', {
          detail: {
            moduleId: 'm-1',
            brandId: BRAND,
            kind: 'needs_agent',
            note: { es: 'x', en: 'x' },
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent('continuum:live-chat-note', {
          detail: {
            moduleId: 'm-2',
            brandId: 'other-brand',
            kind: 'changed',
            note: { es: 'otra', en: 'other' },
          },
        }),
      );
    });
    const notes = screen.getAllByTestId('live-chat-note');
    expect(notes).toHaveLength(1);
    expect(notes[0]?.textContent).toContain('Cambió el rango a 30 días');
  });

  it("asks without an ad account: the facade reads the brand's own", async () => {
    renderChat({ adAccountId: null });
    await askText(PAID_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.adAccountId).toBeUndefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('"Empezar de cero" starts a fresh thread and asks the shell to clear the canvas', async () => {
    let cleared = 0;
    renderChat({ onStartFresh: () => (cleared += 1) });
    const first = sessionOf();
    await askText(ORGANIC_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    const button = screen.getByTestId('live-chat-new');
    expect(button.textContent).toBe('Empezar de cero');
    await act(async () => {
      fireEvent.click(button);
    });
    expect(sessionOf()).not.toBe(first);
    expect(screen.queryAllByTestId('live-chat-turn')).toHaveLength(0);
    expect(cleared).toBe(1);
  });

  it('speaks English when the locale is English', async () => {
    renderChat({}, 'en');
    expect(screen.getByTestId('live-chat-input').getAttribute('placeholder')).toBe(
      'Ask Jaina about your ads or your organic content',
    );
    expect(screen.getByTestId('live-chat-new').textContent).toBe('Start fresh');
  });

  it('writes a linked question into the composer without sending it', async () => {
    renderChat({ surface: 'page', draft: { id: 'link', text: '¿Dónde se va el presupuesto?' } });
    await waitFor(() =>
      expect((screen.getByTestId('live-chat-input') as HTMLTextAreaElement).value).toBe(
        '¿Dónde se va el presupuesto?',
      ),
    );
    expect(sent).toHaveLength(0);
  });

  it('draws the pointed-at module beside the answer, from the canvas the page holds', async () => {
    const drawable = RECORDED.find(
      (entry) => entry.type === 'paid-cheapest-placements' && entry.envelope.status === 'ready',
    ) as RecordedEntry;
    const pointed = moduleOf(drawable, { id: POINTED.moduleId });
    renderChat({
      canvasAt: () => ({
        canvas: { ...nowOf(pointed), moduleIds: [pointed.id] },
        modules: [pointed],
      }),
    });
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(Composer.LIVE_ASK_EVENT, {
          detail: { selection: POINTED, text: POINTED_Q },
        }),
      );
    });
    await waitFor(() => expect(sent).toHaveLength(1));
    const figure = await screen.findByTestId('live-chat-pointed-figure');
    expect(figure.getAttribute('data-module-id')).toBe(pointed.id);
  });

  it('turns an answer into a line of it and a receipt: the modules it placed as chips', async () => {
    const base = moduleOf(RECORDED[0] as RecordedEntry);
    const canvas = (modules: LiveModule[]): LiveNowResponse => ({
      canvas: { ...nowOf(base), moduleIds: modules.map((module) => module.id) },
      modules,
    });
    let held = canvas([]);
    const view = renderChat({ canvasAt: () => held });
    const session = sessionOf() ?? '';
    await askText(PAID_Q);
    await waitFor(() => expect(sent).toHaveLength(1));

    // The turn's answer lands on the canvas: one module of this thread, one of another session.
    const placed = {
      ...base,
      id: '00000000-0000-4000-8000-0000000000a1',
      title: 'Module A',
      sessionRef: { agent: 'jaina' as const, sessionId: session },
    };
    const elsewhere = {
      ...base,
      id: '00000000-0000-4000-8000-0000000000a2',
      title: 'Module B',
      origin: 'mcp' as const,
      sessionRef: { agent: 'mcp' as const, sessionId: 'another-session' },
    };
    held = canvas([placed, elsewhere]);
    view.rerender(chatTree({ canvasAt: () => held }));
    const receipt = screen.getByTestId('live-chat-jaina-receipt');
    expect(receipt.textContent).toContain('Jaina armó 1 módulo en el lienzo');
    expect(screen.getByTestId('live-chat-jaina-text').textContent).toBe('Jaina responde #1');
    expect(
      receipt.compareDocumentPosition(screen.getByTestId('live-chat-jaina-text')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const open = within(receipt).getByTestId('live-chat-receipt-open');
    expect(open.getAttribute('data-module-id')).toBe(placed.id);

    // The line brings its first module into view and rings it, scrolling only the canvas.
    const scroller = document.createElement('main');
    scroller.style.overflowY = 'auto';
    Object.defineProperty(scroller, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(scroller, 'scrollHeight', { value: 2000, configurable: true });
    let scrolled = 0;
    scroller.scrollTo = (() => {
      scrolled += 1;
    }) as typeof scroller.scrollTo;
    const target = document.createElement('div');
    target.setAttribute('data-testid', 'live-module');
    target.setAttribute('data-module-id', placed.id);
    target.scrollIntoView = () => {
      throw new Error('scrollIntoView also scrolls the clipped frame');
    };
    scroller.append(target);
    document.body.append(scroller);
    await act(async () => {
      fireEvent.click(open);
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(scrolled).toBe(1);
    expect(target.hasAttribute('data-live-flash')).toBe(true);
    scroller.remove();
  });

  it('folds a long answer behind a wide button under its summary, which opens it in place', async () => {
    const base = moduleOf(RECORDED[0] as RecordedEntry);
    const canvas = (modules: LiveModule[]): LiveNowResponse => ({
      canvas: { ...nowOf(base), moduleIds: modules.map((module) => module.id) },
      modules,
    });
    let held = canvas([]);
    const view = renderChat({ canvasAt: () => held });
    await askText(LONG_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    // The answer placed a module, so the chat keeps it short: its first lines, then the button.
    held = canvas([
      {
        ...base,
        id: '00000000-0000-4000-8000-0000000000d1',
        sessionRef: { agent: 'jaina' as const, sessionId: sessionOf() ?? '' },
      },
    ]);
    view.rerender(chatTree({ canvasAt: () => held }));
    const text = screen.getByTestId('live-chat-jaina-text');
    await waitFor(() => expect(within(text).getByTestId('live-chat-fold')).toBeDefined());
    expect(text.textContent).toContain('Subió 18%');
    expect(text.textContent).not.toContain('Qué pasó');
    const fold = within(text).getByTestId('live-chat-fold');
    expect(fold.getAttribute('data-chat-fold')).toBe('folded');
    const unfold = within(fold).getByTestId('live-chat-unfold');
    expect(unfold.getAttribute('aria-expanded')).toBe('false');
    // It says what is behind it: three parts and how long they take to read.
    expect(unfold.textContent).toContain('Ver respuesta completa');
    expect(unfold.textContent).toContain('3 partes · ');
    expect(unfold.querySelector('[data-chat-fold-meta]')?.textContent).toMatch(
      /^3 partes · \d+ s$/,
    );
    // Right under the summary and above the answer's lines (its options here).
    const options = within(text).getByTestId('live-chat-options');
    expect(fold.compareDocumentPosition(options) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const summary = text.querySelector('[data-chat-prose]');
    expect(summary).not.toBeNull();
    expect(
      (summary as Element).compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // No second row of links under the actions.
    expect(screen.getAllByTestId('live-chat-open-beside')).toHaveLength(1);
    expect(fold.contains(screen.getByTestId('live-chat-open-beside'))).toBe(true);

    await act(async () => {
      fireEvent.click(unfold);
    });
    expect(text.textContent).toContain('Qué pasó');
    expect(text.textContent).toContain('Pausar el anuncio y pasar su presupuesto al carrusel.');
    expect(fold.getAttribute('data-chat-fold')).toBe('open');
    expect(fold.className).toContain('sticky');
    expect(unfold.getAttribute('aria-expanded')).toBe('true');
    expect(unfold.textContent).toContain('Ver menos');
    // The button moved down: it now follows the whole answer.
    expect(text.textContent?.indexOf('Ver menos')).toBeGreaterThan(
      text.textContent?.indexOf('Qué haría') ?? Number.POSITIVE_INFINITY,
    );

    await act(async () => {
      fireEvent.click(unfold);
    });
    expect(text.textContent).not.toContain('Qué pasó');
    expect(unfold.textContent).toContain('Ver respuesta completa');
  });

  it('opens the full answer beside the chat from the icon next to the button', async () => {
    const base = moduleOf(RECORDED[0] as RecordedEntry);
    const held: LiveNowResponse = { canvas: nowOf(base), modules: [] };
    let current = held;
    const view = renderChat({ canvasAt: () => current });
    await askText(LONG_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    const placed = {
      ...base,
      id: '00000000-0000-4000-8000-0000000000d2',
      sessionRef: { agent: 'jaina' as const, sessionId: sessionOf() ?? '' },
    };
    current = { canvas: { ...held.canvas, moduleIds: [placed.id] }, modules: [placed] };
    view.rerender(chatTree({ canvasAt: () => current }));
    const beside = await screen.findByTestId('live-chat-open-beside');
    expect(beside.getAttribute('aria-label')).toBe('Abrir al lado');
    await act(async () => {
      fireEvent.click(beside);
    });
    await waitFor(() =>
      expect(document.body.textContent).toContain(
        'Pausar el anuncio y pasar su presupuesto al carrusel.',
      ),
    );
  });

  it('takes the whole turn back with one Undo, and only the latest turn', async () => {
    const base = moduleOf(RECORDED[0] as RecordedEntry);
    const before: LiveNowResponse = { canvas: nowOf(base), modules: [] };
    let held = before;
    const undone: Array<ReadonlySet<string>> = [];
    const props = {
      canvasAt: () => held,
      onUndoTurn: async (
        _canvasId: string | null,
        _before: LiveNowResponse,
        touched: ReadonlySet<string>,
      ) => {
        undone.push(touched);
        return true;
      },
    };
    const view = renderChat(props);
    await askText(PAID_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    const placed = {
      ...base,
      id: '00000000-0000-4000-8000-0000000000b1',
      sessionRef: { agent: 'jaina' as const, sessionId: sessionOf() ?? '' },
    };
    held = { canvas: { ...before.canvas, moduleIds: [placed.id] }, modules: [placed] };
    view.rerender(chatTree(props));
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-chat-turn-undo'));
    });
    expect(undone).toEqual([new Set([placed.id])]);
    await waitFor(() =>
      expect(screen.getByTestId('live-chat-jaina-receipt').getAttribute('data-undone')).toBe(
        'true',
      ),
    );
    expect(screen.queryByTestId('live-chat-turn-undo')).toBeNull();
  });

  it('sends the answer of a locked canvas to Now, and says which canvas was on screen', async () => {
    renderChat({ viewed: { canvasId: '00000000-0000-4000-8000-0000000000c1', locked: true } });
    await askText(PAID_Q);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.live).toEqual({
      canvasId: '00000000-0000-4000-8000-0000000000c1',
      locale: 'es',
    });
  });

  it('puts a conversation back after a reload, from the one thread history', async () => {
    const realFetch = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return new Response(JSON.stringify({ sessions: [], uiMessages: [] }), { status: 200 });
    }) as typeof fetch;
    try {
      renderChat({ sessionId: 'thread-held-1' });
      const turn = await screen.findByTestId('live-chat-turn');
      expect(turn.textContent).toContain('¿Cuánto gastamos ayer?');
      expect(within(turn).getByTestId('live-chat-jaina-text').textContent).toBe(
        'Ayer gastaste lo previsto en todas las campañas.',
      );
      expect(within(turn).getByTestId('live-chat-answer').getAttribute('data-topic')).toBe('paid');
      // Both reads at once: the thread, and the paid runtime's own reload of it.
      expect(httpCalls[0]).toBe(`/api/jaina/chat/threads/thread-held-1/messages?brandId=${BRAND}`);
      expect(asked[0]).toContain('sessionId=thread-held-1');
      expect(within(turn).queryByTestId('live-chat-turn-undo')).toBeNull();

      // A follow-up continues where the thread left off.
      await askText('¿Y hoy?');
      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.lastLeg).toBe('paid');
      expect(sent[0]?.sessionId).toBe('thread-held-1');
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('a shared thread says who asked a teammate’s question, and nothing above the reader’s own', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ sessions: [], uiMessages: [] }), {
        status: 200,
      })) as typeof fetch;
    try {
      renderChat({ sessionId: 'thread-shared-1' });
      await waitFor(() => expect(screen.getAllByTestId('live-chat-turn')).toHaveLength(2));
      const [theirs, mine] = screen.getAllByTestId('live-chat-turn');
      expect(within(theirs!).getByTestId('live-chat-asked-by').textContent).toBe('Ana preguntó');
      expect(theirs!.textContent).toContain('¿Qué reels grabamos?');
      expect(within(mine!).queryByTestId('live-chat-asked-by')).toBeNull();
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('LiveChat: an ad attached as a typed reference', () => {
  const competitorAd = {
    kind: 'competitor_ad' as const,
    brandId: BRAND,
    id: 'lib-1',
    competitor: 'Competitor A',
    hook: 'Try it free',
    body: null,
    cta: null,
    format: 'Video',
    angle: 'Free trial',
    daysActive: 45,
    probableWinner: true,
    mediaType: 'video' as const,
    adLibraryUrl: 'https://www.facebook.com/ads/library/?id=1',
    thumbnailUrl: 'https://cdn.example.com/thumb.jpg',
  };

  const sendReference = async (reference: unknown) => {
    const { LIVE_REFERENCE_EVENT } = await import('./references');
    await act(async () => {
      window.dispatchEvent(new CustomEvent(LIVE_REFERENCE_EVENT, { detail: reference }));
    });
  };

  it('"Ask Jaina" attaches the ad above the composer, and the turn sends it as fields, never as the image', async () => {
    const opened: boolean[] = [];
    renderChat({ open: false, onOpenChange: (next) => opened.push(next) });
    await sendReference(competitorAd);
    expect(opened).toContain(true);
    const chip = screen.getByTestId('live-chat-reference');
    expect(chip.textContent).toContain('Competitor A · 45 días');

    await askText('¿Cómo vamos?');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.displayText).toBe('¿Cómo vamos?');
    expect(sent[0]?.query).toContain('competitor_ad_id: lib-1');
    expect(sent[0]?.query).toContain('hook: "Try it free"');
    expect(sent[0]?.query).not.toContain('thumb.jpg');
    expect(screen.queryByTestId('live-chat-reference')).toBeNull();
    expect(screen.getByTestId('live-chat-turn-references').textContent).toContain('Competitor A');
  });

  it('takes an ad dropped on the chat, and sends with a default question when nothing is typed', async () => {
    renderChat();
    const { LIVE_REFERENCE_MIME } = await import('@continuum/contracts');
    const dataTransfer = {
      types: [LIVE_REFERENCE_MIME],
      getData: (type: string) => (type === LIVE_REFERENCE_MIME ? JSON.stringify(competitorAd) : ''),
      dropEffect: 'none',
    };
    const chat = screen.getByTestId('live-chat');
    fireEvent.dragOver(chat, { dataTransfer });
    expect(screen.getByTestId('live-chat-drop')).toBeTruthy();
    await act(async () => {
      fireEvent.drop(chat, { dataTransfer });
    });
    expect(screen.queryByTestId('live-chat-drop')).toBeNull();
    expect(screen.getAllByTestId('live-chat-reference')).toHaveLength(1);
    await act(async () => {
      fireEvent.submit(screen.getByTestId('live-chat-form'));
    });
    expect(sent[0]?.displayText).toBe(
      '¿Por qué funciona este anuncio y cómo hacemos nuestra versión de su ángulo?',
    );
  });

  it('hydrates the server HTML without a mismatch, then names the thread it will send in', async () => {
    // The thread id is minted per render tree (randomUUID): the server's and the browser's differ,
    // so the id is written only once hydration settles.
    const { renderToString } = await import('react-dom/server');
    const { hydrateRoot } = await import('react-dom/client');
    const tree = chatTree();
    const host = document.createElement('div');
    host.innerHTML = renderToString(tree);
    document.body.append(host);
    expect(host.querySelector('[data-testid="live-chat"]')?.hasAttribute('data-session-id')).toBe(
      false,
    );
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    };
    let root: ReturnType<typeof hydrateRoot> | null = null;
    try {
      await act(async () => {
        root = hydrateRoot(host, tree);
      });
    } finally {
      console.error = original;
    }
    expect(errors.filter((line) => /hydrat|did(n't| not) match/i.test(line))).toEqual([]);
    expect(
      host.querySelector('[data-testid="live-chat"]')?.getAttribute('data-session-id'),
    ).toMatch(/^[0-9a-f-]{36}$/);
    act(() => root?.unmount());
    host.remove();
  });

  it('ignores an ad of another brand, and lets the person remove one', async () => {
    renderChat();
    await sendReference({ ...competitorAd, brandId: '00000000-0000-4000-8000-0000000000ff' });
    expect(screen.queryByTestId('live-chat-reference')).toBeNull();
    await sendReference(competitorAd);
    fireEvent.click(screen.getByTestId('live-chat-reference-remove'));
    expect(screen.queryByTestId('live-chat-reference')).toBeNull();
  });
});

// <LiveChat/> — Live's one chat box — on routing decisions recorded from the real router on a beta brand
// (__fixtures__/route.recorded.json, written by `bun run live:route:bench -- --record <path>`).
// Three seams are stubbed and recorded: the HTTP client (serves the recorded decisions), and the two
// agent clients (useJainaChat, useOrganicAgentStream) — the bench drives the real agents; here we
// check the chat sends each turn to the agent the router named, in ONE session id, and draws it.
// Re-record: cd Continuum-Backend && bun --no-env-file --env-file=.env \
//   scripts/live/route.bench.ts --record ../Continuum-Frontend/src/components/live/composer/__fixtures__/route.recorded.json

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  describeLiveSelection,
  type LiveCanvas,
  type LiveModule,
  type LiveNowResponse,
  type LiveSelection,
  liveRouteResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { type Dispatch, type ReactNode, useCallback, useState } from 'react';
import { ApiError } from '@/lib/api/errors';
import { moduleOf, RECORDED, type RecordedEntry } from '../archetypes/__fixtures__';
import recordedJson from './__fixtures__/route.recorded.json';
import type * as ComposerModule from './index';

// The composer's push-to-talk button reads through React Query, as the app's shell provides.
const queryClient = new QueryClient();

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Recorded = { text: string; lastAgent?: string; selection?: LiveSelection; response: unknown };
const recorded = recordedJson as { brandId: string; decisions: Recorded[]; ask: unknown };
const BRAND = recorded.brandId;
const DECISIONS = recorded.decisions.map((entry) => ({
  ...entry,
  response: liveRouteResponseSchema.parse(entry.response),
}));
const ASK = liveRouteResponseSchema.parse(recorded.ask);
const decisionFor = (text: string, lastAgent?: string) =>
  DECISIONS.find((entry) => entry.text === text && (entry.lastAgent ?? undefined) === lastAgent) ??
  DECISIONS.find((entry) => entry.text === text);
const PAID = DECISIONS.find(
  (entry) => entry.response.agent === 'jaina' && !entry.lastAgent && !entry.selection,
);
const ORGANIC = DECISIONS.find(
  (entry) => entry.response.agent === 'organic' && !entry.lastAgent && !entry.selection,
);
const FOLLOW_UP = DECISIONS.find((entry) => entry.lastAgent === 'jaina');
const POINTED = DECISIONS.find((entry) => entry.selection && entry.response.agent === 'jaina');

// ---- HTTP: the recorded router -----------------------------------------------------------------
type RouteSent = { text: string; lastAgent?: string; selection?: LiveSelection };
const routeSent: RouteSent[] = [];
const routeMode: { refuse: boolean } = { refuse: false };
mock.module('@/lib/api/http', () => ({
  request: async ({ path, body }: { path: string; body?: RouteSent }) => {
    if (path !== '/api/live/route' || !body) throw new Error(`unexpected ${path}`);
    routeSent.push(body);
    if (routeMode.refuse) {
      throw new ApiError('Live is not enabled for this brand yet.', 403, 'live_not_enabled', {
        error: 'live_not_enabled',
      } as never);
    }
    if (body.text === '¿Cómo vamos?') return ASK;
    const hit = decisionFor(body.text, body.lastAgent);
    if (!hit) throw new Error(`no recorded decision for "${body.text}"`);
    return hit.response;
  },
}));

// ---- Agents: their own clients, stubbed at the hook --------------------------------------------
type JainaSent = {
  query: string;
  displayText?: string;
  sessionId?: string;
  adAccountId: string;
  live?: unknown;
};
const jainaSent: JainaSent[] = [];
type UiMessage = { id: string; role: 'user' | 'assistant'; parts: Array<Record<string, unknown>> };
mock.module('@/hooks/useJainaChat', () => ({
  useJainaChat: ({ sessionId }: { sessionId: string }) => {
    const [messages, setMessages] = useState<UiMessage[]>([]);
    const sendTurn = useCallback(
      (input: JainaSent) => {
        jainaSent.push({ ...input, sessionId: input.sessionId ?? sessionId });
        const n = jainaSent.length;
        setMessages((current) => [
          ...current,
          {
            id: `u${n}`,
            role: 'user',
            parts: [{ type: 'text', text: input.displayText ?? input.query }],
          },
          {
            id: `a${n}`,
            role: 'assistant',
            parts: [
              { type: 'tool-get_campaigns', state: 'output-available' },
              { type: 'text', text: `Jaina responde #${n}` },
            ],
          },
        ]);
        return Promise.resolve();
      },
      [sessionId],
    );
    return { messages, status: 'ready', error: undefined, sendTurn, setMessages };
  },
}));

type OrganicSent = { brandId: string; sessionId: string; messages: Array<{ content: string }> };
const organicSent: OrganicSent[] = [];
mock.module('@/hooks/useOrganicAgentStream', () => ({
  useOrganicAgentStream: (dispatch: Dispatch<unknown>) => ({
    start: async (input: OrganicSent) => {
      organicSent.push(input);
      dispatch({
        type: 'STREAM_TOOL_CALL',
        event: { toolCallId: `t${organicSent.length}`, toolName: 'getTopPosts', args: {} },
      });
      dispatch({
        type: 'STREAM_DELTA',
        delta: `El agente orgánico responde #${organicSent.length}`,
      });
      dispatch({ type: 'STREAM_COMPLETE' });
      return {};
    },
    detach: () => undefined,
    isStreaming: false,
  }),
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
  routeSent.length = 0;
  jainaSent.length = 0;
  organicSent.length = 0;
  routeMode.refuse = false;
});

function renderChat(props: Partial<ComposerModule.LiveChatProps> = {}, locale = 'es') {
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
        <Composer.LiveChat
          brandId={BRAND}
          brandName="Brand A"
          userId="user-1"
          adAccountId="act_100000000000001"
          {...props}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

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

const turns = () => screen.getAllByTestId('live-chat-turn');
const sessionOf = () => screen.getByTestId('live-chat').getAttribute('data-session-id');

describe('LiveChat', () => {
  it('has recorded decisions for both agents, a follow-up and a pointed question', () => {
    expect(DECISIONS.length).toBeGreaterThanOrEqual(24);
    expect(PAID && ORGANIC && FOLLOW_UP && POINTED).toBeTruthy();
  });

  it('sends a paid and an organic question to the right agent in ONE session, without the user choosing', async () => {
    renderChat();
    const session = sessionOf();
    expect(session).toBeTruthy();

    await askText(PAID?.text ?? '');
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    expect(routeSent[0]).toEqual({ brandId: BRAND, text: PAID?.text, locale: 'es' } as never);
    expect(jainaSent[0]?.sessionId).toBe(session ?? '');
    expect(jainaSent[0]?.adAccountId).toBe('act_100000000000001');

    await askText(ORGANIC?.text ?? '');
    await waitFor(() => expect(organicSent).toHaveLength(1));
    // The organic question is routed knowing Jaina answered last — and still goes organic.
    expect(routeSent[1]?.lastAgent).toBe('jaina');
    expect(organicSent[0]?.sessionId).toBe(session ?? '');
    expect(organicSent[0]?.brandId).toBe(BRAND);

    const [paid, organic] = turns();
    expect(
      within(paid as HTMLElement)
        .getByTestId('live-chat-agent-chip')
        .getAttribute('data-agent'),
    ).toBe('jaina');
    // An answer that put no module on the canvas is printed whole, with no receipt over it.
    const paidAnswer = within(paid as HTMLElement).getByTestId('live-chat-answer');
    expect(paidAnswer.textContent).toContain('Jaina responde #1');
    expect(within(paid as HTMLElement).queryByTestId('live-chat-jaina-receipt')).toBeNull();
    expect(
      within(organic as HTMLElement)
        .getByTestId('live-chat-agent-chip')
        .getAttribute('data-agent'),
    ).toBe('organic');
    expect(within(organic as HTMLElement).getByTestId('live-chat-answer').textContent).toContain(
      'El agente orgánico responde #1',
    );
    // What the agent read folds into one line once it answered, and opens again on a click.
    const steps = within(organic as HTMLElement).getByTestId('live-chat-steps-toggle');
    expect(steps.textContent).toBe('Leyó 1 fuente');
    fireEvent.click(steps);
    expect(within(organic as HTMLElement).getByTestId('live-chat-step').textContent).toBe(
      'Leyó publicaciones',
    );

    const links = screen
      .getAllByTestId('live-chat-open-full')
      .map((link) => link.getAttribute('href'));
    // Jaina's answer reads whole inside Live; only the Organic agent's own page is a link out.
    expect(links).toEqual([`/organic?tab=agent&sessionId=${session}`]);
  });

  it("routes a follow-up with the previous agent and answers it as that agent's next turn", async () => {
    renderChat();
    await askText(PAID?.text ?? '');
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    await askText(FOLLOW_UP?.text ?? '');
    await waitFor(() => expect(jainaSent).toHaveLength(2));
    expect(routeSent[1]?.lastAgent).toBe('jaina');
    const second = turns()[1] as HTMLElement;
    expect(within(second).getByTestId('live-chat-answer').getAttribute('data-agent')).toBe('jaina');
    expect(second.textContent).toContain('Jaina responde #2');
  });

  it("shows the router's reason on the chip and switches the question to the other agent", async () => {
    renderChat();
    await askText(PAID?.text ?? '');
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-chat-agent-chip'));
    });
    const why = await screen.findByTestId('live-chat-agent-why');
    expect(why.textContent).toContain(PAID?.response.why.es ?? '');
    await act(async () => {
      fireEvent.click(within(why).getByTestId('live-chat-switch'));
    });
    await waitFor(() => expect(organicSent).toHaveLength(1));
    expect(organicSent[0]?.messages[0]?.content).toBe(PAID?.text);
    const switched = turns()[1] as HTMLElement;
    expect(within(switched).getByTestId('live-chat-agent-chip').getAttribute('data-agent')).toBe(
      'organic',
    );
  });

  it('asks with two chips when the router cannot tell, and sends to the one picked', async () => {
    renderChat();
    await askText('¿Cómo vamos?');
    const ask = await screen.findByTestId('live-chat-ask');
    expect(ask.textContent).toContain(ASK.why.es);
    const chips = within(ask).getAllByTestId('live-chat-pick');
    expect(chips.map((chip) => chip.getAttribute('data-agent'))).toEqual(['jaina', 'organic']);
    await act(async () => {
      fireEvent.click(chips[1] as HTMLElement);
    });
    await waitFor(() => expect(organicSent).toHaveLength(1));
    expect(jainaSent).toHaveLength(0);
  });

  it('turns a "point and ask" event into a routed turn carrying the selection', async () => {
    renderChat();
    const selection = POINTED?.selection as LiveSelection;
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(Composer.LIVE_ASK_EVENT, { detail: { selection, text: POINTED?.text } }),
      );
    });
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    expect(routeSent[0]?.selection?.type).toBe(selection.type);
    expect(jainaSent[0]?.query).toBe(
      `${POINTED?.text}\n\n${describeLiveSelection(selection, 'es')}`,
    );
    expect(jainaSent[0]?.displayText).toBe(POINTED?.text);
    expect(screen.getByTestId('live-chat-selection').textContent).toContain(selection.title);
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

  it('lets the person pick when Live is not enabled for the brand', async () => {
    routeMode.refuse = true;
    renderChat();
    await askText(PAID?.text ?? '');
    const ask = await screen.findByTestId('live-chat-ask');
    expect(screen.getByTestId('live-chat-panel').textContent).toContain(
      'Live todavía no está activo para esta marca.',
    );
    expect(within(ask).getAllByTestId('live-chat-pick')).toHaveLength(2);
  });

  it('says so instead of sending a paid turn when no ad account is picked', async () => {
    renderChat({ adAccountId: null });
    await askText(PAID?.text ?? '');
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Elige una cuenta publicitaria'),
    );
    expect(jainaSent).toHaveLength(0);
  });

  it('"Empezar de cero" starts a fresh unified session and asks the shell to clear the canvas', async () => {
    let cleared = 0;
    renderChat({ onStartFresh: () => (cleared += 1) });
    const first = sessionOf();
    await askText(ORGANIC?.text ?? '');
    await waitFor(() => expect(organicSent).toHaveLength(1));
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
      'Ask about paid or organic — Live picks who answers',
    );
    expect(screen.getByTestId('live-chat-new').textContent).toBe('Start fresh');
  });

  it('draws the pointed-at module beside the answer, from the canvas the page holds', async () => {
    const selection = POINTED?.selection as LiveSelection;
    const drawable = RECORDED.find(
      (entry) => entry.type === 'paid-cheapest-placements' && entry.envelope.status === 'ready',
    ) as RecordedEntry;
    const pointed = moduleOf(drawable, { id: selection.moduleId });
    renderChat({
      canvasAt: () => ({
        canvas: { ...nowOf(pointed), moduleIds: [pointed.id] },
        modules: [pointed],
      }),
    });
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(Composer.LIVE_ASK_EVENT, { detail: { selection, text: POINTED?.text } }),
      );
    });
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    const figure = await screen.findByTestId('live-chat-pointed-figure');
    expect(figure.getAttribute('data-module-id')).toBe(pointed.id);
  });

  it('turns a Jaina answer into a line of it and a receipt: the modules it placed as chips', async () => {
    const base = moduleOf(RECORDED[0] as RecordedEntry);
    const canvas = (modules: LiveModule[]): LiveNowResponse => ({
      canvas: { ...nowOf(base), moduleIds: modules.map((module) => module.id) },
      modules,
    });
    let held = canvas([]);
    const view = renderChat({ canvasAt: () => held });
    const session = sessionOf() ?? '';
    await askText(PAID?.text ?? '');
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    expect(jainaSent[0]?.live).toEqual({ canvasId: null, locale: 'es' });

    // The turn's answer lands on the canvas: one module of this session, one of another session.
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
    view.rerender(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
          <Composer.LiveChat
            brandId={BRAND}
            brandName="Brand A"
            userId="user-1"
            adAccountId="act_100000000000001"
            canvasAt={() => held}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    // One line over the conclusion: what it built, and a way to the module.
    const receipt = screen.getByTestId('live-chat-jaina-receipt');
    expect(receipt.textContent).toContain('Jaina armó 1 módulo en el lienzo');
    expect(screen.getByTestId('live-chat-jaina-text').textContent).toBe('Jaina responde #1');
    const answer = screen.getByTestId('live-chat-answer');
    expect(
      answer.compareDocumentPosition(screen.getByTestId('live-chat-jaina-text')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      receipt.compareDocumentPosition(screen.getByTestId('live-chat-jaina-text')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const open = within(receipt).getByTestId('live-chat-receipt-open');
    expect(open.getAttribute('data-module-id')).toBe(placed.id);
    const chips = [open];

    // The line brings its first module into view and rings it, scrolling only the canvas (the box
    // that scrolls around it), never the page's clipped frame (scrollIntoView moved both).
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
      fireEvent.click(chips[0] as HTMLElement);
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(scrolled).toBe(1);
    expect(target.hasAttribute('data-live-flash')).toBe(true);
    scroller.remove();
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
    await askText(PAID?.text ?? '');
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    const placed = {
      ...base,
      id: '00000000-0000-4000-8000-0000000000b1',
      sessionRef: { agent: 'jaina' as const, sessionId: sessionOf() ?? '' },
    };
    held = { canvas: { ...before.canvas, moduleIds: [placed.id] }, modules: [placed] };
    view.rerender(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
          <Composer.LiveChat
            brandId={BRAND}
            brandName="Brand A"
            userId="user-1"
            adAccountId="act_100000000000001"
            {...props}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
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

  it('sends the answer of a locked canvas to Now, and says so', async () => {
    renderChat({ viewed: { canvasId: '00000000-0000-4000-8000-0000000000c1', locked: true } });
    await askText(PAID?.text ?? '');
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    expect(jainaSent[0]?.live).toEqual({
      canvasId: '00000000-0000-4000-8000-0000000000c1',
      locale: 'es',
    });
  });

  it("puts a conversation back after a reload, from the agents' own history", async () => {
    const realFetch = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return new Response(
        JSON.stringify({
          sessions: [],
          uiMessages: [
            { id: 'u', role: 'user', parts: [{ type: 'text', text: '¿Cuánto gastamos ayer?' }] },
            { id: 'a', role: 'assistant', parts: [{ type: 'text', text: 'Gastamos 1,200 MXN.' }] },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;
    try {
      renderChat({ sessionId: 'session-held-1' });
      const turn = await screen.findByTestId('live-chat-turn');
      expect(turn.textContent).toContain('¿Cuánto gastamos ayer?');
      expect(within(turn).getByTestId('live-chat-jaina-text').textContent).toBe(
        'Gastamos 1,200 MXN.',
      );
      expect(asked[0]).toContain('sessionId=session-held-1');
      expect(within(turn).queryByTestId('live-chat-turn-undo')).toBeNull();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('prints a Jaina answer that touched nothing whole, with no receipt and no Undo', async () => {
    renderChat();
    await askText(PAID?.text ?? '');
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    expect(screen.queryByTestId('live-chat-jaina-receipt')).toBeNull();
    expect(screen.queryByTestId('live-chat-turn-undo')).toBeNull();
    expect(screen.getByTestId('live-chat-jaina-text').textContent).toBe('Jaina responde #1');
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

  it('"Ask Jaina" attaches the ad above the composer, and the turn sends it to Jaina as fields, never as the image', async () => {
    const opened: boolean[] = [];
    renderChat({ open: false, onOpenChange: (next) => opened.push(next) });
    await sendReference(competitorAd);
    expect(opened).toContain(true);
    const chip = screen.getByTestId('live-chat-reference');
    expect(chip.textContent).toContain('Competitor A · 45 días');

    // The router cannot tell from the words alone; an attached ad goes to Jaina.
    await askText('¿Cómo vamos?');
    await waitFor(() => expect(jainaSent).toHaveLength(1));
    expect(jainaSent[0]?.displayText).toBe('¿Cómo vamos?');
    expect(jainaSent[0]?.query).toContain('competitor_ad_id: lib-1');
    expect(jainaSent[0]?.query).toContain('hook: "Try it free"');
    expect(jainaSent[0]?.query).not.toContain('thumb.jpg');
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
    expect(routeSent[0]?.text).toBe(
      '¿Por qué funciona este anuncio y cómo hacemos nuestra versión de su ángulo?',
    );
  });

  it('hydrates the server HTML without a mismatch, then names the session it will send in', async () => {
    // The session id is minted per render tree (randomUUID): the server's and the browser's differ,
    // so the id is written only once hydration settles (the bench saw the mismatch on the page).
    const { renderToString } = await import('react-dom/server');
    const { hydrateRoot } = await import('react-dom/client');
    const tree = (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
          <Composer.LiveChat
            brandId={BRAND}
            brandName="Brand A"
            userId="user-1"
            adAccountId="act_100000000000001"
          />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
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

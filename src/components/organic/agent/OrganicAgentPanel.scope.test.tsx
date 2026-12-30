import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { JAINA_TURN_STREAM_PATH, organicAccountScopeSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useReducer } from 'react';
import {
  resetAccountScopeStore,
  useOrganicAccountScope,
} from '@/components/organic/hooks/useOrganicAccountScope';
import { useOrganicAgentStream } from '@/hooks/useOrganicAgentStream';
import { englishMessages } from '@/i18n/__tests__/render';
import { type PublishAccount, publishAccountsKey } from '@/lib/organic/publishTargets';
import type { OrganicCalendarDraft } from '../primitives/types';
import { CreativeProposalCard } from '../proposals/CreativeProposalCard';
import packet from '../proposals/creativeProposal.messages.json';
import { proposalFixture } from '../proposals/proposalFixture';
import { OrganicAccountScopeControls } from './OrganicAccountScope';
import { organicDraftToMentionSuggestion } from './OrganicAgentPanel';
import { initialPanelState, panelReducer } from './useOrganicAgentReducer';

// The panel's account path end to end, minus the 2,000-line panel shell: the same hook, the same
// composer controls and the same stream sender the panel wires together (`accountScope:
// accountScope.request` on every send, through Jaina), driven through the real popovers, with
// the turn's POST captured at fetch: `bodies` holds the studio fields Jaina passes to the organic
// side (`context.organic`). The proposal card on the same brand reads the same saved choice.

const account = (
  id: string,
  platform: PublishAccount['platform'],
  handle: string,
  overrides: Partial<PublishAccount> = {},
): PublishAccount => ({
  id,
  platform,
  handle,
  displayName: handle.toUpperCase(),
  avatarUrl: null,
  needsReauth: false,
  isDefault: false,
  ...overrides,
});

const BRAND_A = [
  account('ig-account-1', 'instagram', 'studio', { isDefault: true }),
  account('ig-research', 'instagram', 'studio.lab'),
  account('fb-expired', 'facebook', 'studio.fb', { needsReauth: true }),
];
const BRAND_B = [account('ig-bravo', 'instagram', 'bravo')];
const PAGE_IDS = { instagram: 'ig-account-1' };

let bodies: Record<string, unknown>[] = [];
let requests: string[] = [];
const realFetch = globalThis.fetch;

function streamResponse(): Response {
  const chunks = [
    { type: 'data-jaina-route', id: 'route', data: { legs: ['organic'] } },
    {
      type: 'data-jaina-organic',
      id: 'organic:evt_0',
      data: { type: 'agent.chat_started', data: { runId: `run_${bodies.length}` }, seq: 0 },
    },
    { type: 'finish', messageMetadata: { status: 'completed' } },
  ].map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`);
  return new Response(chunks.join(''), { status: 200 });
}

beforeEach(() => {
  window.localStorage.clear();
  resetAccountScopeStore();
  bodies = [];
  requests = [];
  globalThis.fetch = (async (requested: RequestInfo | URL, init?: RequestInit) => {
    if (!String(requested).endsWith(JAINA_TURN_STREAM_PATH)) throw new Error(`unexpected ${requested}`);
    const body = String(init?.body);
    requests.push(body);
    const turn = JSON.parse(body) as { context: { organic: Record<string, unknown> } };
    bodies.push(turn.context.organic);
    return streamResponse();
  }) as typeof fetch;
});
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

function Composer({ brandId }: { brandId: string }) {
  const [, dispatch] = useReducer(panelReducer, undefined, initialPanelState);
  const scope = useOrganicAccountScope(brandId, PAGE_IDS);
  const { start } = useOrganicAgentStream(dispatch, { via: 'jaina' });
  return (
    <div>
      <OrganicAccountScopeControls scope={scope} />
      <button
        type="button"
        onClick={() =>
          void start({
            brandId,
            sessionId: `session-${brandId}`,
            messages: [{ id: `m${bodies.length}`, role: 'user', content: 'Plan my week' }],
            accountScope: scope.request,
          })
        }
      >
        Send
      </button>
    </div>
  );
}

function renderComposer(brandId = 'brand', withCard = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(publishAccountsKey('brand'), { accounts: BRAND_A });
  client.setQueryData(publishAccountsKey('brand-b'), { accounts: BRAND_B });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="en"
        timeZone="UTC"
        messages={{ ...englishMessages, studio: { ...packet.en, ...englishMessages.studio } }}
        onError={(error) => {
          throw error;
        }}
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const ui = (id: string) => (
    <>
      <Composer brandId={id} />
      {withCard ? (
        <CreativeProposalCard
          brandId={id}
          proposal={proposalFixture({ status: 'placed' })}
          busy={false}
          onRevise={() => {}}
          onDecision={() => {}}
          onFocus={() => {}}
        />
      ) : null}
    </>
  );
  const view = render(ui(brandId), { wrapper });
  return { ...view, switchBrand: (id: string) => view.rerender(ui(id)) };
}

const postTo = () => screen.getByRole('button', { name: /^Post to:/ });
const context = () => screen.getByRole('button', { name: /^Context, analysis only:/ });

/** Choose an account the way a tap does: press, then click. */
function choose(groupName: string, option: RegExp) {
  const group = screen.getByRole('radiogroup', { name: groupName });
  const radio = within(group).getByRole('radio', { name: option });
  fireEvent.pointerDown(radio);
  fireEvent.click(radio);
}

/** Send, and wait for the POST: the turn reads the session token before it goes out. */
async function send() {
  const sent = bodies.length;
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    for (let waited = 0; bodies.length === sent && waited < 2_000; waited += 10) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  });
}

describe('Organic account scope, composer to POST body', () => {
  it('sends postingAccountIds {} and seeded research when no destination was chosen', async () => {
    renderComposer();
    expect(postTo().getAttribute('aria-label')).toContain('Choose where to post');
    expect(postTo().dataset.issue).toBe('missing');
    await send();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]?.postingAccountIds).toEqual({});
    expect(bodies[0]?.platformAccountIds).toEqual({ instagram: 'ig-account-1' });
  });

  it('sends DISTINCT research and posting accounts on the same network, as both keys', async () => {
    renderComposer();
    fireEvent.click(postTo());
    choose('Instagram posts go to', /@studio$/);
    fireEvent.click(context());
    choose('Instagram account to analyze', /@studio\.lab/);
    await send();

    const body = bodies[0] ?? {};
    expect(body.platformAccountIds).toEqual({ instagram: 'ig-research' });
    expect(body.postingAccountIds).toEqual({ instagram: 'ig-account-1' });
    expect(body.accountLabels).toEqual({
      'ig-research': '@studio.lab · Instagram',
      'ig-account-1': '@studio · Instagram',
    });
    expect(
      organicAccountScopeSchema.safeParse({
        platformAccountIds: body.platformAccountIds,
        postingAccountIds: body.postingAccountIds,
        accountLabels: body.accountLabels,
      }).success,
    ).toBe(true);
  });

  it('shows handles and states, never an id, and names the choice for hover and screen readers', () => {
    const { container } = renderComposer();
    fireEvent.click(postTo());
    choose('Instagram posts go to', /@studio$/);
    expect(postTo().getAttribute('aria-label')).toBe('Post to: Instagram @studio');
    expect(postTo().getAttribute('title')).toBe('Instagram @studio');
    expect(postTo().textContent).toContain('@studio');
    expect(context().getAttribute('title')).toBe('Instagram @studio');
    expect(container.textContent).not.toContain('ig-account-1');
    expect(container.textContent).not.toContain('ig-research');
  });

  it('never lets an account that needs reconnecting be a destination', () => {
    renderComposer();
    fireEvent.click(postTo());
    const group = screen.getByRole('radiogroup', { name: 'Facebook posts go to' });
    const expired = within(group).getByRole('radio', { name: /@studio\.fb/ });
    expect(expired.getAttribute('aria-disabled') ?? expired.getAttribute('data-disabled')).not.toBe(
      null,
    );
    expect(screen.getByRole('link', { name: 'Reconnect @studio.fb' })).toBeTruthy();
  });

  it('clears the destination on a brand switch and restores each brand’s own choice', async () => {
    const view = renderComposer();
    fireEvent.click(postTo());
    choose('Instagram posts go to', /@studio$/);
    await send();
    expect(bodies[0]?.postingAccountIds).toEqual({ instagram: 'ig-account-1' });

    view.switchBrand('brand-b');
    expect(postTo().dataset.issue).toBe('missing');
    await send();
    expect(bodies[1]?.postingAccountIds).toEqual({});
    expect(requests[1]).not.toContain('ig-account-1');

    view.switchBrand('brand');
    await send();
    expect(bodies[2]?.postingAccountIds).toEqual({ instagram: 'ig-account-1' });
  });

  it('a changed destination locks the open approval instead of retargeting it', () => {
    const { container } = renderComposer('brand', true);
    const schedule = () => container.querySelector('[data-action="schedule"]') as HTMLButtonElement;
    expect(schedule().disabled).toBe(true);

    fireEvent.click(postTo());
    choose('Instagram posts go to', /@studio$/);
    expect(schedule().disabled).toBe(false);

    choose('Instagram posts go to', /@studio\.lab/);
    expect(schedule().disabled).toBe(true);
    expect(container.querySelector('[data-field="slot-account"]')?.textContent).toContain(
      '@studio',
    );
    expect(container.querySelector('[data-field="slot-issue"]')?.textContent).toContain(
      '“Post to” for Instagram is now @studio.lab',
    );
  });
});

describe('organicDraftToMentionSuggestion', () => {
  it('uses the persisted draft id and carries its schedule and copy context', () => {
    const suggestion = organicDraftToMentionSuggestion(
      {
        id: 'local-client-key',
        backendDraftId: 'persisted-row-id',
        title: 'Launch teaser',
        summary: 'Product launch',
        timeLabel: '9:00 AM',
        dateLabel: 'Sep 1',
        status: 'scheduled',
        platforms: ['tiktok'],
        format: 'video',
        objective: 'Awareness',
        captionPreview: 'A short launch teaser',
        tags: [],
        mediaCount: 0,
      } satisfies OrganicCalendarDraft,
      { dayId: '2026-09-01', dateLabel: 'Tue, Sep 1', isSelected: true },
    );

    expect(suggestion.reference).toMatchObject({
      id: 'persisted-row-id',
      type: 'draft',
      label: 'Launch teaser',
      metadata: {
        draftId: 'persisted-row-id',
        backendDraftId: 'persisted-row-id',
        status: 'scheduled',
        dayId: '2026-09-01',
        dateLabel: 'Tue, Sep 1',
        timeLabel: '9:00 AM',
        platforms: ['tiktok'],
        captionPreview: 'A short launch teaser',
        format: 'video',
        isSelected: true,
      },
    });
  });
});

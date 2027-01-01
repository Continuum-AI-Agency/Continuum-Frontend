import { afterAll, afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { OrganicPerformanceSignal } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { OpenPlannerDraftProvider } from '@/components/organic/openPlannerDraft';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import type { AgentMentionSuggestion } from '@/lib/agent-references';
import en from '../../../../../messages/organic/en.json';
import es from '../../../../../messages/organic/es.json';
import pt from '../../../../../messages/organic/pt-BR.json';
import { monitorStorageKey } from './monitorPreferences';
import packet from './OrganicMonitor.messages.json';

type Request = { platform: string; scope: string };
let failing = false;
const fetchOrganicAnalytics = mock(async ({ platform, scope }: Request) => {
  if (failing) throw new Error('down');
  return {
    platform,
    accountId: 'x',
    range: { preset: 'last_7d', since: '2026-12-15', until: '2026-12-21' },
    metrics: {},
    ...(scope === 'kpis'
      ? { comparison: { views: { current: 600, previous: 1000, percentageChange: -40 } } }
      : { posts: [] }),
  };
});
mock.module('@/lib/api/organicAnalytics.client', () => ({ fetchOrganicAnalytics }));
mock.module('@/lib/organic/generationSummaries', () => ({
  useGenerationSummaries: () => ({ summaries: [] }),
}));
mock.module('next/navigation', () => ({ useRouter: () => ({ push: mock() }) }));
const { useCalendarStore } = await import('@/lib/organic/store');
const { prefetchMetricsDashboard, clearPrefetchCache } = await import(
  '@/lib/prefetch/organic-metrics-cache'
);
const { OrganicMonitor } = await import('./OrganicMonitor');
afterAll(() => mock.restore());

const CATALOGS = { en, es, 'pt-BR': pt };
const failed = {
  id: 'd1',
  backendDraftId: 'srv-1',
  title: 'Winter roast',
  summary: '',
  timeLabel: '',
  dateLabel: '',
  status: 'failed',
  platforms: ['instagram'],
  format: 'post',
  objective: '',
  captionPreview: 'Winter roast is back',
  tags: [],
  mediaCount: 0,
} satisfies OrganicCalendarDraft;

const onPrepare = mock((_text: string, _references?: AgentMentionSuggestion[]) => {});
const openDraft = mock();

function show(
  options: {
    locale?: keyof typeof CATALOGS;
    sessionId?: string;
    disabled?: boolean;
    signals?: OrganicPerformanceSignal[];
  } = {},
) {
  const { locale = 'en', sessionId = 's1', disabled = false } = options;
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider
        locale={locale}
        timeZone="UTC"
        messages={{ organic: { ...CATALOGS[locale], ...packet[locale] } }}
        onError={(error) => {
          throw error;
        }}
      >
        <OpenPlannerDraftProvider value={openDraft}>
          <OrganicMonitor
            brandId="b1"
            userId="u1"
            sessionId={sessionId}
            accounts={{ instagram: 'ig', x: 'x1' }}
            signals={options.signals}
            trends={[]}
            onPrepare={onPrepare}
            disabled={disabled}
          />
        </OpenPlannerDraftProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const openMonitor = (name = /Worth a look/) =>
  fireEvent.click(screen.getByRole('button', { name }));
const failedRow = () => screen.queryByRole('listitem', { name: '“Winter roast” failed' });
const press = (row: HTMLElement | null, name: string) =>
  fireEvent.click(within(row as HTMLElement).getByRole('button', { name }));

beforeEach(() => {
  window.localStorage.clear();
  failing = false;
  for (const spy of [fetchOrganicAnalytics, onPrepare, openDraft]) spy.mockClear();
  const state = useCalendarStore.getState();
  useCalendarStore.setState({
    days: [],
    backlogDrafts: [],
    accountContext: { ...state.accountContext, brandId: 'b1', timeZone: 'UTC' },
  });
  const today = new Date().toISOString().slice(0, 10);
  useCalendarStore.getState().addDraft(today, failed);
});
afterEach(() => {
  cleanup();
  clearPrefetchCache();
});

describe('OrganicMonitor', () => {
  it('counts local findings closed and reads analytics once opened, never X', async () => {
    show();
    expect(screen.getByRole('button', { name: /Worth a look \(\d\)/ })).toBeTruthy();
    expect(fetchOrganicAnalytics).not.toHaveBeenCalled();
    openMonitor();
    await screen.findByText(/views down 40% \(600 from 1,000\)/);
    expect(
      fetchOrganicAnalytics.mock.calls.map(([call]) => `${call.platform}:${call.scope}`).sort(),
    ).toEqual(['instagram:kpis', 'instagram:posts']);
    expect(screen.getByText(/isn't checked here/)).toBeTruthy();
  });

  it('counts cached results while closed without starting any analytics requests', async () => {
    useCalendarStore.setState({ days: [] });
    prefetchMetricsDashboard({ brandId: 'b1', platform: 'instagram', integrationAccountId: 'ig' });
    fetchOrganicAnalytics.mockClear();
    show();
    await screen.findByRole('button', { name: 'Worth a look (1)' });
    expect(fetchOrganicAnalytics).not.toHaveBeenCalled();
    openMonitor();
    press(screen.getByRole('listitem', { name: /Instagram is down/ }), 'Investigate drop');
    expect(onPrepare.mock.calls[0]?.[0]).toContain('views down 40%');
    expect(fetchOrganicAnalytics.mock.calls.map(([call]) => call.scope)).toEqual(['posts']);
  });

  it('prepares a response or variations with evidence from cached brand signals', () => {
    useCalendarStore.setState({ days: [] });
    show({
      signals: [
        { kind: 'competitor', label: 'Orchard', posts: 10, outliers: 3, lift: 2.5 },
        {
          kind: 'outcome',
          platform: 'instagram',
          postId: 'hit',
          date: '2026-12-14',
          label: 'Launch',
          interactions: 450,
          median: 100,
        },
      ],
    });
    expect(screen.getByRole('button', { name: 'Worth a look (2)' })).toBeTruthy();
    expect(fetchOrganicAnalytics).not.toHaveBeenCalled();
    openMonitor();
    fireEvent.click(screen.getByRole('button', { name: 'Suggest response' }));
    expect(onPrepare.mock.calls[0]?.[0]).toContain('3 of 10 posts');
    fireEvent.click(screen.getByRole('button', { name: 'Prepare variations' }));
    const [brief, refs] = onPrepare.mock.calls[1] ?? [];
    expect(brief).toContain('next week');
    expect(brief).toContain('450 interactions');
    expect(refs?.[0]?.key).toBe('organic_post:hit');
    press(screen.getByRole('listitem', { name: /Orchard/ }), 'Dismiss');
    expect(screen.queryByText(/Orchard/)).toBeNull();
  });

  it('prepares a request with its evidence and reference, and opens the draft', () => {
    show();
    openMonitor();
    press(failedRow(), 'Act');
    const [text, references] = onPrepare.mock.calls[0] ?? [];
    expect(text).toContain('The last attempt to create it failed.');
    expect(references?.map((item) => item.key)).toEqual(['draft:srv-1']);
    press(failedRow(), 'Open “Winter roast”');
    expect(openDraft).toHaveBeenCalledWith('srv-1');
  });

  it('keeps Act off while the composer is busy', () => {
    show({ disabled: true });
    openMonitor();
    const act = within(failedRow() as HTMLElement).getByRole('button', { name: 'Act' });
    expect(act.hasAttribute('disabled') || act.getAttribute('aria-disabled') === 'true').toBe(true);
  });

  it('dismisses in one conversation only', () => {
    show();
    openMonitor();
    press(failedRow(), 'Dismiss');
    expect(failedRow()).toBeNull();
    cleanup();
    show({ sessionId: 's2' });
    openMonitor();
    expect(failedRow()).not.toBeNull();
  });

  it('mutes across conversations and can be undone', () => {
    show();
    openMonitor();
    press(failedRow(), "Don't suggest again");
    cleanup();
    show({ sessionId: 's2' });
    openMonitor();
    expect(failedRow()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'What to watch' }));
    fireEvent.click(screen.getByRole('button', { name: /Allow suggestions about/ }));
    expect(failedRow()).not.toBeNull();
  });

  it('switches a watch off and remembers it', () => {
    show();
    openMonitor();
    fireEvent.click(screen.getByRole('button', { name: 'What to watch' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Failed work' }));
    expect(failedRow()).toBeNull();
    expect(window.localStorage.getItem(monitorStorageKey('u1', 'b1'))).toContain(
      '"off":["failed"]',
    );
  });

  it('names what it could not read, and does not judge another brand’s planner', async () => {
    failing = true;
    act(() => {
      const { accountContext } = useCalendarStore.getState();
      useCalendarStore.setState({ accountContext: { ...accountContext, brandId: 'other' } });
    });
    show();
    openMonitor();
    await waitFor(() =>
      expect(screen.getByText(/Couldn't read results for Instagram/)).toBeTruthy(),
    );
    expect(failedRow()).toBeNull();
    expect(screen.getByText(/planner isn't loaded/)).toBeTruthy();
  });

  it.each(['es', 'pt-BR'] as const)('renders in %s', async (locale) => {
    show({ locale });
    openMonitor(new RegExp(packet[locale].monitorTitle));
    // Spanish writes numbers the Mexican way (owner 2026-12-29), Portuguese the Brazilian way.
    const previous = locale === 'es' ? /1,000/ : /1\.000/;
    await waitFor(() => expect(screen.getByText(previous)).toBeTruthy());
  });

  it('has the same keys in every locale', () => {
    const keys = Object.keys(packet.en);
    expect(Object.keys(packet.es)).toEqual(keys);
    expect(Object.keys(packet['pt-BR'])).toEqual(keys);
  });
});

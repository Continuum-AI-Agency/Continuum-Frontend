import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { ImpersonationReasonDialog } from './ImpersonationReasonDialog';
import { ViewAsWorkspace } from './ViewAsWorkspace';
import type { EdgeInvoker, ViewAsWeek } from './viewAsClient';

const BRAND = '11111111-2222-4333-8444-555555555555';

const week = (start: string): ViewAsWeek => ({
  requestId: 'req-1',
  brand: { id: BRAND, name: 'Bench brand', timeZone: 'America/Bogota' },
  week: {
    start,
    endExclusive: '2026-12-21',
    days: [0, 1, 2, 3, 4, 5, 6].map((i) => `2026-12-${String(14 + i).padStart(2, '0')}`),
  },
  drafts: [
    {
      id: 'd1',
      day: '2026-12-15',
      scheduledAt: '2026-12-15T15:00:00Z',
      platform: 'instagram',
      status: 'scheduled',
      mediaStage: 'realized',
      title: 'Holiday launch',
      caption: 'Our new menu is here',
      hashtags: ['#menu'],
      media: [
        {
          kind: 'image',
          role: 'asset',
          url: 'https://signed.example.test/a.png',
          missing: false,
          external: false,
        },
        { kind: 'image', role: 'asset', url: null, missing: true, external: false },
        {
          kind: 'image',
          role: 'asset',
          url: 'https://tracker.example.test/pixel.gif',
          missing: false,
          external: true,
        },
      ],
    },
    {
      id: 'd2',
      day: null,
      scheduledAt: null,
      platform: null,
      status: 'draft',
      mediaStage: 'text_only',
      title: null,
      caption: '',
      hashtags: [],
      media: [],
    },
  ],
  truncated: false,
  mediaSigningFailedBuckets: [],
});

type Call = { name: string; body: Record<string, unknown> };

function fakeEdge(overrides: { viewAs?: () => { data: unknown; error: unknown } } = {}) {
  const calls: Call[] = [];
  const client: EdgeInvoker = {
    functions: {
      invoke: async (name, options) => {
        calls.push({ name, body: options.body });
        if (name === 'admin-workflow-library') {
          return {
            data: {
              brands: [{ id: BRAND, brand_name: 'Bench brand' }],
              pagination: { has_more: false },
            },
            error: null,
          };
        }
        if (name === 'admin-view-as') {
          return (
            overrides.viewAs?.() ?? {
              data: week(String(options.body.weekStart ?? '2026-12-14')),
              error: null,
            }
          );
        }
        throw new Error(`unexpected edge call ${name}`);
      },
    },
  };
  return { client, calls };
}

afterEach(cleanup);

async function pickBrandAndReason(reason: string) {
  fireEvent.click(await screen.findByRole('button', { name: /Bench brand/ }));
  fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: reason } });
}

describe('ViewAsWorkspace', () => {
  it('will not load a week until a brand and a non-blank reason are given', async () => {
    const { client, calls } = fakeEdge();
    render(<ViewAsWorkspace client={client} />);
    const load = screen.getByRole('button', { name: 'Load week' });
    expect((load as HTMLButtonElement).disabled).toBe(true);
    await pickBrandAndReason('   ');
    expect((load as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Ticket 9' } });
    await waitFor(() => expect((load as HTMLButtonElement).disabled).toBe(false));
    expect(calls.map((c) => c.name)).toEqual(['admin-workflow-library']);
  });

  it('sends the trimmed reason and renders the read-only week with images and missing media', async () => {
    const { client, calls } = fakeEdge();
    render(<ViewAsWorkspace client={client} />);
    await pickBrandAndReason('  Ticket 9  ');
    fireEvent.click(screen.getByRole('button', { name: 'Load week' }));

    const grid = await screen.findByTestId('view-as-week');
    expect(calls.at(-1)).toEqual({
      name: 'admin-view-as',
      body: { brandId: BRAND, reason: 'Ticket 9' },
    });
    const card = within(grid).getByRole('article', { name: 'Holiday launch' });
    expect(within(card).getByText('Our new menu is here')).toBeTruthy();
    expect(within(card).getByText('instagram')).toBeTruthy();
    expect(within(card).getByText('Scheduled')).toBeTruthy();
    expect(within(card).getByRole('img', { name: 'Draft image 1' }).getAttribute('src')).toBe(
      'https://signed.example.test/a.png',
    );
    expect(within(card).getByTestId('view-as-media-missing')).toBeTruthy();
    // A customer-supplied external URL is a link, never an <img> the admin's browser would fetch.
    expect(within(card).getAllByRole('img')).toHaveLength(1);
    const external = within(card).getByTestId('view-as-media-external');
    expect(external.getAttribute('href')).toBe('https://tracker.example.test/pixel.gif');
    expect(external.textContent).toContain('tracker.example.test');
    expect(screen.getByText(/Unscheduled/)).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Untitled draft' })).toBeTruthy();
  });

  it('offers no write control: every edge call is a read, and the cards hold no buttons', async () => {
    const { client, calls } = fakeEdge();
    render(<ViewAsWorkspace client={client} />);
    await pickBrandAndReason('Ticket 9');
    fireEvent.click(screen.getByRole('button', { name: 'Load week' }));
    const grid = await screen.findByTestId('view-as-week');
    expect(within(grid).queryAllByRole('button')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => expect(calls.at(-1)?.body.weekStart).toBe('2026-12-21'));
    expect(new Set(calls.map((c) => c.name))).toEqual(
      new Set(['admin-workflow-library', 'admin-view-as']),
    );
  });

  it('shows the refusal as an alert instead of an empty week', async () => {
    const { client } = fakeEdge({
      viewAs: () => ({ data: null, error: new Error('Forbidden') }),
    });
    render(<ViewAsWorkspace client={client} />);
    await pickBrandAndReason('Ticket 9');
    fireEvent.click(screen.getByRole('button', { name: 'Load week' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not load the Planner week');
    expect(alert.textContent).toContain('Forbidden');
    expect(screen.queryByTestId('view-as-week')).toBeNull();
  });
});

describe('ImpersonationReasonDialog', () => {
  it('only confirms with a non-blank reason, and hands back the trimmed text', () => {
    const confirmed: string[] = [];
    render(
      <ImpersonationReasonDialog
        open
        onOpenChange={() => {}}
        targetEmail="customer@example.test"
        onConfirm={(reason) => confirmed.push(reason)}
      />,
    );
    const confirm = screen.getByRole('button', { name: 'Generate link' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: '  Ticket 9 ' } });
    fireEvent.click(confirm);
    expect(confirmed).toEqual(['Ticket 9']);
  });
});

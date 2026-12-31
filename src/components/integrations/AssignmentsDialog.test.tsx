import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { UserIntegrationAssetRow } from '@/lib/api/integrations';
import type { BrandIntegrationSummary } from '@/lib/integrations/brandProfile';

Object.assign(global.window, {
  SyntaxError: globalThis.SyntaxError,
  Error: globalThis.Error,
  TypeError: globalThis.TypeError,
});
global.getComputedStyle = global.window.getComputedStyle.bind(global.window);
global.requestAnimationFrame = (callback: FrameRequestCallback) =>
  window.setTimeout(() => callback(Date.now()), 0);
global.cancelAnimationFrame = (id: number) => window.clearTimeout(id);
global.MutationObserver = window.MutationObserver;
global.NodeFilter = window.NodeFilter;

// The replace-all assignment action deleted every link of the brand not on the dialog's list
// (also the links it never drew) and, through RLS, silently kept a teammate's link it reported
// removed (2026-12-30). The dialog must never call it; it sends its explicit change instead.
const replaceAllMock = mock(async (_brandProfileId: string, desiredAccountIds: string[]) => ({
  linked: desiredAccountIds.length,
}));
const refreshedBrands: string[] = [];

type Sent = { path: string; method?: string; body?: { add: string[]; remove: string[] } };
const sent: Sent[] = [];
let answer: (change: { add: string[]; remove: string[] }) => unknown = (change) => ({
  added: change.add,
  removed: change.remove,
  unchanged: [],
  refused: [],
});
mock.module('@/lib/api/http', () => {
  const request = async (options: Sent) => {
    sent.push(options);
    return answer(options.body ?? { add: [], remove: [] });
  };
  return { request, http: { request } };
});

const toasts: Array<{ title: string; description?: string; variant?: string }> = [];

let userAssets: UserIntegrationAssetRow[] = [];

mock.module('@/lib/api/integrations', () => ({
  useUserIntegrationAssets: () => ({
    data: userAssets,
    isLoading: false,
    refetch: mock(async () => ({ data: userAssets })),
  }),
  // The dialog background-resyncs Meta when it looks connected-but-empty (#154);
  // the mock module must expose the mutation hook it consumes.
  useResyncMeta: () => ({
    mutateAsync: mock(async () => ({ updated: [], failed: [] })),
  }),
}));

mock.module('@/app/[locale]/(post-auth)/settings/integrations/actions', () => ({
  applyBrandIntegrationAssignmentsAction: replaceAllMock,
  refreshBrandIntegrationsAction: async (brandId: string) => {
    refreshedBrands.push(brandId);
  },
}));

mock.module('next/navigation', () => ({
  useRouter: () => ({
    refresh: mock(() => undefined),
    push: mock(() => undefined),
    replace: mock(() => undefined),
  }),
}));

mock.module('@/components/ui/ToastProvider', () => ({
  useToast: () => ({
    show: (toast: { title: string; description?: string; variant?: string }) => {
      toasts.push(toast);
    },
  }),
}));

import { AssignmentsDialog } from './AssignmentsDialog';

const emptySummary = {} as BrandIntegrationSummary;

// Clicks the ROW, not the raw control. Base UI's checkbox is a button beside a hidden input, and
// under happy-dom a click on the button also activates the enclosing <label>, toggling twice.
// Real browsers skip label activation for interactive descendants; clicking the row label is both
// what a user does and immune to that gap.
function rowLabel(name: string): HTMLElement {
  const label = screen.getByText(name).closest('label');
  if (!label) throw new Error(`row label for "${name}" not found`);
  return label as HTMLElement;
}

function rowCheckbox(name: string): HTMLElement {
  const checkbox = rowLabel(name).querySelector('[role=checkbox]');
  if (!checkbox) throw new Error(`checkbox for "${name}" not found`);
  return checkbox as HTMLElement;
}

describe('AssignmentsDialog', () => {
  beforeEach(() => {
    cleanup();
    replaceAllMock.mockClear();
    sent.length = 0;
    toasts.length = 0;
    refreshedBrands.length = 0;
    answer = (change) => ({
      added: change.add,
      removed: change.remove,
      unchanged: [],
      refused: [],
    });
    userAssets = [
      {
        id: 'ig-account-1',
        integration_id: 'meta-integration-1',
        type: 'meta_instagram_account',
        name: 'Continuum Instagram',
        status: 'active',
        external_account_id: '17841400000000000',
        ad_account_id: null,
        role: null,
      },
    ];
  });

  it('renders standalone Meta Instagram accounts as assignable brand assets', async () => {
    render(
      <AssignmentsDialog
        open
        onOpenChange={mock(() => undefined)}
        brandProfileId="brand-1"
        summary={emptySummary}
        assignedIds={[]}
      />,
    );

    // Sections render directly (no accordion to expand). The standalone Meta
    // section carries the IG row and its explanatory subtitle.
    expect(screen.getByText('Continuum Instagram')).toBeTruthy();
    expect(screen.getByText('Not attached to a Meta ad account')).toBeTruthy();

    fireEvent.click(rowLabel('Continuum Instagram'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(sent).toEqual([
      {
        path: '/api/live/connections/assignments?brandId=brand-1',
        method: 'POST',
        body: { add: ['ig-account-1'], remove: [] },
        schema: expect.anything(),
      } as unknown as Sent,
    ]);
    expect(replaceAllMock).not.toHaveBeenCalled();
    expect(refreshedBrands).toEqual(['brand-1']);
    expect(toasts.map((toast) => toast.variant)).toEqual(['success']);
  });

  it('unchecking one account removes that link only; links the dialog never listed are not sent', async () => {
    render(
      <AssignmentsDialog
        open
        onOpenChange={mock(() => undefined)}
        brandProfileId="brand-1"
        summary={emptySummary}
        assignedIds={['ig-account-1', 'hidden-link-1', 'hidden-link-2']}
      />,
    );

    expect(rowCheckbox('Continuum Instagram').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(rowLabel('Continuum Instagram'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(sent.map((request) => request.body)).toEqual([{ add: [], remove: ['ig-account-1'] }]);
    expect(replaceAllMock).not.toHaveBeenCalled();
  });

  it('names the account and why it was not changed, never «Assignments updated»', async () => {
    answer = () => ({
      added: [],
      removed: [],
      unchanged: [],
      refused: [
        { integrationAccountId: 'ig-account-1', change: 'remove', code: 'has_scheduled_posts' },
      ],
    });
    render(
      <AssignmentsDialog
        open
        onOpenChange={mock(() => undefined)}
        brandProfileId="brand-1"
        summary={emptySummary}
        assignedIds={['ig-account-1']}
      />,
    );

    fireEvent.click(rowLabel('Continuum Instagram'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(toasts).toEqual([
      {
        title: "Some changes weren't saved",
        description:
          "Continuum Instagram wasn't removed: scheduled posts publish through it. Move them first.",
        variant: 'error',
      },
    ]);
  });

  it("shows an IG-only user's standalone account even when a teammate has tagged a Meta asset", async () => {
    // Alice connected only an Instagram account (no Meta ad account, no FB Page).
    // Bob tagged his Facebook page into the same brand. Both rows must appear in
    // the standalone Meta accounts section.
    userAssets = [
      {
        id: 'alice-ig-only',
        integration_id: 'meta-integration-alice',
        type: 'meta_instagram_account',
        name: 'Alice IG',
        status: 'active',
        external_account_id: '17841400000000111',
        ad_account_id: null,
        role: null,
      },
    ];

    const teammateSummary = {
      facebook: {
        accounts: [
          {
            assignmentId: 'assign-bob-page',
            integrationAccountId: 'bob-page',
            alias: null,
            name: "Bob's Page",
            externalAccountId: '1000000000000',
            status: 'active',
            linkedAt: null,
            providerIntegrationId: 'meta-integration-bob',
            type: 'meta_page',
            settings: null,
            ownerUserId: 'user-bob',
          },
        ],
      },
    } as unknown as import('@/lib/integrations/brandProfile').BrandIntegrationSummary;

    render(
      <AssignmentsDialog
        open
        onOpenChange={mock(() => undefined)}
        brandProfileId="brand-1"
        summary={teammateSummary}
        assignedIds={['bob-page']}
        members={[
          { id: 'user-bob', email: 'bob@example.com', role: 'admin' },
          { id: 'user-alice', email: 'alice@example.com', role: 'owner' },
        ]}
        currentUserId="user-alice"
      />,
    );

    expect(screen.getByText('Alice IG')).toBeTruthy();
    expect(screen.getByText("Bob's Page")).toBeTruthy();
  });

  it("renders teammate-owned rows with a 'Tagged by' caption and a disabled, checked checkbox", async () => {
    // Alice's own assets are unchanged from the default beforeEach. Bob has
    // tagged his Instagram account into the same brand — Alice sees it but
    // cannot edit it.
    const teammateSummary = {
      instagram: {
        accounts: [
          {
            assignmentId: 'assign-bob',
            integrationAccountId: 'bob-ig-account',
            alias: null,
            name: "Bob's IG",
            externalAccountId: '17841400000000999',
            status: 'active',
            linkedAt: null,
            providerIntegrationId: 'meta-integration-bob',
            type: 'meta_instagram_account',
            settings: null,
            ownerUserId: 'user-bob',
          },
        ],
      },
    } as unknown as import('@/lib/integrations/brandProfile').BrandIntegrationSummary;

    render(
      <AssignmentsDialog
        open
        onOpenChange={mock(() => undefined)}
        brandProfileId="brand-1"
        summary={teammateSummary}
        assignedIds={['bob-ig-account']}
        members={[
          { id: 'user-bob', email: 'bob@example.com', role: 'admin' },
          { id: 'user-alice', email: 'alice@example.com', role: 'owner' },
        ]}
        currentUserId="user-alice"
      />,
    );

    expect(screen.getByText("Bob's IG")).toBeTruthy();
    expect(screen.getByText(/Tagged by bob/)).toBeTruthy();

    const bobCheckbox = rowCheckbox("Bob's IG");
    expect(
      bobCheckbox.getAttribute('aria-disabled') === 'true' ||
        bobCheckbox.hasAttribute('disabled') ||
        bobCheckbox.getAttribute('data-disabled') !== null,
    ).toBe(true);
    expect(bobCheckbox.getAttribute('aria-checked')).toBe('true');
  });

  describe('an Instagram account reached through two Meta logins (Tienda Demo)', () => {
    const viaOldLogin: UserIntegrationAssetRow = {
      id: 'ig-old-login',
      integration_id: 'meta-login-old',
      type: 'meta_instagram_account',
      name: 'accesorios_nat77',
      status: 'active',
      external_account_id: '17841400000000077',
      ad_account_id: null,
      role: null,
      login_status: 'active',
      login_connected_at: '2026-10-01T00:00:00.000Z',
    };
    const viaNewLogin: UserIntegrationAssetRow = {
      ...viaOldLogin,
      id: 'ig-new-login',
      integration_id: 'meta-login-new',
      login_connected_at: '2026-12-01T00:00:00.000Z',
    };

    it('lists it once and links it through the newest live login', async () => {
      userAssets = [viaOldLogin, viaNewLogin];
      render(
        <AssignmentsDialog
          open
          onOpenChange={mock(() => undefined)}
          brandProfileId="brand-1"
          summary={emptySummary}
          assignedIds={[]}
        />,
      );

      expect(screen.getAllByText('accesorios_nat77')).toHaveLength(1);
      fireEvent.click(rowLabel('accesorios_nat77'));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      });
      expect(sent.map((request) => request.body)).toEqual([{ add: ['ig-new-login'], remove: [] }]);
    });

    it('keeps the live login the brand already links, checked, with nothing to save', () => {
      userAssets = [viaOldLogin, viaNewLogin];
      render(
        <AssignmentsDialog
          open
          onOpenChange={mock(() => undefined)}
          brandProfileId="brand-1"
          summary={emptySummary}
          assignedIds={['ig-old-login']}
        />,
      );

      expect(screen.getAllByText('accesorios_nat77')).toHaveLength(1);
      expect(rowCheckbox('accesorios_nat77').getAttribute('aria-checked')).toBe('true');
      expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);
    });
  });
});

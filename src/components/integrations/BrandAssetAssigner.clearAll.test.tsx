// Onboarding's «Quitar todo» removes only the person's own links the assigner lists, each checked
// by the Backend; a teammate's link (never listed) is never sent, and a refusal says why. It used
// to send an empty list to the replace-all assignment action, which deleted whatever RLS let
// through and reported nothing.
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { UserIntegrationAssetRow } from '@/lib/api/integrations';

const replaceAll = mock(async () => ({ linked: 0 }));
const refreshedBrands: string[] = [];
mock.module('@/app/[locale]/(post-auth)/settings/integrations/actions', () => ({
  applyBrandIntegrationAssignmentsAction: replaceAll,
  refreshBrandIntegrationsAction: async (brandId: string) => {
    refreshedBrands.push(brandId);
  },
}));

const ownAssets: UserIntegrationAssetRow[] = [
  {
    id: 'ig-own',
    integration_id: 'login-own',
    type: 'meta_instagram_account',
    name: 'Shop IG',
    status: 'active',
    external_account_id: '17841400000000001',
    ad_account_id: null,
    role: null,
  },
  {
    id: 'page-own',
    integration_id: 'login-own',
    type: 'meta_page',
    name: 'Shop Page',
    status: 'active',
    external_account_id: '100000000000001',
    ad_account_id: null,
    role: null,
  },
];
const noop = mock(async () => undefined);
mock.module('@/lib/api/integrations', () => ({
  useUserIntegrationAssets: () => ({
    data: ownAssets,
    isLoading: false,
    refetch: mock(async () => ({ data: ownAssets })),
  }),
  useResyncMeta: () => ({ mutateAsync: mock(async () => ({ updated: [], failed: [] })) }),
  assignBrandIntegrationAccount: noop,
  unassignBrandIntegrationAccount: noop,
  startGoogleSync: noop,
  startLinkedInSync: noop,
  startMetaSync: noop,
  startTikTokSync: noop,
  startXSync: noop,
}));

// The brand links both own accounts, a teammate's Page and a revoked login's ad account.
const refreshAssigned = mock(async () => undefined);
mock.module('@/hooks/useBrandAssignedAccountIds', () => ({
  useBrandAssignedAccountIds: () => ({
    assignedIds: ['ig-own', 'page-own', 'teammate-page', 'hidden-ads'],
    isLoading: false,
    isError: false,
    refresh: refreshAssigned,
  }),
}));

type Sent = { path: string; method?: string; body?: { add: string[]; remove: string[] } };
const sent: Sent[] = [];
let answer: (change: { add: string[]; remove: string[] }) => unknown = () => ({});
mock.module('@/lib/api/http', () => {
  const request = async (options: Sent) => {
    sent.push(options);
    return answer(options.body ?? { add: [], remove: [] });
  };
  return { request, http: { request } };
});

const toasts: Array<{ title: string; description?: string; variant?: string }> = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToast: () => ({
    show: (toast: { title: string; description?: string; variant?: string }) => {
      toasts.push(toast);
    },
  }),
}));

const { BrandAssetAssigner } = await import('./BrandAssetAssigner');

async function clearAll() {
  render(
    <BrandAssetAssigner
      brandId="brand-1"
      renderHeader={({ clearAll: onClear }) => (
        <button type="button" onClick={onClear}>
          clear all
        </button>
      )}
    />,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'clear all' }));
  });
}

describe('BrandAssetAssigner «Quitar todo»', () => {
  beforeEach(() => {
    cleanup();
    sent.length = 0;
    toasts.length = 0;
    refreshedBrands.length = 0;
    replaceAll.mockClear();
    refreshAssigned.mockClear();
    answer = (change) => ({ added: [], removed: change.remove, unchanged: [], refused: [] });
  });

  it("sends only the person's own links, never a teammate's", async () => {
    await clearAll();
    expect(sent.map((request) => [request.method, request.path, request.body])).toEqual([
      [
        'POST',
        '/api/live/connections/assignments?brandId=brand-1',
        { add: [], remove: ['ig-own', 'page-own'] },
      ],
    ]);
    expect(replaceAll).not.toHaveBeenCalled();
    expect(refreshedBrands).toEqual(['brand-1']);
    expect(refreshAssigned).toHaveBeenCalled();
    expect(toasts).toEqual([]);
  });

  it('says which account stayed and why', async () => {
    answer = () => ({
      added: [],
      removed: [],
      unchanged: [],
      refused: [
        { integrationAccountId: 'page-own', change: 'remove', code: 'twin_is_read' },
        { integrationAccountId: 'ig-own', change: 'remove', code: 'link_hidden' },
      ],
    });
    await clearAll();
    expect(toasts).toEqual([
      {
        title: "Some changes weren't saved",
        description:
          "Shop Page wasn't removed: Live reads from it and another connection to the same account stays. Remove that one first. Shop IG wasn't removed: this connection lost its access to the brand and is hidden, so it stays as it is.",
        variant: 'error',
      },
    ]);
  });
});

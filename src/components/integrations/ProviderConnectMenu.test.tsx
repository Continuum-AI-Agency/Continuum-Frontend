import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { Plug } from '@/components/icons';
import { render } from '@/i18n/__tests__/render';
import common from '../../../messages/common/en.json';
import competitor from '../../../messages/competitor/en.json';

mock.module('@/app/[locale]/(post-auth)/settings/integrations/actions', () => ({
  applyBrandIntegrationAssignmentsAction: mock(async () => ({ linked: 0 })),
}));

const { InlineProviderChoices, ProviderConnectMenu } = await import('./BrandAssetAssigner');

const HINT = common.youtube_unverified_app_hint;

afterEach(cleanup);

async function openMenu(onConnect = mock(() => {})) {
  render(
    <ProviderConnectMenu onConnect={onConnect} syncingGroups={new Set()}>
      <button type="button">open connect menu</button>
    </ProviderConnectMenu>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'open connect menu' }));
  await waitFor(() => expect(screen.getByText(HINT)).toBeTruthy());
  return onConnect;
}

describe('ProviderConnectMenu YouTube connect', () => {
  it('shows the unverified-app hint once, on the Google/YouTube row only', async () => {
    await openMenu();

    expect(screen.getAllByText(HINT)).toHaveLength(1);
    const hintRow = screen.getByText(HINT).parentElement;
    expect(hintRow?.textContent).toContain(common.youtube_only_connect);
    for (const otherLabel of ['Meta', 'TikTok', 'LinkedIn', 'OpenAI Ads']) {
      const row = screen.getByText(otherLabel).closest('div.rounded-md');
      expect(row?.textContent).not.toContain(HINT);
    }
  });

  it('starts a YouTube-only consent from "YouTube only" and the full one from "Google"', async () => {
    const onConnect = await openMenu();

    fireEvent.click(screen.getByRole('button', { name: common.youtube_only_connect }));
    fireEvent.click(screen.getByRole('button', { name: 'Google' }));

    expect(onConnect.mock.calls).toEqual([['google', { googleProduct: 'youtube' }], ['google']]);
  });
});

describe('ProviderConnectMenu options', () => {
  it('names and describes every provider in full, with nothing cut off', async () => {
    await openMenu();

    for (const [name, about] of [
      ['Meta', competitor.accountsMenuMeta],
      ['Google', competitor.accountsMenuGoogle],
      ['TikTok', competitor.accountsMenuTiktok],
      ['LinkedIn', competitor.accountsMenuLinkedin],
      ['X', competitor.accountsMenuX],
      ['OpenAI Ads', competitor.accountsMenuOpenai],
    ] as const) {
      const row = screen.getByRole('group', { name });
      const text = within(row).getByText(about);
      expect(row.getAttribute('aria-describedby')).toBe(text.id);
      expect(row.querySelector('.truncate')).toBeNull();
    }
  });

  it('says on the page, not in a tooltip, that Instagram only cannot publish', async () => {
    const onConnect = await openMenu();

    const button = screen.getByRole('button', { name: common.instagram_only_b525f98 });
    expect(button.getAttribute('aria-describedby')).toBe(screen.getByText(common.m_cad8dacc5a).id);
    fireEvent.click(button);
    expect(onConnect.mock.calls).toEqual([['facebook', { metaMode: 'instagram' }]] as never);
  });

  it('offers no sign-in for a provider that takes an API key', async () => {
    await openMenu();

    const openai = screen.getByRole('group', { name: 'OpenAI Ads' });
    expect(within(openai).queryByRole('button')).toBeNull();
    const tiktok = screen.getByRole('group', { name: 'TikTok' });
    expect(within(tiktok).getByRole('button', { name: common.connect_1a2303e })).toBeTruthy();
  });
});

it('reveals only the selected provider and assigns its accounts', async () => {
  const onToggle = mock(() => {});
  const onConnect = mock(() => {});
  function Choices() {
    const [selected, select] = useState<'facebook' | 'google' | null>('facebook');
    return (
      <InlineProviderChoices
        groups={['facebook', 'google']}
        selected={selected}
        onSelect={(group) => select(group as 'facebook' | 'google' | null)}
        tabs={[
          { id: 'meta', name: 'Meta', icon: Plug },
          { id: 'googleAds', name: 'Google Ads', icon: Plug },
        ]}
        data={{
          meta: [{ id: 'page', title: 'Brand Page', icon: Plug, status: 'copy' }],
          googleAds: [{ id: 'ads', title: 'Brand Ads', icon: Plug, status: 'copy' }],
        }}
        onToggle={onToggle}
        pendingIds={new Set()}
        syncing={new Set()}
        onConnect={onConnect}
      />
    );
  }
  render(<Choices />);
  expect(screen.getByRole('button', { name: 'Meta' }).getAttribute('aria-expanded')).toBe('true');
  expect(screen.queryByText('Brand Ads')).toBeNull();
  const meta = screen.getByRole('button', { name: 'Meta' });
  fireEvent.click(meta);
  expect(screen.queryByText('Brand Page')).toBeNull();
  fireEvent.click(meta);
  fireEvent.click(screen.getByRole('switch', { name: /Brand Page/ }));
  expect(onToggle.mock.calls).toEqual([['meta', 'page', true]] as never);
  fireEvent.click(screen.getByRole('button', { name: 'Google' }));
  expect(screen.queryByText('Brand Page')).toBeNull();
  expect(screen.getByText('Brand Ads')).toBeTruthy();
  const add = screen.getByText('Add account');
  expect(add.closest('details')?.open).toBe(false);
  fireEvent.click(add);
  fireEvent.click(screen.getByRole('button', { name: common.youtube_only_connect }));
  expect(onConnect.mock.calls).toEqual([['google', { googleProduct: 'youtube' }]] as never);
});

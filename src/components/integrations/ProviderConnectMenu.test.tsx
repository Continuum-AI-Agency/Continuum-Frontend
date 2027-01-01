import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import common from '../../../messages/common/en.json';

mock.module('@/app/[locale]/(post-auth)/settings/integrations/actions', () => ({
  applyBrandIntegrationAssignmentsAction: mock(async () => ({ linked: 0 })),
}));

const { ProviderConnectMenu } = await import('./BrandAssetAssigner');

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

describe('ProviderConnectMenu Meta connect', () => {
  it('says in visible text that the Instagram-only login cannot publish', async () => {
    const onConnect = await openMenu();

    const notice = screen.getByText(common.m_cad8dacc5a);
    const metaRow = screen.getByText('Meta').closest('div.rounded-md');
    expect(metaRow?.contains(notice)).toBe(true);
    const instagramOnly = screen.getByRole('button', { name: common.instagram_only_b525f98 });
    expect(instagramOnly.getAttribute('aria-describedby')).toBe(notice.id);

    fireEvent.click(instagramOnly);
    fireEvent.click(screen.getByRole('button', { name: 'Facebook' }));
    expect(onConnect.mock.calls).toEqual([['facebook', { metaMode: 'instagram' }], ['facebook']]);
  });
});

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

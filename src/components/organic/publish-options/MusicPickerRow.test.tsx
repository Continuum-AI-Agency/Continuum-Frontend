import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { OrganicAudioCatalogResponse, OrganicAudioSelection } from '@continuum/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

type Options = {
  path: string;
  method?: string;
  body?: Record<string, unknown>;
  signal?: AbortSignal;
  schema?: { parse: (value: unknown) => unknown };
};
const calls: Options[] = [];
let catalog: OrganicAudioCatalogResponse;
let failure: Error | null = null;
const request = mock(async (options: Options) => {
  calls.push(options);
  if (failure) throw failure;
  const value =
    options.method === 'PATCH' ? { enabled: true, unavailablePolicy: 'block' } : catalog;
  return options.schema ? options.schema.parse(value) : value;
});
mock.module('@/lib/api/http', () => ({ request, http: { request } }));
const { MusicPickerRow } = await import('./MusicPickerRow');

Object.assign(global.window, { SyntaxError, Error, TypeError });
afterEach(cleanup);
beforeEach(() => {
  calls.length = 0;
  failure = null;
  catalog = {
    tracks: [
      {
        provider: 'instagram',
        audioId: '123',
        title: 'Catalog song',
        artist: 'Catalog artist',
        coverUrl: null,
        previewUrl: 'https://www.instagram.com/reels/audio/123/',
        durationMs: 90_000,
      },
    ],
    eligibility: { eligible: true, reason: null },
    settings: { enabled: true, unavailablePolicy: 'block' },
    filterMode: 'search',
  };
});
const props = {
  brandId: '11111111-1111-4111-8111-111111111111',
  accountId: 'ig-1',
  platform: 'instagram' as const,
  format: 'REEL' as const,
  audio: undefined,
  onChange: mock(),
};

describe('Planner music picker', () => {
  it('does not fetch or offer music for an unsupported format or missing account', () => {
    const { rerender } = render(<MusicPickerRow {...props} format="CAROUSEL" />);
    expect(screen.getByRole('button', { name: 'Add music' }).hasAttribute('disabled')).toBe(true);
    expect(
      screen.getByText('Music is available for Instagram Reels and TikTok videos only.'),
    ).toBeTruthy();
    rerender(<MusicPickerRow {...props} accountId={undefined} />);
    expect(
      screen.getByText('Choose the account for this post before selecting music.'),
    ).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('names malformed saved music explicitly instead of treating it as no choice', () => {
    render(<MusicPickerRow {...props} invalidSelection />);
    expect(screen.getByRole('alert').textContent).toContain('saved music choice is invalid');
  });

  it('queries the exact selected account and saves a single explicit music choice', async () => {
    const onChange = mock();
    render(<MusicPickerRow {...props} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add music' }));
    await waitFor(() => expect(screen.getByText('Catalog song')).toBeTruthy());
    const url = new URL(calls[0].path, 'https://backend.test');
    expect(url.searchParams.get('accountId')).toBe('ig-1');
    expect(url.searchParams.get('brandId')).toBe(props.brandId);
    expect(url.searchParams.get('platform')).toBe('instagram');
    fireEvent.click(screen.getByRole('button', { name: /Catalog song/ }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        audioId: '123',
        accountId: 'ig-1',
        songVolume: 100,
        videoVolume: 100,
        unavailablePolicy: 'block',
      }),
      'discrete',
    );
  });

  it('keeps the selected music and offers retry when the catalog request fails', async () => {
    failure = new Error('Offline');
    const audio: OrganicAudioSelection = {
      ...catalog.tracks[0],
      accountId: 'ig-1',
      songVolume: 30,
      videoVolume: 100,
      unavailablePolicy: 'block',
    };
    const onChange = mock();
    render(<MusicPickerRow {...props} audio={audio} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change music' }));
    await waitFor(() =>
      expect(
        screen.getByText(
          'The music catalog could not be loaded. Your selected track has been kept.',
        ),
      ).toBeTruthy(),
    );
    expect(screen.getByRole('button', { name: 'Retry music catalog' })).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('removes selected music and submits explicit levels and fallback changes', async () => {
    const audio: OrganicAudioSelection = {
      ...catalog.tracks[0],
      accountId: 'ig-1',
      songVolume: 100,
      videoVolume: 100,
      unavailablePolicy: 'block',
      selectedAt: '2026-11-10T12:00:00Z',
      selectedBy: '11111111-1111-4111-8111-111111111111',
    };
    const onChange = mock();
    render(<MusicPickerRow {...props} audio={audio} onChange={onChange} />);
    expect(screen.getByText(/The video preview uses its original audio/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove music' }));
    expect(onChange).toHaveBeenLastCalledWith(undefined, 'discrete');
    fireEvent.click(screen.getByRole('button', { name: 'Change music' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Catalog song/ })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Background' }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ songVolume: 30, videoVolume: 100 }),
      'discrete',
    );
    expect(onChange.mock.calls.at(-1)?.[0]).not.toHaveProperty('selectedAt');
    fireEvent.click(screen.getByRole('button', { name: 'Minimize original audio' }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ songVolume: 100, videoVolume: 1 }),
      'discrete',
    );
    fireEvent.click(screen.getByLabelText('Allow publishing without unavailable music'));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ unavailablePolicy: 'publish_without' }),
      'discrete',
    );
  });

  it('shows eligibility refusal with a reconnect link instead of selectable tracks', async () => {
    catalog = {
      ...catalog,
      tracks: [],
      eligibility: { eligible: false, reason: 'Reconnect through Facebook.' },
    };
    render(<MusicPickerRow {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add music' }));
    await waitFor(() => expect(screen.getByText('Reconnect through Facebook.')).toBeTruthy());
    expect(screen.getByRole('link', { name: 'Manage connections' }).getAttribute('href')).toBe(
      '/settings/integrations',
    );
    expect(screen.queryByRole('list', { name: 'Music tracks' })).toBeNull();
  });

  it('names TikTok filtering honestly and sends the current CML region', async () => {
    catalog = {
      ...catalog,
      tracks: [{ ...catalog.tracks[0], provider: 'tiktok_cml', catalogId: 'catalog-1' }],
      filterMode: 'trending_filter',
      countryCode: 'US',
    };
    render(<MusicPickerRow {...props} platform="tiktok" accountId="tt-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add music' }));
    await waitFor(() => expect(screen.getByLabelText('Filter popular tracks')).toBeTruthy());
    await waitFor(() => expect(calls.length).toBe(1));
    expect(new URL(calls[0].path, 'https://backend.test').searchParams.get('countryCode')).toBe(
      'US',
    );
    expect(screen.getByText(/This is not a search of TikTok’s full catalog/)).toBeTruthy();
  });
});

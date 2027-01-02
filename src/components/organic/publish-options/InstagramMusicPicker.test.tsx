import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { render } from '@/i18n/__tests__/render';
import { InstagramMusicPicker } from './InstagramMusicPicker';
import { PublishOptionsPanel } from './PublishOptionsPanel';

const request = mock();
// The brand's music setting, read when the row appears; every other call goes to `request`.
const settings = mock();
mock.module('@/lib/api/http', () => ({
  request: (options: { path: string }) =>
    options.path.startsWith('/api/organic/audio/settings?') ? settings(options) : request(options),
}));
Object.assign(global.window, { SyntaxError, Error, TypeError });
beforeEach(() => {
  settings.mockReset();
  settings.mockResolvedValue({ enabled: true, unavailablePolicy: 'block' });
});
afterEach(() => {
  cleanup();
  request.mockReset();
});

const track = {
  audioId: '53200000141302539',
  title: 'Song A',
  artist: 'Artist',
  previewUrl: 'https://example.com/a.mp3',
};
const catalog = {
  settings: { enabled: true, unavailablePolicy: 'block' },
  eligibility: { eligible: true, reason: null },
  tracks: [track, { ...track, audioId: '123', title: 'Song B' }],
};
const props = { accountId: 'ig1', brandId: 'brand', canSelect: true };
it('preselects trending after opening and only pins a track on Use, without preview credentials', async () => {
  request.mockResolvedValueOnce(catalog);
  const onChange = mock();
  render(<InstagramMusicPicker {...props} onChange={onChange} />);
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Add music'));
  expect((await screen.findByRole('link', { name: 'Preview Song A' })).getAttribute('href')).toBe(
    track.previewUrl,
  );
  expect(request.mock.calls[0]?.[0].path).toBe(
    '/api/organic/audio/search?brandId=brand&accountId=ig1&platform=instagram',
  );
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Use'));
  expect(onChange).toHaveBeenCalledWith({
    accountId: 'ig1',
    audioId: track.audioId,
    title: track.title,
    artist: track.artist,
    songVolume: 35,
    videoVolume: 100,
  });
});
it('requires an editor to enable music, then queries the selected account again', async () => {
  request
    .mockResolvedValueOnce({
      ...catalog,
      settings: { ...catalog.settings, enabled: false },
      tracks: [],
    })
    .mockResolvedValueOnce(catalog.settings)
    .mockResolvedValueOnce(catalog);
  render(<InstagramMusicPicker {...props} onChange={mock()} />);
  fireEvent.click(screen.getByText('Add music'));
  const toggle = await screen.findByRole('switch');
  expect(screen.queryByText('Use')).toBeNull();
  fireEvent.click(toggle);
  await screen.findByText('Use');
  expect(request.mock.calls[1]?.[0]).toMatchObject({
    method: 'PATCH',
    path: '/api/organic/audio/settings',
    body: { brandId: 'brand', enabled: true },
  });
});
it('cancels stale results when changing accounts or brands', async () => {
  const panel = (brandId: string, targetAccountId: string) => (
    <PublishOptionsPanel
      draft={{
        id: '1',
        backendDraftId: '1',
        title: 'Title',
        summary: '',
        timeLabel: '',
        dateLabel: '',
        status: 'draft',
        platforms: ['instagram'],
        format: 'Reel',
        objective: '',
        captionPreview: '',
        tags: [],
        mediaCount: 1,
        targetAccountId,
      }}
      brandId={brandId}
      publishOptions={undefined}
      platform="instagram"
      format="REEL"
      onChange={mock()}
    />
  );
  request.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce(catalog);
  const { rerender } = render(panel('brand', 'ig1'));
  fireEvent.click(screen.getByText('Add music'));
  const signal = request.mock.calls[0]?.[0].signal;
  rerender(panel('brand', 'ig2'));
  expect(signal.aborted).toBe(true);
  fireEvent.click(screen.getByText('Add music'));
  await screen.findByText('Use');
  rerender(panel('brand2', 'ig2'));
  expect(screen.queryByText('Use')).toBeNull();
  expect(screen.queryByText(/Song A/)).toBeNull();
});
it('never edits a locked post or requests music on opening it', () => {
  const onChange = mock();
  render(
    <InstagramMusicPicker
      {...props}
      disabled
      onChange={onChange}
      value={{ ...track, accountId: 'ig1', songVolume: 28, videoVolume: 88 }}
    />,
  );
  expect(screen.getByText(/Song A/)).toBeDefined();
  expect(screen.queryByText('Change music')).toBeNull();
  expect(screen.queryByText('Remove music')).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});
it('automatically pins the top trend for review without saving a signed URL', async () => {
  request.mockResolvedValueOnce(catalog);
  const onChange = mock();
  render(<InstagramMusicPicker {...props} onChange={onChange} />);
  fireEvent.click(screen.getByText('Use top trending track'));
  await screen.findByText('Add music');
  expect(request).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith({
    accountId: 'ig1',
    audioId: track.audioId,
    title: track.title,
    artist: track.artist,
    songVolume: 35,
    videoVolume: 100,
  });
});
it('does not enable music or attach a track when the brand has opted out', async () => {
  request.mockResolvedValueOnce({ ...catalog, settings: { ...catalog.settings, enabled: false } });
  const onChange = mock();
  render(<InstagramMusicPicker {...props} onChange={onChange} />);
  fireEvent.click(screen.getByText('Use top trending track'));
  await screen.findByRole('switch');
  expect(request).toHaveBeenCalledTimes(1);
  expect(onChange).not.toHaveBeenCalled();
});
it('does not apply a trend to a draft locked during lookup', async () => {
  const pending = Promise.withResolvers<typeof catalog>();
  request.mockReturnValueOnce(pending.promise);
  const onChange = mock();
  const { rerender } = render(<InstagramMusicPicker {...props} onChange={onChange} />);
  fireEvent.click(screen.getByText('Use top trending track'));
  rerender(<InstagramMusicPicker {...props} disabled onChange={onChange} />);
  await act(async () => {
    pending.resolve(catalog);
    await pending.promise;
  });
  expect(onChange).not.toHaveBeenCalled();
});

it('keeps edits made to sibling options while a trend is loading', async () => {
  const pending = Promise.withResolvers<typeof catalog>();
  request.mockReturnValueOnce(pending.promise);
  const before = mock();
  const after = mock();
  const { rerender } = render(<InstagramMusicPicker {...props} onChange={before} />);
  fireEvent.click(screen.getByText('Use top trending track'));
  rerender(<InstagramMusicPicker {...props} onChange={after} />);
  await act(async () => {
    pending.resolve(catalog);
    await pending.promise;
  });
  expect(before).not.toHaveBeenCalled();
  expect(after).toHaveBeenCalledTimes(1);
});

it("lists creators' original audio, trending first and then by search, and pins the chosen one", async () => {
  const original = { ...track, audioId: '777', title: 'Original audio', artist: '@creator.mx' };
  request.mockResolvedValueOnce(catalog).mockResolvedValue({ ...catalog, tracks: [original] });
  const onChange = mock();
  render(<InstagramMusicPicker {...props} onChange={onChange} />);
  fireEvent.click(screen.getByText('Add music'));
  fireEvent.click(await screen.findByRole('button', { name: "Creators' original audio" }));
  await screen.findByText('@creator.mx');
  const base = '/api/organic/audio/search?brandId=brand&accountId=ig1&platform=instagram';
  expect(request.mock.lastCall?.[0].path).toBe(`${base}&audioType=original_sound`);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'dance' } });
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
  await screen.findByText('@creator.mx');
  expect(request.mock.lastCall?.[0].path).toBe(`${base}&q=dance&audioType=original_sound`);
  fireEvent.click(screen.getByText('Use'));
  expect(onChange).toHaveBeenCalledWith({
    accountId: 'ig1',
    audioId: '777',
    title: 'Original audio',
    artist: '@creator.mx',
    songVolume: 35,
    videoVolume: 100,
  });
});

describe('what the Music row says when a song cannot be chosen yet', () => {
  const reel = (overrides: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft => ({
    id: '1',
    backendDraftId: '1',
    title: 'Title',
    summary: '',
    timeLabel: '',
    dateLabel: '',
    status: 'draft',
    platforms: ['instagram'],
    format: 'Reel',
    objective: '',
    captionPreview: '',
    tags: [],
    mediaCount: 1,
    targetAccountId: 'ig1',
    ...overrides,
  });
  const row = (
    overrides: Partial<OrganicCalendarDraft>,
    extra: Partial<Parameters<typeof PublishOptionsPanel>[0]> = {},
  ) =>
    render(
      <PublishOptionsPanel
        draft={reel(overrides)}
        brandId="brand"
        publishOptions={undefined}
        platform="instagram"
        format="REEL"
        onChange={mock()}
        {...extra}
      />,
    );

  it('asks to save an unsaved draft first', () => {
    row({ backendDraftId: undefined });
    expect(screen.getByText('Music')).toBeDefined();
    expect(screen.getByText('Save this draft first. Then you can add a song.')).toBeDefined();
    expect(screen.queryByText('Add music')).toBeNull();
  });

  it('sends a scheduled post back to draft, and never opens the catalog for it', () => {
    const run = mock();
    row({ status: 'scheduled' }, { moveToDraft: { label: 'Back to draft', run } });
    expect(screen.getByText(/only while the post is a draft/)).toBeDefined();
    fireEvent.click(screen.getByText('Back to draft'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Add music')).toBeNull();
    expect(request).not.toHaveBeenCalled();
    expect(settings).not.toHaveBeenCalled();
  });

  it('says a published Reel keeps the sound it has', () => {
    row({ status: 'published' }, { disabled: true });
    expect(screen.getByText(/already published/)).toBeDefined();
  });

  it('opens the account picker when no account is chosen', () => {
    const onChooseAccount = mock();
    row({ targetAccountId: undefined }, { onChooseAccount });
    expect(screen.getByText(/Choose the account for this post/)).toBeDefined();
    fireEvent.click(screen.getByText('Choose account'));
    expect(onChooseAccount).toHaveBeenCalledTimes(1);
  });

  it('shows the brand switch at once when music is off, instead of buttons that cannot work', async () => {
    settings.mockResolvedValue({ enabled: false, unavailablePolicy: 'block' });
    request.mockResolvedValueOnce(catalog.settings).mockResolvedValueOnce(catalog);
    row({});
    fireEvent.click(await screen.findByRole('switch', { name: 'Music for this brand' }));
    expect(await screen.findByText('Use')).toBeDefined();
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      method: 'PATCH',
      body: { brandId: 'brand', enabled: true },
    });
  });

  it('hides the add buttons while music is off for the brand', async () => {
    settings.mockResolvedValue({ enabled: false, unavailablePolicy: 'block' });
    row({});
    expect(await screen.findByText(/Music is off for this brand/)).toBeDefined();
    expect(screen.queryByText('Add music')).toBeNull();
    expect(screen.queryByText('Use top trending track')).toBeNull();
  });

  it('names Facebook and links to the connections when the account is Instagram only', async () => {
    request.mockResolvedValueOnce({
      ...catalog,
      eligibility: { eligible: false, reason: 'x', authMode: 'instagram' },
      tracks: [],
    });
    row({});
    fireEvent.click(screen.getByText('Add music'));
    expect(await screen.findByText(/Reconnect it with Facebook to add music/)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open connections' }).getAttribute('href')).toBe(
      '/settings/integrations',
    );
  });

  it('links to the connections when the connection itself has expired', async () => {
    request.mockRejectedValueOnce(
      Object.assign(new Error('Reconnect'), {
        status: 409,
        payload: { error: 'music_reconnect_required' },
      }),
    );
    row({});
    fireEvent.click(screen.getByText('Add music'));
    expect(await screen.findByRole('link', { name: 'Open connections' })).toBeDefined();
  });

  it('keeps the add button for an account that is ready when the setting cannot be read', async () => {
    settings.mockRejectedValue(new Error('offline'));
    row({});
    await act(async () => {});
    expect(screen.getByText('Add music')).toBeDefined();
  });

  it('says where TikTok songs are added, and only on a TikTok video', () => {
    row({ platforms: ['tiktok'] }, { platform: 'tiktok' });
    expect(screen.getByText(/TikTok songs are added in the TikTok app/)).toBeDefined();
    cleanup();
    row({ platforms: ['tiktok'], format: 'Carousel' }, { platform: 'tiktok', format: 'CAROUSEL' });
    expect(screen.queryByText(/TikTok songs are added/)).toBeNull();
    cleanup();
    row({ platforms: ['facebook'] }, { platform: 'facebook' });
    expect(screen.queryByText('Music')).toBeNull();
  });
});

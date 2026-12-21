import { afterEach, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { InstagramMusicPicker } from './InstagramMusicPicker';
import { PublishOptionsPanel } from './PublishOptionsPanel';

const request = mock();
mock.module('@/lib/api/http', () => ({ request }));
Object.assign(global.window, { SyntaxError, Error, TypeError });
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

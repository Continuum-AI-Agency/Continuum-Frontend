import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { render } from '@/i18n/__tests__/render';
import { PublishOptionsPanel } from './PublishOptionsPanel';
import { formatOffset, withPlatformOptions } from './publishOptionsMap';

Object.assign(global.window, {
  SyntaxError: globalThis.SyntaxError,
  Error: globalThis.Error,
  TypeError: globalThis.TypeError,
});

afterEach(() => cleanup());

function draft(overrides: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft {
  return {
    id: 'draft-1',
    title: 'Reel',
    summary: '',
    timeLabel: '9:00 AM',
    dateLabel: 'Mon',
    status: 'draft',
    platforms: ['instagram'],
    format: 'Reel',
    objective: '',
    captionPreview: 'Caption',
    tags: [],
    mediaCount: 1,
    ...overrides,
  };
}

const generatedReel = {
  mediaSuggestion: {
    mediaStatus: 'ready',
    reel: { generated: true, signedUrl: 'https://cdn.example/reel.mp4' },
  },
} as unknown as Partial<OrganicCalendarDraft>;

describe('withPlatformOptions', () => {
  it("replaces one platform's block and leaves the others alone", () => {
    const saved = { tiktok: { aiGenerated: true } };
    expect(withPlatformOptions(saved, 'instagram', { firstComment: 'hi' })).toEqual({
      tiktok: { aiGenerated: true },
      instagram: { firstComment: 'hi' },
    });
  });

  it('stores an emptied block as no key at all', () => {
    const saved = { instagram: { firstComment: 'hi' } };
    expect(withPlatformOptions(saved, 'instagram', { firstComment: undefined })).toEqual({});
  });
});

describe('formatOffset', () => {
  it('reads milliseconds as m:ss.s', () => {
    expect(formatOffset(3200)).toBe('0:03.2');
    expect(formatOffset(65_000)).toBe('1:05.0');
  });
});

describe('PublishOptionsPanel', () => {
  it('defaults to the main grid and saves Reels-only placement without dropping other options', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        draft={draft()}
        publishOptions={{ instagram: { firstComment: 'Keep this' }, tiktok: { aiGenerated: true } }}
        platform="instagram"
        format="REEL"
        onChange={onChange}
      />,
    );
    const placement = screen.getByRole('switch', { name: 'Show on main grid' });
    expect(placement.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(placement);
    expect(onChange).toHaveBeenLastCalledWith(
      {
        instagram: { firstComment: 'Keep this', shareToFeed: false },
        tiktok: { aiGenerated: true },
      },
      'discrete',
    );
  });

  it('restores a saved Reels-only choice and lets it be shared to the grid again', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        draft={draft()}
        publishOptions={{ instagram: { shareToFeed: false } }}
        platform="instagram"
        format="REEL"
        onChange={onChange}
      />,
    );
    const placement = screen.getByRole('switch', { name: 'Show on main grid' });
    expect(placement.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(placement);
    expect(onChange).toHaveBeenLastCalledWith({ instagram: { shareToFeed: true } }, 'discrete');
  });

  it('locks the shared option map while saving a song', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        draft={draft()}
        publishOptions={undefined}
        platform="instagram"
        format="REEL"
        optionsSaving
        onChange={onChange}
      />,
    );
    const placement = screen.getByRole('switch', { name: 'Show on main grid' });
    expect(placement.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('textbox').hasAttribute('disabled')).toBe(true);
    fireEvent.click(placement);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('disables grid placement when the draft cannot be edited', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        draft={draft()}
        publishOptions={undefined}
        platform="instagram"
        format="REEL"
        disabled
        onChange={onChange}
      />,
    );
    const placement = screen.getByRole('switch', { name: 'Show on main grid' });
    expect(placement.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(placement);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('lets a saved Reel placement be cleared after changing to a photo post', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        draft={draft()}
        publishOptions={{ instagram: { firstComment: 'Keep this', shareToFeed: false } }}
        platform="instagram"
        format="POST"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear Reel placement' }));
    expect(onChange).toHaveBeenLastCalledWith(
      { instagram: { firstComment: 'Keep this' } },
      'discrete',
    );
  });

  it('hides grid placement on other formats, platforms, and trial reels', () => {
    for (const [platform, format, publishOptions] of [
      ['instagram', 'POST', undefined],
      ['instagram', 'CAROUSEL', undefined],
      ['instagram', 'STORY', undefined],
      ['facebook', 'REEL', undefined],
      ['tiktok', 'REEL', undefined],
      ['instagram', 'REEL', { instagram: { trial: { graduationStrategy: 'MANUAL' } } }],
    ] as const) {
      render(
        <PublishOptionsPanel
          draft={draft()}
          publishOptions={publishOptions}
          platform={platform}
          format={format}
          onChange={mock()}
        />,
      );
      expect(screen.queryByRole('switch', { name: 'Show on main grid' })).toBeNull();
      cleanup();
    }
  });

  it('saves a typed first comment, trimmed, as a coalesced edit of the whole map', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        draft={draft()}
        publishOptions={{ tiktok: { aiGenerated: true } }}
        platform="instagram"
        format="REEL"
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByLabelText('First comment'), {
      target: { value: '  Link in bio ' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      { tiktok: { aiGenerated: true }, instagram: { firstComment: 'Link in bio' } },
      'typing',
    );
  });

  it('offers no first comment where the platform API has none', () => {
    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft()}
        platform="linkedin"
        format="REEL"
        onChange={mock()}
      />,
    );
    expect(screen.queryByLabelText('First comment')).toBeNull();
    expect(screen.getByText(/LinkedIn does not accept a first comment/)).toBeTruthy();
  });

  it('offers no first comment on an Instagram story, which has no comments', () => {
    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft()}
        platform="instagram"
        format="STORY"
        onChange={mock()}
      />,
    );
    expect(screen.queryByLabelText('First comment')).toBeNull();
    expect(screen.getByText(/A story has no comments/)).toBeTruthy();
  });

  it('offers a cover only for video, and only where the platform takes one', () => {
    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft()}
        platform="instagram"
        format="POST"
        onChange={mock()}
      />,
    );
    expect(screen.getByText('A cover applies to video posts only.')).toBeTruthy();
    cleanup();
    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft()}
        platform="facebook"
        format="REEL"
        onChange={mock()}
      />,
    );
    expect(screen.getByText(/Facebook picks the cover itself/)).toBeTruthy();
  });

  it('clears a chosen cover back to the platform default', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        draft={draft(generatedReel)}
        publishOptions={{ instagram: { firstComment: 'hi', thumbnail: { offsetMs: 1500 } } }}
        platform="instagram"
        format="REEL"
        onChange={onChange}
      />,
    );
    expect(screen.getByText('Frame at 0:01.5')).toBeTruthy();
    fireEvent.click(screen.getByText('Use the default cover'));
    expect(onChange).toHaveBeenLastCalledWith({ instagram: { firstComment: 'hi' } }, 'discrete');
  });

  it('composes the next save from the map it is given, not from a stale draft snapshot', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        draft={draft({ ...generatedReel, publishOptions: undefined })}
        publishOptions={{ instagram: { firstComment: 'just saved', thumbnail: { offsetMs: 900 } } }}
        platform="instagram"
        format="REEL"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByText('Use the default cover'));
    expect(onChange).toHaveBeenLastCalledWith(
      { instagram: { firstComment: 'just saved' } },
      'discrete',
    );
  });

  it('offers no frame to pick until the video reports a finite duration', () => {
    const { container } = render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft(generatedReel)}
        platform="instagram"
        format="REEL"
        onChange={mock()}
      />,
    );
    const frames = container.querySelector('[data-cover-frames]');
    expect(frames?.getAttribute('data-cover-frames')).toBe('loading');
    expect(screen.queryByLabelText('Cover frame')).toBeNull();
    expect(screen.queryByText('Use this frame')).toBeNull();

    const video = container.querySelector('video') as HTMLVideoElement;
    Object.defineProperty(video, 'duration', { configurable: true, value: Number.NaN });
    fireEvent.durationChange(video);
    expect(screen.queryByLabelText('Cover frame')).toBeNull();

    Object.defineProperty(video, 'duration', { configurable: true, value: 6.2 });
    fireEvent.loadedMetadata(video);
    expect(frames?.getAttribute('data-cover-frames')).toBe('ready');
    expect(screen.getByLabelText('Cover frame').getAttribute('max')).toBe('6200');
  });

  it('says why no frame can be picked when the video fails to load', () => {
    const { container } = render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft(generatedReel)}
        platform="instagram"
        format="REEL"
        onChange={mock()}
      />,
    );
    fireEvent.error(container.querySelector('video') as HTMLVideoElement);
    expect(container.querySelector('[data-cover-frames]')?.getAttribute('data-cover-frames')).toBe(
      'error',
    );
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();
  });

  it('locks the AI label on when the plan found AI media, on every platform that takes one', () => {
    for (const [platform, format] of [
      ['tiktok', 'REEL'],
      ['instagram', 'POST'],
      ['facebook', 'CAROUSEL'],
    ] as const) {
      render(
        <PublishOptionsPanel
          publishOptions={undefined}
          draft={draft()}
          platform={platform}
          format={format}
          mediaGenerated
          onChange={mock()}
        />,
      );
      // By role AND accessible name — a <label> around the explanation once made the whole
      // sentence the switch's name, which a label-text query does not notice.
      const toggle = screen.getByRole('switch', { name: 'AI-generated content' });
      expect(toggle.getAttribute('aria-checked')).toBe('true');
      expect(toggle.hasAttribute('data-disabled')).toBe(true);
      cleanup();
    }
  });

  it('lets a person add the label, and offers none where the platform takes none', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft()}
        platform="instagram"
        format="POST"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'AI-generated content' }));
    expect(onChange).toHaveBeenLastCalledWith({ instagram: { aiGenerated: true } }, 'discrete');
    cleanup();
    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft()}
        platform="linkedin"
        format="POST"
        mediaGenerated
        onChange={mock()}
      />,
    );
    expect(screen.queryByRole('switch', { name: 'AI-generated content' })).toBeNull();
  });

  it('turns TikTok promotional content on by itself when the caption sells, and only on TikTok', () => {
    const selling = draft({
      platforms: ['tiktok'],
      captionPreview: 'Desde $15.000 COP. Escribe al WhatsApp 312 840 4971',
    });
    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={selling}
        platform="tiktok"
        format="POST"
        onChange={mock()}
      />,
    );
    expect(
      screen.getByRole('switch', { name: 'Promotional content' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.queryByRole('button', { name: 'Decide from the caption' })).toBeNull();
    expect(screen.getByRole('note').textContent).toContain(
      'TikTok penalises explicit calls to action',
    );
    cleanup();

    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft({ platforms: ['tiktok'], captionPreview: '5 años tejiendo' })}
        platform="tiktok"
        format="REEL"
        onChange={mock()}
      />,
    );
    expect(
      screen.getByRole('switch', { name: 'Promotional content' }).getAttribute('aria-checked'),
    ).toBe('false');
    cleanup();

    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft({ captionPreview: 'Desde $15.000 COP' })}
        platform="instagram"
        format="REEL"
        onChange={mock()}
      />,
    );
    expect(screen.queryByRole('switch', { name: 'Promotional content' })).toBeNull();
  });

  it("saves the user's own promotional choice over the caption, and hands it back to automatic", () => {
    const onChange = mock();
    const selling = draft({ platforms: ['tiktok'], captionPreview: 'Precio: 40.000 COP' });
    render(
      <PublishOptionsPanel
        publishOptions={{ tiktok: { aiGenerated: true } }}
        draft={selling}
        platform="tiktok"
        format="REEL"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Promotional content' }));
    expect(onChange).toHaveBeenLastCalledWith(
      { tiktok: { aiGenerated: true, promotional: false } },
      'discrete',
    );
    cleanup();

    const reset = mock();
    render(
      <PublishOptionsPanel
        publishOptions={{ tiktok: { promotional: false } }}
        draft={selling}
        platform="tiktok"
        format="REEL"
        onChange={reset}
      />,
    );
    expect(
      screen.getByRole('switch', { name: 'Promotional content' }).getAttribute('aria-checked'),
    ).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Decide from the caption' }));
    expect(reset).toHaveBeenLastCalledWith({}, 'discrete');
  });

  it('saves an Instagram reel as a MANUAL trial, and offers a trial nowhere else', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        publishOptions={undefined}
        draft={draft()}
        platform="instagram"
        format="REEL"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Trial reel' }));
    expect(onChange).toHaveBeenLastCalledWith(
      { instagram: { trial: { graduationStrategy: 'MANUAL' } } },
      'discrete',
    );
    cleanup();
    for (const [platform, format] of [
      ['instagram', 'CAROUSEL'],
      ['tiktok', 'REEL'],
    ] as const) {
      render(
        <PublishOptionsPanel
          publishOptions={undefined}
          draft={draft({ platforms: [platform] })}
          platform={platform}
          format={format}
          onChange={mock()}
        />,
      );
      expect(screen.queryByRole('switch', { name: 'Trial reel' })).toBeNull();
      cleanup();
    }
  });

  it('switches a saved trial to Instagram-led graduation', () => {
    const onChange = mock();
    render(
      <PublishOptionsPanel
        publishOptions={{ instagram: { trial: { graduationStrategy: 'MANUAL' } } }}
        draft={draft()}
        platform="instagram"
        format="REEL"
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByLabelText('When it reaches followers'), {
      target: { value: 'SS_PERFORMANCE' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      { instagram: { trial: { graduationStrategy: 'SS_PERFORMANCE' } } },
      'discrete',
    );
  });
});

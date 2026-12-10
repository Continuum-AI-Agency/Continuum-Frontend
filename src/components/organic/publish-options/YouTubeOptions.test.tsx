import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { YouTubeOptions } from './YouTubeOptions';

afterEach(cleanup);

describe('YouTube publication settings', () => {
  it('keeps spaces while typing and preserves the title when another setting changes before a save echo', () => {
    const onChange = mock();
    render(
      <YouTubeOptions
        saved={{ privacyStatus: 'unlisted' }}
        caption="Caption title"
        generated={false}
        onChange={onChange}
      />,
    );
    const title = screen.getByLabelText('Video title');
    fireEvent.change(title, { target: { value: 'Launch ' } });
    expect((title as HTMLInputElement).value).toBe('Launch ');
    fireEvent.change(title, { target: { value: 'Launch day' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Made for kids' }));
    expect(onChange).toHaveBeenLastCalledWith(
      {
        title: 'Launch day',
        privacyStatus: 'unlisted',
        selfDeclaredMadeForKids: true,
        containsSyntheticMedia: false,
      },
      'discrete',
    );
  });

  it('keeps an explicit false disclosure choice and retains the privacy and audience', () => {
    const onChange = mock();
    render(
      <YouTubeOptions
        saved={{
          title: 'Reviewed',
          privacyStatus: 'private',
          selfDeclaredMadeForKids: true,
          containsSyntheticMedia: true,
        }}
        caption="Caption"
        generated={false}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Realistic altered or synthetic content' }));
    expect(onChange).toHaveBeenLastCalledWith(
      {
        title: 'Reviewed',
        privacyStatus: 'private',
        selfDeclaredMadeForKids: true,
        containsSyntheticMedia: false,
      },
      'discrete',
    );
  });

  it('keeps disclosure enabled for generated video and shows the caption title fallback', () => {
    render(
      <YouTubeOptions
        saved={{}}
        caption={'A caption title\nDescription'}
        generated
        onChange={mock()}
      />,
    );
    expect(screen.getByPlaceholderText('A caption title')).toBeTruthy();
    expect(
      screen
        .getByRole('switch', { name: 'Realistic altered or synthetic content' })
        .getAttribute('data-disabled'),
    ).not.toBeNull();
  });
});

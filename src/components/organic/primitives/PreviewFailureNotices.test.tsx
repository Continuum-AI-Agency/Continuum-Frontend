import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import {
  AspectRatioNotice,
  FormatChoiceNotice,
  PreviewFailureNotice,
  UnconfirmedDeliveryCheck,
} from './PreviewFailureNotices';
import type { OrganicCalendarDraft } from './types';

(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

afterEach(() => cleanup());

const deliveryProps = {
  platformLabel: 'Facebook',
  accountUrl: 'https://www.facebook.com/studiodemo',
  openedAt: null,
  checking: null,
  errorKey: null,
  onOpenAccount: mock(),
  onAnswer: mock(),
};

describe('UnconfirmedDeliveryCheck', () => {
  it('asks to open the account first, and offers no answer before that', () => {
    const onOpenAccount = mock();
    render(<UnconfirmedDeliveryCheck {...deliveryProps} onOpenAccount={onOpenAccount} />);
    expect(screen.getByText('Sent, not confirmed')).toBeTruthy();
    expect(screen.queryByText('It’s live')).toBeNull();
    expect(screen.queryByText('Publish again')).toBeNull();
    fireEvent.click(screen.getByText('Check the account'));
    expect(onOpenAccount).toHaveBeenCalledWith('https://www.facebook.com/studiodemo');
  });

  it('after the account was opened, asks and warns about posting twice', () => {
    const onAnswer = mock();
    render(
      <UnconfirmedDeliveryCheck
        {...deliveryProps}
        openedAt={new Date('2026-12-29T19:04:00')}
        onAnswer={onAnswer}
      />,
    );
    expect(screen.getByText(/You opened your Facebook account at/)).toBeTruthy();
    expect(screen.getByText('Does the post show on your account?')).toBeTruthy();
    expect(
      screen.getByText(
        'If it’s already live and you publish it again, it will show twice on your account.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByText('It’s live'));
    fireEvent.click(screen.getByText('Publish again'));
    expect(onAnswer.mock.calls).toEqual([['published'], ['not_published']]);
  });

  it('locks both answers while one is checked, and shows a refusal as what to do', () => {
    render(
      <UnconfirmedDeliveryCheck
        {...deliveryProps}
        openedAt={new Date('2026-12-29T19:04:00')}
        checking="published"
        errorKey="deliveryCheckNotOnPlatform"
      />,
    );
    expect(screen.getByText('Checking…').closest('button')?.disabled).toBe(true);
    expect(screen.getByText('Publish again').closest('button')?.disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe(
      'We checked Facebook and didn’t find it. If it didn’t go out, publish it again.',
    );
  });

  it('has no account button when there is no page to open', () => {
    render(<UnconfirmedDeliveryCheck {...deliveryProps} accountUrl={null} />);
    expect(screen.queryByText('Check the account')).toBeNull();
  });
});

describe('FormatChoiceNotice', () => {
  const choice = {
    reason: 'video_only_post',
    options: ['publish_as_reel', 'replace_media'],
  } as Parameters<typeof FormatChoiceNotice>[0]['choice'];

  it('offers Reel or another file, and converts nothing on its own', () => {
    const onPublishAsReel = mock();
    const onReplaceMedia = mock();
    render(
      <FormatChoiceNotice
        choice={choice}
        choosing={null}
        failed={false}
        onPublishAsReel={onPublishAsReel}
        onReplaceMedia={onReplaceMedia}
      />,
    );
    expect(onPublishAsReel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Publish as a Reel'));
    fireEvent.click(screen.getByText('Change the file'));
    expect(onPublishAsReel).toHaveBeenCalledTimes(1);
    expect(onReplaceMedia).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Then approve it again/)).toBeNull();
  });

  it('offers only another file where Reels do not exist, and asks to approve again after a stop', () => {
    render(
      <FormatChoiceNotice
        choice={{ ...choice, options: ['replace_media'] }}
        choosing={null}
        failed
        onPublishAsReel={mock()}
        onReplaceMedia={mock()}
      />,
    );
    expect(screen.queryByText('Publish as a Reel')).toBeNull();
    expect(screen.getByText(/Then approve it again\./)).toBeTruthy();
  });

  it('locks both options while the choice is saved', () => {
    render(
      <FormatChoiceNotice
        choice={choice}
        choosing="publish_as_reel"
        failed={false}
        onPublishAsReel={mock()}
        onReplaceMedia={mock()}
      />,
    );
    expect(screen.getByText('Change the file').closest('button')?.disabled).toBe(true);
  });
});

describe('AspectRatioNotice', () => {
  it('states the proportion, the allowed range, and that nothing crops it', () => {
    const onReplaceImage = mock();
    render(
      <AspectRatioNotice
        issue={{ position: 1, width: 1080, height: 1920, ratio: '9:16', min: '4:5', max: '1.91:1' }}
        onReplaceImage={onReplaceImage}
      />,
    );
    expect(screen.getByText(/Your image is 9:16 \(1080 × 1920\)/)).toBeTruthy();
    expect(screen.getByText('Your image · 9:16')).toBeTruthy();
    expect(screen.getByText(/We don’t crop it for you/)).toBeTruthy();
    fireEvent.click(screen.getByText('Change the image'));
    expect(onReplaceImage).toHaveBeenCalledTimes(1);
  });
});

describe('PreviewFailureNotice', () => {
  const draft = {
    id: 'draft-1',
    title: 'Clase de prueba',
    platforms: ['facebook'],
    status: 'failed',
  } as OrganicCalendarDraft;

  it("shows the Backend's sentence when it is in the reader's language, and one action", () => {
    render(
      <PreviewFailureNotice
        draft={draft}
        failure={{
          kind: 'account_missing',
          action: 'integrations',
          tone: 'error',
          platform: 'facebook',
          storedReason: { text: 'Pick which Facebook account posts this.', locale: 'en' },
        }}
      />,
    );
    expect(screen.getByText('Publish failed')).toBeTruthy();
    expect(screen.getByText('Pick which Facebook account posts this.')).toBeTruthy();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Choose account',
    ]);
  });

  it('falls back to the catalog reason and next step otherwise', () => {
    render(
      <PreviewFailureNotice
        draft={draft}
        failure={{
          kind: 'meta_permission',
          action: 'reconnect_facebook',
          tone: 'error',
          platform: 'instagram',
          storedReason: { text: 'Conecta Instagram con Facebook.', locale: 'es' },
        }}
      />,
    );
    expect(screen.queryByText('Conecta Instagram con Facebook.')).toBeNull();
    expect(screen.getByText('Instagram permission missing')).toBeTruthy();
    expect(screen.getByText('Reconnect with Facebook and accept all permissions.')).toBeTruthy();
  });
});

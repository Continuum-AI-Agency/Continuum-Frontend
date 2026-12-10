import { afterEach, describe, expect, it } from 'bun:test';
import type { OrganicAudioSelection } from '@continuum/contracts';
import { cleanup, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { render as renderUI } from '@/i18n/__tests__/render';
import en from '../../../../messages/organic/en.json';
import type { OrganicCalendarDraft } from '../primitives/types';
import { DraftMusicSummary, MusicSummary } from './MusicSummary';

afterEach(cleanup);

const render = (ui: ReactElement) =>
  renderUI(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ organic: en }}>
      {ui}
    </NextIntlClientProvider>,
  );
const audio: OrganicAudioSelection = {
  provider: 'instagram',
  audioId: '123',
  title: 'Instagram song',
  artist: null,
  coverUrl: null,
  previewUrl: null,
  durationMs: null,
  accountId: 'ig-1',
  songVolume: 30,
  videoVolume: 100,
  unavailablePolicy: 'block',
};
const draft: OrganicCalendarDraft = {
  id: 'ig-row',
  backendDraftId: 'ig-row',
  title: 'Grouped post',
  summary: '',
  timeLabel: '',
  dateLabel: '',
  status: 'draft',
  platforms: ['instagram', 'tiktok'],
  format: 'Reel',
  objective: '',
  captionPreview: '',
  tags: [],
  mediaCount: 0,
  publishOptions: { instagram: { audio } },
};

describe('draft music summary', () => {
  it('keeps grouped destination selections on their own rows', () => {
    const tiktok: OrganicCalendarDraft = {
      ...draft,
      id: 'tt-row',
      backendDraftId: 'tt-row',
      platforms: ['tiktok'],
      publishOptions: {
        tiktok: {
          audio: {
            ...audio,
            provider: 'tiktok_cml',
            audioId: '456',
            catalogId: 'catalog-1',
            title: 'TikTok song',
            accountId: 'tt-1',
          },
        },
      },
    };
    render(
      <DraftMusicSummary
        draft={{
          ...draft,
          groupMembers: [
            { backendDraftId: 'ig-row', platform: 'instagram', status: 'draft', accountId: 'ig-1' },
            {
              backendDraftId: 'tt-row',
              platform: 'tiktok',
              status: 'draft',
              accountId: 'tt-1',
              draft: tiktok,
            },
          ],
        }}
        compact
      />,
    );
    expect(screen.getByText('Instagram song')).toBeTruthy();
    expect(screen.getByText('TikTok song')).toBeTruthy();
  });
  it('shows the selected TikTok segment alongside the levels before approval', () => {
    render(
      <MusicSummary
        audio={{
          ...audio,
          provider: 'tiktok_cml',
          catalogId: 'catalog-1',
          songStartMs: 1500,
          songEndMs: 8000,
        }}
      />,
    );
    expect(screen.getByText('Track start 1.5s · End 8s')).toBeTruthy();
    expect(screen.getByText('Song 30 · Original video 100')).toBeTruthy();
  });

  it('shows reconciliation as verification required without inventing an unavailable-track claim', () => {
    render(<DraftMusicSummary draft={{ ...draft, musicNeedsAttention: true }} />);
    expect(screen.getByText('Music verification required')).toBeTruthy();
    expect(screen.queryByText('Track unavailable')).toBeNull();
  });
});

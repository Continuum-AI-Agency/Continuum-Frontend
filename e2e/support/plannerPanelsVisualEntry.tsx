// The Planner's small panels as a person meets them: music on a Reel in each state, the Library
// image offer, the repeated-picture note and the hidden-posts notice. Real components, styles and
// messages; the spec answers the network and passes the locale (`window.__plannerPanels`).

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import commonEn from '../../messages/common/en.json';
import commonEs from '../../messages/common/es.json';
import commonPt from '../../messages/common/pt-BR.json';
import en from '../../messages/organic/en.json';
import es from '../../messages/organic/es.json';
import pt from '../../messages/organic/pt-BR.json';
import { DraftWeekFindings } from '../../src/components/organic/primitives/DraftWeekFindings';
import { HiddenPostsNotice } from '../../src/components/organic/primitives/HiddenPostsNotice';
import type { OrganicCalendarDraft } from '../../src/components/organic/primitives/types';
import { PublishOptionsPanel } from '../../src/components/organic/publish-options/PublishOptionsPanel';
import { ToastProvider } from '../../src/components/ui/ToastProvider';

declare global {
  interface Window {
    __plannerPanels: { locale: 'en' | 'es' | 'pt-BR' };
  }
}

const { locale } = window.__plannerPanels;
const messages = {
  en: { organic: en, common: commonEn },
  es: { organic: es, common: commonEs },
  'pt-BR': { organic: pt, common: commonPt },
}[locale];

const reel = (overrides: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft => ({
  id: 'reel',
  backendDraftId: 'reel',
  title: 'Morning coffee',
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
  targetAccountId: 'account-ready',
  ...overrides,
});

function Case({ id, children }: { id: string; children: ReactNode }) {
  return (
    <section data-case={id} className="rounded-lg border border-border p-3">
      {children}
    </section>
  );
}

function Panels() {
  const [log, setLog] = useState<string[]>([]);
  const did = (what: string) => setLog((held) => [...held, what]);
  const panel = (
    draft: OrganicCalendarDraft,
    brandId: string,
    platform: 'instagram' | 'tiktok' = 'instagram',
  ) => (
    <PublishOptionsPanel
      draft={draft}
      brandId={brandId}
      publishOptions={undefined}
      platform={platform}
      format="REEL"
      onChooseAccount={() => did('choose-account')}
      moveToDraft={{ label: 'Back to draft', run: () => did('move-to-draft') }}
      onChange={() => did('options-changed')}
    />
  );
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-6">
      <Case id="hidden-posts">
        <HiddenPostsNotice count={3} onShowAll={() => did('show-all')} />
      </Case>
      <Case id="week-findings">
        <DraftWeekFindings
          draft={reel({
            id: 'post',
            backendDraftId: 'post',
            format: 'Post',
            mediaCount: 0,
            mediaSuggestion: {
              librarySuggestion: {
                assetId: 'asset-window',
                versionId: null,
                title: 'Table by the window at the end of a very long afternoon, second take',
                width: 1080,
                height: 1080,
                similarity: 0.81,
              },
              repeatedScene: { draftId: 'reel', title: 'Morning coffee', similarity: 0.7 },
            },
          })}
          brandId="brand-ready"
          takesOneImage
          onUse={(asset) => did(`use:${asset.id}`)}
        />
      </Case>
      <Case id="music-ready">{panel(reel(), 'brand-ready')}</Case>
      <Case id="music-off">{panel(reel(), 'brand-music-off')}</Case>
      <Case id="music-instagram-only">
        {panel(reel({ targetAccountId: 'account-instagram-only' }), 'brand-ready')}
      </Case>
      <Case id="music-no-account">{panel(reel({ targetAccountId: undefined }), 'brand-ready')}</Case>
      <Case id="music-scheduled">{panel(reel({ status: 'scheduled' }), 'brand-ready')}</Case>
      <Case id="music-tiktok">{panel(reel({ platforms: ['tiktok'] }), 'brand-ready', 'tiktok')}</Case>
      <output data-testid="did" className="sr-only">
        {log.join(',')}
      </output>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('planner panels visual bench: no #root');
createRoot(root).render(
  <NextIntlClientProvider locale={locale} timeZone="UTC" messages={messages}>
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <Panels />
      </ToastProvider>
    </QueryClientProvider>
  </NextIntlClientProvider>,
);

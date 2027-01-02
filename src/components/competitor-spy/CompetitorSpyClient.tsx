'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { InspirationBrowser } from '@/components/competitors/InspirationBrowser';
import { Search } from '@/components/icons';
import { PageTopBar } from '@/components/navigation/PageTopBar';
import { localizeCompetitorCopy } from '@/i18n/competitorCopy';
import { useShortcut } from '@/lib/keyboard/useShortcut';
import { BoardsPanel } from './BoardsPanel';
import { CompetitorSearchPalette } from './CompetitorSearchPalette';
import { CompetitorsTab } from './CompetitorsTab';
import { CompetitiveReportView } from './report/CompetitiveReportView';
import { useCompetitorScan } from './report/useCompetitorScan';

type TabId = 'overview' | 'inspiration' | 'boards' | 'competitors';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'inspiration', label: 'Inspiration' },
  { id: 'overview', label: 'Report' },
  { id: 'boards', label: 'Boards' },
  { id: 'competitors', label: 'Competitors' },
];

// Browsing the competitors' pieces is the primary surface, so Inspiration is the
// default. Dashboard spy shortcuts deep-link a sub-view via ?tab=; legacy
// organic|paid links resolve to the unified Inspiration tab, and ?tab=overview|
// report still lands on the derived Report. Initial value only — in-page
// switching uses local state.
function resolveTab(value: string | null): TabId {
  if (value === 'boards' || value === 'competitors') return value;
  if (value === 'overview' || value === 'report') return 'overview';
  return 'inspiration';
}

export function CompetitorSpyClient({ brandId }: { brandId: string }) {
  const uiText = useTranslations('competitor');
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<TabId>(() => resolveTab(searchParams.get('tab')));
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Hoisted here so the scan stream survives tab switches (tab bodies unmount).
  const scan = useCompetitorScan(brandId);

  useShortcut(
    'competitor-spy-search',
    { key: '/', description: uiText('search_competitors_102302e'), allowInInput: false },
    (event) => {
      event.preventDefault();
      setPaletteOpen(true);
    },
  );

  // One bar (owner, 2027-01-01): the sections and the search sit in the app header, not in a
  // title row and a tab strip under it.
  return (
    <div className="flex h-full flex-col gap-4 px-[var(--page-pad-inline)] py-4 md:py-6">
      <h1 className="sr-only">{uiText('brand_spy_12a1578')}</h1>
      <PageTopBar
        semantics="tabs"
        label={uiText('competitor_spy_sections_4b65a5b')}
        testIdPrefix="competitor"
        sections={TABS.map((t) => ({ view: t.id, label: localizeCompetitorCopy(t.label, uiText) }))}
        active={tab}
        onSelect={setTab}
        tools={
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-[30px] shrink-0 items-center gap-2 rounded-lg border border-border px-2.5 text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
          >
            <Search className="size-3.5" aria-hidden="true" />
            {uiText('m_bce0641417')}
            <kbd className="rounded border border-border bg-muted px-1.5 font-mono text-xs">/</kbd>
          </button>
        }
        phoneTools={
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label={uiText('search_competitors_102302e')}
            title={uiText('search_competitors_102302e')}
            className="flex size-[44px] items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
          >
            <Search className="size-4" aria-hidden="true" />
          </button>
        }
      />

      <div className="flex-1 overflow-auto">
        {tab === 'overview' ? (
          <CompetitiveReportView
            brandId={brandId}
            scan={scan}
            onManageCompetitors={() => setTab('competitors')}
          />
        ) : null}

        {tab === 'inspiration' ? (
          <InspirationBrowser
            brandId={brandId}
            defaultSource="organic"
            showRail
            showSync
            onManageCompetitors={() => setTab('competitors')}
          />
        ) : null}

        {tab === 'boards' ? <BoardsPanel brandId={brandId} /> : null}

        {tab === 'competitors' ? <CompetitorsTab brandId={brandId} /> : null}
      </div>

      <CompetitorSearchPalette
        brandId={brandId}
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onSelectCompetitor={() => setTab('inspiration')}
        onTrackNew={() => setTab('competitors')}
      />
    </div>
  );
}

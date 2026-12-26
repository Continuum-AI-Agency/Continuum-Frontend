'use client';

import type { OrganicPerformanceSignal } from '@continuum/contracts';
import { ChevronDown, SquareArrowOutUpRight, Eye, Settings2 } from '@/components/icons';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useOpenPlannerDraft } from '@/components/organic/openPlannerDraft';
import { Button, buttonVariants } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Switch } from '@/components/ui/switch';
import type { AgentMentionSuggestion } from '@/lib/agent-references';
import { useGenerationSummaries } from '@/lib/organic/generationSummaries';
import { organicPlatformLabel } from '@/lib/organic/platforms';
import { useCalendarStore } from '@/lib/organic/store';
import {
  detectFindings,
  MONITOR_WATCHES,
  type MonitorFinding,
  type MonitorTrend,
  plannerToday,
} from './monitorModel';
import { useMonitorPreferences } from './monitorPreferences';
import { type FindingView, presentFinding, WATCH_LABELS } from './monitorPresentation';
import { useAccountReadings } from './useAccountReadings';

const FIRST_SHOWN = 4;
const NO_TRENDS: MonitorTrend[] = [];

type OrganicMonitorProps = {
  brandId: string;
  sessionId: string;
  userId: string;
  /** The account read for each platform. */
  accounts: Record<string, string>;
  trends: MonitorTrend[];
  signals?: OrganicPerformanceSignal[];
  /** Puts a request in the composer. Never sends it. */
  onPrepare: (text: string, references?: AgentMentionSuggestion[]) => void;
  disabled: boolean;
};

/** Things worth a look in this brand's planner and results, each with the evidence behind it. */
export function OrganicMonitor({
  brandId,
  sessionId,
  userId,
  accounts,
  trends: givenTrends,
  signals,
  onPrepare,
  disabled,
}: OrganicMonitorProps) {
  const t = useTranslations('organic');
  const locale = useLocale();
  // A caller's fresh empty list must not count as a change.
  const trends = givenTrends.length > 0 ? givenTrends : NO_TRENDS;
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [announcement, setAnnouncement] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const preferences = useMonitorPreferences({ userId, brandId, sessionId });
  const { isOn, isHidden } = preferences;

  const calendar = useCalendarStore(
    useShallow((state) => ({
      days: state.days,
      backlogDrafts: state.backlogDrafts,
      selectedTrendIds: state.selectedTrendIds,
      brandId: state.accountContext?.brandId ?? null,
      timeZone: state.accountContext?.timeZone ?? null,
    })),
  );
  // The panel already keeps this query warm, so reading it here sends nothing new.
  const { summaries } = useGenerationSummaries(brandId);
  const { readings, isReading, failedPlatforms, skippedPlatforms, retry } = useAccountReadings({
    brandId,
    accounts,
    active: open,
    wants: { kpis: isOn('declines'), posts: isOn('outliers') || isOn('outcomes') },
  });

  const plannerReady = calendar.brandId === brandId && calendar.days.length > 0;
  // Local checks compare every open draft; analytics results only add to them.
  const findings = useMemo(
    () =>
      detectFindings(
        {
          now,
          planner: plannerReady
            ? {
                days: calendar.days,
                backlogDrafts: calendar.backlogDrafts,
                selectedTrendIds: calendar.selectedTrendIds,
                today: plannerToday(now, calendar.timeZone),
              }
            : null,
          jobs: summaries,
          accounts: readings,
          trends,
          signals,
          isOn,
        },
        isHidden,
      ),
    [now, plannerReady, calendar, summaries, readings, trends, signals, isOn, isHidden],
  );
  const shown = showAll ? findings : findings.slice(0, FIRST_SHOWN);

  const hide = (message: string, change: () => void) => {
    change();
    setAnnouncement(message);
    // The pressed button leaves with its finding; focus stays in the list instead of the page.
    listRef.current?.focus();
  };

  const platformNames = (platforms: string[]) =>
    new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      platforms.map(organicPlatformLabel),
    );

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setNow(Date.now());
      }}
      className={open ? 'mb-2 w-full min-w-0' : 'mb-2 min-w-0'}
    >
      <CollapsibleTrigger
        render={<Button type="button" size="xs" variant="outline" className="max-w-full" />}
      >
        <Eye aria-hidden />
        <span className="truncate">{t('monitorTrigger', { count: findings.length })}</span>
        <ChevronDown aria-hidden className={open ? 'rotate-180' : undefined} />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <section aria-label={t('monitorTitle')} className="mt-2 flex min-w-0 flex-col gap-2">
          <p role="status" className="sr-only">
            {announcement}
          </p>
          <div ref={listRef} tabIndex={-1} className="min-w-0 outline-none">
            {shown.length > 0 ? (
              <ul className="flex min-w-0 flex-col divide-y divide-border rounded-lg border border-border">
                {shown.map((finding) => (
                  <FindingRow
                    key={finding.id}
                    finding={finding}
                    view={presentFinding(finding, t, locale)}
                    disabled={disabled}
                    onPrepare={onPrepare}
                    onDismiss={() =>
                      hide(t('monitorDismissed'), () => preferences.dismiss(finding.id))
                    }
                    onMute={(label) =>
                      hide(t('monitorMuted', { name: label }), () =>
                        preferences.mute(finding.muteKey, label),
                      )
                    }
                  />
                ))}
              </ul>
            ) : (
              !isReading && <p className="text-sm text-muted-foreground">{t('monitorEmpty')}</p>
            )}
          </div>
          {findings.length > FIRST_SHOWN && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="self-start"
              aria-expanded={showAll}
              onClick={() => setShowAll(!showAll)}
            >
              {showAll
                ? t('monitorShowFewer')
                : t('monitorShowMore', { count: findings.length - FIRST_SHOWN })}
            </Button>
          )}
          <div className="flex flex-col gap-1 text-xs text-muted-foreground">
            {isReading && <p>{t('monitorReading')}</p>}
            {!plannerReady && <p>{t('monitorPlannerUnread')}</p>}
            {failedPlatforms.length > 0 && (
              <p>
                {t('monitorUnread', { platforms: platformNames(failedPlatforms) })}{' '}
                <button type="button" className="underline underline-offset-2" onClick={retry}>
                  {t('monitorRetry')}
                </button>
              </p>
            )}
            {skippedPlatforms.length > 0 && (
              <p>{t('monitorSkipped', { platforms: platformNames(skippedPlatforms) })}</p>
            )}
          </div>
          <MonitorSettings preferences={preferences} />
        </section>
      </CollapsibleContent>
    </Collapsible>
  );
}

function FindingRow({
  finding,
  view,
  disabled,
  onPrepare,
  onDismiss,
  onMute,
}: {
  finding: MonitorFinding;
  view: FindingView;
  disabled: boolean;
  onPrepare: OrganicMonitorProps['onPrepare'];
  onDismiss: () => void;
  onMute: (label: string) => void;
}) {
  const t = useTranslations('organic');
  const openDraft = useOpenPlannerDraft();
  const titleId = useId();
  return (
    <li
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-1 p-2 text-sm [overflow-wrap:anywhere]"
    >
      <p className="text-xs text-muted-foreground">{t(WATCH_LABELS[finding.watch])}</p>
      <p id={titleId} className="break-words font-medium">
        {view.title}
      </p>
      <p className="break-words">
        <span className="font-medium">{t('monitorObserved')}</span> {view.observed}
      </p>
      {view.inferred && (
        <p className="break-words text-muted-foreground">
          <span className="font-medium">{t('monitorInferred')}</span> {view.inferred}
        </p>
      )}
      {(view.drafts.length > 0 || view.permalink) && (
        <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs">
          {view.drafts.map((draft) => (
            <button
              key={draft.id}
              type="button"
              className="max-w-full truncate underline underline-offset-2"
              onClick={() => openDraft(draft.id)}
            >
              {t('monitorOpenDraft', { name: draft.name })}
            </button>
          ))}
          {view.permalink && (
            <a
              href={view.permalink}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: 'link', size: 'xs', className: 'h-auto px-0' })}
            >
              {t('monitorOpenPost')}
              <SquareArrowOutUpRight aria-hidden />
            </a>
          )}
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-1">
        <Button
          type="button"
          size="xs"
          disabled={disabled}
          aria-describedby={titleId}
          className="h-auto min-h-6 max-w-full whitespace-normal"
          onClick={() => onPrepare(view.request, view.references)}
        >
          {view.action ?? t('monitorAct')}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          aria-describedby={titleId}
          title={t('monitorDismissHint')}
          onClick={onDismiss}
        >
          {t('monitorDismiss')}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          aria-describedby={titleId}
          title={t('monitorMuteHint')}
          onClick={() => onMute(view.title)}
        >
          {t('monitorMute')}
        </Button>
      </div>
    </li>
  );
}

function MonitorSettings({
  preferences,
}: {
  preferences: ReturnType<typeof useMonitorPreferences>;
}) {
  const t = useTranslations('organic');
  const id = useId();
  const { muted, dismissedCount, isOn, setWatch, unmute, restoreDismissed } = preferences;
  return (
    <Collapsible className="min-w-0">
      <CollapsibleTrigger render={<Button type="button" size="xs" variant="ghost" />}>
        <Settings2 aria-hidden />
        {t('monitorSettings')}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-1 flex min-w-0 flex-col gap-2 rounded-lg border border-border p-2 text-sm">
          <p className="text-xs text-muted-foreground">{t('monitorSettingsHint')}</p>
          <ul className="flex flex-col gap-2">
            {MONITOR_WATCHES.map((watch) => (
              <li key={watch} className="flex items-center justify-between gap-2">
                <span id={`${id}-${watch}`} className="min-w-0 break-words">
                  {t(WATCH_LABELS[watch])}
                </span>
                <Switch
                  size="sm"
                  aria-labelledby={`${id}-${watch}`}
                  checked={isOn(watch)}
                  onCheckedChange={(on) => setWatch(watch, on)}
                />
              </li>
            ))}
          </ul>
          {dismissedCount > 0 && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="self-start"
              onClick={restoreDismissed}
            >
              {t('monitorRestoreDismissed', { count: dismissedCount })}
            </Button>
          )}
          {muted.length > 0 && (
            <>
              <p className="text-xs text-muted-foreground">{t('monitorMutedHeading')}</p>
              <ul className="flex min-w-0 flex-col gap-1">
                {muted.map((entry) => (
                  <li key={entry.key} className="flex min-w-0 items-center justify-between gap-2">
                    <span className="min-w-0 truncate" title={entry.label}>
                      {entry.label}
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-label={t('monitorUnmuteLabel', { name: entry.label })}
                      onClick={() => unmute(entry.key)}
                    >
                      {t('monitorUnmute')}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

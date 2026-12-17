'use client';

// The panel picker's use cases (owner request 2026-12-15): four ready panels a person opens, or
// makes when the brand has none yet — Lanzar una promo, Reporte semanal, Fatiga creativa and Bajar
// el costo por resultado. The Backend fills each with the modules that answer it for the platforms
// the brand links (only those with data), so making one takes a few seconds: the row says so.
// One the brand cannot have (it links none of the platforms the panel reads) says what to connect.

import {
  LIVE_USECASE_KEYS,
  type LiveUseCaseKey,
  type LiveUseCaseStatus,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import {
  CalendarRange,
  ChevronRight,
  Rocket,
  Spinner,
  TrendingDown,
  Zap,
} from '@/components/icons';
import { useToastContext } from '@/components/ui/ToastProvider';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { useLiveUseCases, useOpenUseCase } from './api';

export const USECASE_ICON: Record<LiveUseCaseKey, ReactNode> = {
  promo: <Rocket aria-hidden="true" />,
  weekly: <CalendarRange aria-hidden="true" />,
  fatigue: <Zap aria-hidden="true" />,
  cost: <TrendingDown aria-hidden="true" />,
};

type Need = 'any' | 'meta' | 'ads';
const NEEDS: Record<LiveUseCaseKey, Need> = {
  promo: 'any',
  weekly: 'any',
  fatigue: 'meta',
  cost: 'ads',
};

const ROW =
  'group flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--live-chrome-accent)] enabled:hover:bg-[var(--live-chrome-accent-soft)] disabled:cursor-default max-sm:min-h-[56px]';

/** What a failed open says: "nothing to show yet" is not an error the person caused. */
const failureKey = (error: unknown) =>
  error instanceof ApiError && error.payload?.error === 'usecase_empty'
    ? 'live_usecases_empty'
    : 'live_usecases_failed';

export function UseCasePicker({
  brandId,
  onOpened,
}: {
  brandId: string;
  onOpened: (canvasId: string) => void;
}) {
  const t = useTranslations('dashboard');
  const toast = useToastContext();
  const list = useLiveUseCases(brandId);
  const open = useOpenUseCase(brandId);
  const statuses = new Map<LiveUseCaseKey, LiveUseCaseStatus>(
    (list.data ?? []).map((status) => [status.key, status]),
  );
  const pending = open.isPending ? open.variables : null;

  const choose = (key: LiveUseCaseKey) =>
    open.mutate(key, {
      onSuccess: (response) => onOpened(response.canvas.id),
      onError: (error) => toast?.show({ title: t(failureKey(error)), variant: 'error' }),
    });

  return (
    <section className="flex flex-col gap-1" data-testid="live-usecases">
      <h3 className="px-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {t('live_usecases_heading')}
      </h3>
      <ul className="flex flex-col">
        {LIVE_USECASE_KEYS.map((key) => {
          const status = statuses.get(key);
          const unavailable = status ? !status.available : false;
          const busy = pending === key;
          const action = !status
            ? null
            : status.canvasId
              ? status.archived
                ? t('live_usecases_restore')
                : t('live_usecases_open')
              : t('live_usecases_create');
          return (
            <li key={key}>
              <button
                type="button"
                className={ROW}
                disabled={unavailable || open.isPending}
                aria-busy={busy || undefined}
                onClick={() => choose(key)}
                data-testid="live-usecase"
                data-usecase={key}
                data-state={
                  unavailable
                    ? 'unavailable'
                    : status?.canvasId
                      ? 'made'
                      : status
                        ? 'new'
                        : 'loading'
                }
              >
                <span
                  className={cn(
                    'inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)] [&_svg]:size-[16px] [&_svg]:stroke-[1.75]',
                    unavailable && 'bg-muted text-muted-foreground',
                  )}
                >
                  {USECASE_ICON[key]}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      'truncate text-[13px] font-medium text-[var(--live-chrome-ink)]',
                      unavailable && 'text-muted-foreground',
                    )}
                  >
                    {t(`live_usecases_${key}_title`)}
                  </span>
                  <span className="text-[12px] leading-snug text-muted-foreground">
                    {busy
                      ? t('live_usecases_building')
                      : unavailable
                        ? t(`live_usecases_needs_${NEEDS[key]}`)
                        : t(`live_usecases_${key}_body`)}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-[12px] font-medium text-[var(--live-chrome-ink-muted)] group-enabled:group-hover:text-[var(--live-chrome-accent-ink)]">
                  {busy ? (
                    <Spinner className="size-4 animate-spin" aria-hidden="true" />
                  ) : unavailable ? null : (
                    <>
                      {action}
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

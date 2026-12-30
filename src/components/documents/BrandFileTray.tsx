'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { ArrowUpFromLine, Check, RotateCw, X } from '@/components/icons';
import { MAX_DOCUMENT_MB } from '@/lib/documents/uploadLimits';
import { cn } from '@/lib/utils';
import { formatBytes } from './types';

// Continuum UploadFiles uses a folded corner and a segmented meter. The row is
// shared across selection, transfer and indexing so each stage names its work.
export function BrandFileTray({
  sources,
  active,
  onBrowse,
  children,
  disabled,
}: {
  sources?: ReactNode;
  active: boolean;
  onBrowse: () => void;
  children?: ReactNode;
  disabled?: boolean;
}) {
  const t = useTranslations('onboarding');
  return (
    <div className="min-w-0 rounded-2xl border border-foreground/15 bg-foreground/[.025] p-1 shadow-sm backdrop-blur-xl dark:bg-slate-900/50 dark:bg-[radial-gradient(ellipse_at_25%_110%,rgb(99_126_160_/_0.28),transparent_65%)] dark:shadow-lg">
      <div className="flex min-h-10 items-center justify-between gap-2 px-3">
        <span className="text-sm font-medium text-foreground">{t('xpUploadTitle')}</span>
        {sources}
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={onBrowse}
        className={cn(
          'group flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-foreground/20 px-3 py-5 text-sm text-foreground outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring motion-safe:transition-colors',
          active && 'border-orange-400 bg-orange-400/10',
        )}
        style={{
          backgroundImage:
            'repeating-linear-gradient(30deg,transparent 0 10px,color-mix(in srgb,currentColor 4%,transparent) 10px 11px)',
        }}
      >
        <span className="mb-1 grid size-8 place-items-center rounded-lg border border-foreground/20 bg-background/75 shadow-sm motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5">
          <ArrowUpFromLine className="size-4" aria-hidden />
        </span>
        <span>
          {t('xpDrop')}{' '}
          <span className="text-orange-700 underline decoration-orange-500/70 underline-offset-4 dark:text-orange-400">
            {t('xpBrowse')}
          </span>
        </span>
        <span className="font-mono text-[12px] uppercase tracking-wide text-muted-foreground">
          {t('xpLimit', { size: MAX_DOCUMENT_MB })}
        </span>
      </button>
      <ul className="mt-1 grid max-h-64 grid-cols-1 gap-1 overflow-y-auto empty:hidden">
        {children}
      </ul>
    </div>
  );
}

export function BrandFileRow({
  name,
  bytes,
  statusLabel,
  tone,
  loaded,
  percent,
  onRemove,
  onRetry,
  children,
  transferring = false,
}: {
  children?: ReactNode;
  name: string;
  bytes?: number | null;
  statusLabel: string;
  tone?: 'success' | 'error' | 'neutral' | 'progress';
  loaded?: number;
  percent?: number | null;
  onRemove?: () => void;
  onRetry?: () => void;
  transferring?: boolean;
}) {
  const t = useTranslations('onboarding');
  const ui = useTranslations('common');
  const locale = useLocale();
  const extension = name.includes('.') ? name.split('.').pop()?.slice(0, 4).toUpperCase() : '';
  const progress = percent == null ? null : Math.min(100, Math.max(0, Math.floor(percent)));
  const action =
    'grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <li className="group flex min-w-0 items-center gap-3 rounded-xl border border-foreground/10 bg-card/90 px-3 py-3 shadow-sm motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 dark:bg-zinc-900/90">
      <span
        aria-hidden
        className={cn(
          'relative grid h-10 w-9 shrink-0 place-items-end rounded-md pb-1 font-mono text-[12px] font-semibold tracking-tight text-white [clip-path:polygon(0_0,calc(100%-9px)_0,100%_9px,100%_100%,0_100%)]',
          extension === 'PDF'
            ? 'bg-rose-600'
            : extension === 'DOCX'
              ? 'bg-blue-600'
              : extension === 'XLSX' || extension === 'CSV'
                ? 'bg-emerald-700'
                : 'bg-violet-600',
        )}
      >
        <i className="absolute top-0 right-0 size-[9px] rounded-bl-sm bg-white/60" />
        <span className="w-full text-center">{extension}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={name}>
          {name}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[12px] uppercase text-muted-foreground">
          {bytes != null && (
            <span>
              {loaded != null && formatBytes(loaded, locale) + ' / '}
              {formatBytes(bytes, locale)}
            </span>
          )}
          <span
            className={cn(
              'break-words',
              tone === 'success' && 'text-emerald-700 dark:text-emerald-400',
              tone === 'error' && 'normal-case text-destructive',
            )}
          >
            {tone === 'success' && <Check className="mr-1 inline size-3" aria-hidden />}
            {statusLabel}
          </span>
        </div>
        {progress != null && (
          <div className="mt-1 flex items-center gap-2">
            <div
              aria-hidden
              className="h-2.5 flex-1 bg-foreground/15"
              style={{
                maskImage: 'repeating-linear-gradient(to right, black 0 2px, transparent 2px 5px)',
              }}
            >
              <div
                className="h-full bg-orange-500 motion-safe:transition-[width]"
                style={{ width: progress + '%' }}
              />
            </div>
            <span className="font-mono text-[12px] tabular-nums text-muted-foreground">
              {progress}%
            </span>
          </div>
        )}
      </div>
      {children}
      {onRetry && (
        <button
          type="button"
          className={action}
          onClick={onRetry}
          aria-label={ui('documentRetryUpload')}
        >
          <RotateCw className="size-4" aria-hidden />
        </button>
      )}
      {onRemove && (
        <button
          type="button"
          className={action}
          onClick={onRemove}
          aria-label={transferring ? t('xpCancelFile', { name }) : t('xpRemoveFile', { name })}
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </li>
  );
}

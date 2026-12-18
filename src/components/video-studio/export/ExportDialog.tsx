'use client';

import {
  buildLibraryAssetHref,
  editorRenderBlockers,
  exportPresetWarnings,
  PLATFORM_EXPORT_PRESET_IDS,
  PLATFORM_EXPORT_PRESETS,
  type PlatformExportPresetId,
  platformExportPresetIdSchema,
  type VideoEditorOpOutput,
} from '@continuum/contracts';
import { Download, ExternalLink, RotateCcw, TriangleAlert } from 'lucide-react';
import { useTranslations, useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { getClientId } from '@/lib/client-render/clientId';
import { probeClientRenderCapabilities } from '@/lib/client-render/capabilities';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useStudioMetadata } from '@/StudioCanvas/hooks/useStudioMetadata';
import type { VideoStudioContext } from '../types';
import { exportRunning, useVariantExports, type VariantExport } from './variantExports';

type ExportStatus = VideoEditorOpOutput<'export_status'>;
type Fit = 'cover' | 'contain';
type Scope = 'one' | 'all';

const POLL_START_MS = 1_000;
const POLL_MAX_MS = 8_000;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

function VariantExportRow({ row, onRetry }: { row: VariantExport; onRetry: () => void }) {
  const translateUi = useUiTranslations('studio');

  const progress = row.progress !== undefined ? Math.round(row.progress * 100) : null;
  return (
    <li
      className="flex flex-col gap-1.5 rounded-md border p-2"
      data-variant={row.label}
      data-state={row.state}
    >
      <div className="flex items-center gap-2 text-xs">
        <span className="w-4 shrink-0 font-semibold">{row.label}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{row.title}</span>
        {row.state === 'completed' ? (
          <>
            {row.downloadUrl ? (
              <a
                href={row.downloadUrl}
                download
                className={buttonVariants({ size: 'sm', className: 'h-7 text-xs' })}
              >
                <Download data-icon="inline-start" /> {translateUi('download_d6eafe82')} {row.label}
              </a>
            ) : null}
            {row.assetId ? (
              <Link
                href={buildLibraryAssetHref({ assetId: row.assetId })}
                aria-label={translateUi('open_value0_in_library_4c0112e2', {
                  value0: String(row.label),
                })}
                className={buttonVariants({ size: 'sm', variant: 'outline', className: 'h-7' })}
              >
                <ExternalLink className="size-3.5" />
              </Link>
            ) : null}
          </>
        ) : row.state === 'failed' ? (
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onRetry}>
            <RotateCcw data-icon="inline-start" /> {translateUi('retry_942087cc')} {row.label}
          </Button>
        ) : null}
      </div>
      {exportRunning(row) ? (
        <div className="flex items-center gap-2">
          <Progress value={progress} className="flex-1" />
          <span className="w-24 shrink-0 text-right text-2xs text-muted-foreground">
            {row.state === 'running'
              ? translateUi('rendering_e2fe3539')
              : row.state === 'queued'
                ? translateUi('queued_661ff40a')
                : translateUi('starting_aeed4d26')}
            {progress !== null ? ` · ${progress}%` : '…'}
          </span>
        </div>
      ) : null}
      {row.state === 'failed' && row.error ? (
        <p className="flex items-start gap-1.5 text-2xs text-destructive">
          <TriangleAlert className="mt-px size-3 shrink-0" aria-hidden />
          {row.error}
        </p>
      ) : null}
    </li>
  );
}

// Platform-preset export (top bar): set_format reframes to the preset, export renders it
// on the render service into the Library, export_status reports until it lands. A project
// drafted from a brief can export every variant at once (see variantExports).
export function ExportDialog({
  studio,
  open,
  onOpenChange,
  allVariants = false,
}: {
  studio: VideoStudioContext;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opens on every variant of the brief family instead of this cut alone. */
  allVariants?: boolean;
}): React.ReactNode {
  const registryText = useStudioMetadata();

  const translateUi = useUiTranslations('studio');

  const uiText = useTranslations('common');
  const family = Boolean(studio.project.brief);
  const [scope, setScope] = useState<Scope>(allVariants ? 'all' : 'one');
  const all = family && scope === 'all';
  const variants = useVariantExports(studio, open && all);
  const current = platformExportPresetIdSchema.safeParse(studio.project.exportSettings.presetId);
  const [preset, setPreset] = useState<PlatformExportPresetId>(
    current.success ? current.data : 'tiktok',
  );
  const [fit, setFit] = useState<Fit>('cover');
  const [browser, setBrowser] = useState(false);
  const [starting, setStarting] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<ExportStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const runOpRef = useRef(studio.runOp);
  useEffect(() => {
    runOpRef.current = studio.runOp;
  }, [studio.runOp]);

  // Poll with backoff while the dialog is open; a closed dialog resumes on reopen.
  useEffect(() => {
    if (!jobId || !open) return;
    let cancelled = false;
    let delay = POLL_START_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const next = await runOpRef.current('export_status', { jobId });
        if (cancelled) return;
        setStatus(next);
        if (next.state === 'completed' || next.state === 'failed') return;
      } catch (pollError) {
        if (cancelled) return;
        setError(errorText(pollError));
      }
      delay = Math.min(delay * 1.5, POLL_MAX_MS);
      timer = setTimeout(tick, delay);
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, open]);

  const blockers = editorRenderBlockers(studio.project);
  const warnings = exportPresetWarnings(preset, studio.project.durationSec);
  const variantsBusy = variants.rows.some(exportRunning);
  const busy =
    starting ||
    variantsBusy ||
    (jobId !== null && status?.state !== 'completed' && status?.state !== 'failed');

  const startExport = async () => {
    setStarting(true);
    setError(null);
    setStatus(null);
    setJobId(null);
    try {
      let browserClientId: string | undefined;
      if (browser) {
        const capabilities = await probeClientRenderCapabilities();
        const id = getClientId();
        if (
          !capabilities.webCodecs ||
          !capabilities.avc ||
          !capabilities.aac ||
          !id.startsWith('browser-') ||
          getClientId() !== id
        ) {
          throw new Error(uiText('this_browser_can_t_render_video_3477598'));
        }
        browserClientId = id;
      }
      await studio.runOp('set_format', { preset, fit });
      const started = await studio.runOp('export', {
        preset,
        ...(browserClientId ? { browserClientId } : {}),
      });
      setJobId(started.jobId);
    } catch (startError) {
      setError(errorText(startError));
    } finally {
      setStarting(false);
    }
  };

  const progress = status?.progress !== undefined ? Math.round(status.progress * 100) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl" data-testid="video-studio-export-dialog">
        <DialogHeader>
          <DialogTitle>{uiText('export_3664895')}</DialogTitle>
          <DialogDescription>
            {translateUi('pick_where_it_s_going_the_timeline__d75a0150')}
          </DialogDescription>
        </DialogHeader>

        {family ? (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            aria-label={translateUi('what_to_export_c5d8660a')}
            value={scope}
            onValueChange={(value) => {
              const next: string = value;
              if (next === 'one' || next === 'all') setScope(next);
            }}
          >
            <ToggleGroupItem value="one" disabled={busy}>
              {translateUi('this_cut_e59af306')}
            </ToggleGroupItem>
            <ToggleGroupItem value="all" disabled={busy}>
              {translateUi('all_variants_9b016a7a')}
            </ToggleGroupItem>
          </ToggleGroup>
        ) : null}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PLATFORM_EXPORT_PRESET_IDS.map((id) => {
            const card = PLATFORM_EXPORT_PRESETS[id];
            const selected = id === preset;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                disabled={busy}
                onClick={() => setPreset(id)}
                className={cn(
                  'flex items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent disabled:opacity-60',
                  selected && 'border-primary ring-1 ring-primary',
                )}
                data-testid={`export-preset-${id}`}
              >
                <span
                  aria-hidden
                  className="w-6 shrink-0 rounded-sm border-2 border-current opacity-60"
                  style={{ aspectRatio: `${card.width} / ${card.height}` }}
                />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{registryText(card.label)}</span>
                  <span className="text-xs text-muted-foreground">
                    {card.width}×{card.height}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">{translateUi('framing_4de57f8f')}</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={fit}
            onValueChange={(value) => {
              const next: string = value;
              if (next === 'cover' || next === 'contain') setFit(next);
            }}
          >
            <ToggleGroupItem value="cover" disabled={busy}>
              {translateUi('fill_crop_2e3a0f02')}
            </ToggleGroupItem>
            <ToggleGroupItem value="contain" disabled={busy}>
              {translateUi('fit_letterbox_1b0f383d')}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        {!all ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="export-on-device" className="text-sm">
                {uiText('use_this_device_to_render_b69fdd3')}
              </label>
              <Switch
                id="export-on-device"
                checked={browser}
                onCheckedChange={setBrowser}
                disabled={busy}
              />
            </div>
            {browser ? (
              <p className="text-xs text-muted-foreground">{uiText('m_b70a801756')}</p>
            ) : null}
          </div>
        ) : null}

        {warnings.map((warning) => (
          <p key={warning} className="text-xs text-amber-600 dark:text-amber-500">
            {warning}
          </p>
        ))}

        {blockers.length > 0 ? (
          <ul className="flex flex-col gap-1 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
            {blockers.map((blocker) => (
              <li key={blocker} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {blocker}
              </li>
            ))}
          </ul>
        ) : null}

        {all ? (
          <ul className="flex flex-col gap-1.5" data-testid="export-variants">
            {variants.rows.map((row) => (
              <VariantExportRow
                key={row.projectId}
                row={row}
                onRetry={() => void variants.exportOne(row.projectId, preset, fit)}
              />
            ))}
            {variants.listError ? (
              <li className="text-xs text-destructive">{variants.listError}</li>
            ) : null}
          </ul>
        ) : null}

        {!all && jobId && status?.state !== 'completed' && status?.state !== 'failed' ? (
          <div className="flex flex-col gap-1.5">
            <Progress value={progress} />
            <span className="text-xs text-muted-foreground">
              {status?.state === 'running'
                ? translateUi('rendering_e2fe3539')
                : translateUi('queued_661ff40a')}
              {progress !== null ? ` · ${progress}%` : '…'}
            </span>
          </div>
        ) : null}

        {!all && status?.state === 'completed' ? (
          <div className="flex flex-wrap items-center gap-2" data-testid="export-complete">
            {status.downloadUrl ? (
              <a href={status.downloadUrl} download className={buttonVariants()}>
                <Download data-icon="inline-start" /> {translateUi('download_mp4_4ec38a29')}
              </a>
            ) : null}
            {status.assetId ? (
              <Link
                href={buildLibraryAssetHref({ assetId: status.assetId })}
                className={buttonVariants({ variant: 'outline' })}
              >
                <ExternalLink data-icon="inline-start" /> {translateUi(
                  'open_in_library_c0a66bb6',
                )}{' '}
              </Link>
            ) : null}
          </div>
        ) : null}

        {!all && (status?.state === 'failed' || error) ? (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {status?.error ?? error}
          </p>
        ) : null}

        <DialogFooter>
          {all ? (
            <Button
              onClick={() => variants.exportAll(preset, fit)}
              disabled={busy || variants.rows.length === 0}
              data-testid="export-all-start"
            >
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {translateUi('export_value0_variants_for_value1_25770b02', {
                value0: String(variants.rows.length),
                value1: String(registryText(PLATFORM_EXPORT_PRESETS[preset].label)),
              })}
            </Button>
          ) : (
            <Button
              onClick={() => void startExport()}
              disabled={busy || blockers.length > 0}
              data-testid="export-start"
            >
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {status?.state === 'completed'
                ? translateUi('export_again_8bed251d')
                : translateUi('export_for_value0_d852a820', {
                    value0: String(registryText(PLATFORM_EXPORT_PRESETS[preset].label)),
                  })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

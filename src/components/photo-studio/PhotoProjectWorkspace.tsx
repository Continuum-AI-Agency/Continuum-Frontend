'use client';

// The standalone photo editor: the Canvas's Layer Editor over one saved document, and the page
// behind it where the result is exported. The export is always drawn from the document this page
// holds, never kept from an earlier Compose, so a file can not be older than the layers.

import { ArrowLeft, ArrowDownToLine, FolderPlus, Spinner, SquarePen } from '@/components/icons';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { Link } from '@/i18n/navigation';
import { loadPhotoProject, savePhotoProject } from '@/lib/api/photoProjects.client';
import { LayerEditorDialog } from '@/StudioCanvas/nodes/layerEditor/LayerEditorDialog';
import { downloadBlobAsset } from '@/StudioCanvas/utils/downloadAsset';
import type { LayerSource } from '@/StudioCanvas/utils/layers/layerSources';
import {
  encodePhoto,
  PHOTO_FORMATS,
  type PhotoFormat,
  renderPhoto,
  savePhotoToLibrary,
} from './photoExport';
import type { PhotoProject } from './photoProject';
import { createPhotoSaveQueue, type PhotoSaveState } from './photoSaveQueue';
import { usePhotoErrorMessage } from './usePhotoErrorMessage';

// Every layer comes from a stored file; there is no canvas node to be wired to.
const NO_SOURCES: readonly LayerSource[] = [];

type Loaded = { project: PhotoProject; load: number };

export function PhotoProjectWorkspace({
  projectId,
  brandId,
}: {
  projectId: string;
  brandId: string;
}) {
  const errorText = usePhotoErrorMessage();
  const t = useTranslations('photo');
  const [load, setLoad] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    loadPhotoProject({ brandId, projectId }).then(
      (project) => {
        if (!cancelled) setLoaded({ project, load });
      },
      (caught: unknown) => {
        if (!cancelled) setError(caught);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [brandId, projectId, load]);

  const reload = useCallback(() => setLoad((count) => count + 1), []);

  if (error) {
    return (
      <div className="flex h-[var(--app-content-h)] flex-col items-center justify-center gap-3 text-sm">
        <p role="alert">{errorText(error)}</p>
        <Button type="button" size="sm" variant="outline" onClick={reload}>
          {t('tryAgain')}
        </Button>
      </div>
    );
  }
  if (!loaded) {
    return (
      <div className="flex h-[var(--app-content-h)] items-center justify-center text-muted-foreground">
        <Spinner className="size-4 animate-spin" aria-label={t('loading')} />
      </div>
    );
  }
  return <PhotoProjectEditor key={loaded.load} loaded={loaded} onReload={reload} />;
}

function PhotoProjectEditor({ loaded, onReload }: { loaded: Loaded; onReload: () => void }) {
  const { project } = loaded;
  const { brandId, projectId, title } = project;
  const t = useTranslations('photo');
  const errorText = usePhotoErrorMessage();
  const { show } = useToast();

  const [document, setDocument] = useState(project.document);
  const [output, setOutput] = useState(project.output);
  const [saveState, setSaveState] = useState<PhotoSaveState>({ status: 'saved' });
  // A reload answers a conflict: land on the page that explains it, not back in the editor.
  const [editing, setEditing] = useState(loaded.load === 0);
  const [queue] = useState(() =>
    createPhotoSaveQueue({
      updatedAt: project.updatedAt,
      save: async (change, expectedUpdatedAt) => {
        const saved = await savePhotoProject({ brandId, projectId, expectedUpdatedAt, ...change });
        setOutput(saved.output);
        return saved;
      },
      onState: setSaveState,
    }),
  );

  // The editor covers this page, so a save that stops is announced on top of it. A conflict also
  // closes it: nothing more can be saved until the person picks a copy.
  useEffect(() => {
    if (saveState.status === 'conflict') setEditing(false);
    if (saveState.status === 'missing_source') {
      show({
        title: t('notSaved'),
        description: t('missingSource', { layers: saveState.layerNames.join(', ') }),
        variant: 'warning',
        dedupeKey: 'photo-save',
      });
    }
    if (saveState.status === 'failed') {
      show({
        title: t('notSaved'),
        description: t('requestFailed'),
        variant: 'error',
        dedupeKey: 'photo-save',
        action: { label: t('tryAgain'), onClick: () => void queue.flush() },
      });
    }
  }, [queue, saveState, show, t]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (queue.hasUnsaved()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [queue]);

  const [rendered, setRendered] = useState<{ png: Blob; url: string } | null>(null);
  const [renderError, setRenderError] = useState<unknown>(null);
  useEffect(() => {
    if (editing) return;
    let cancelled = false;
    let url: string | null = null;
    setRendered(null);
    setRenderError(null);
    // Next task, not now: closing the editor flushes its last edit into `document` first, and
    // that second pass would throw this render away.
    const timer = setTimeout(() => {
      renderPhoto(document).then(
        (png) => {
          if (cancelled) return;
          url = URL.createObjectURL(png);
          setRendered({ png, url });
        },
        (caught: unknown) => {
          if (!cancelled) setRenderError(caught);
        },
      );
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [document, editing]);

  const [format, setFormat] = useState<PhotoFormat>('png');
  const [busy, setBusy] = useState<'download' | 'library' | 'resolve' | null>(null);

  const run = async (kind: NonNullable<typeof busy>, task: () => Promise<void>) => {
    setBusy(kind);
    try {
      await task();
    } catch (error) {
      show({ title: t('actionFailed'), description: errorText(error), variant: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const download = (png: Blob) =>
    run('download', async () => {
      downloadBlobAsset({ data: await encodePhoto(png, format), baseName: title });
    });

  const saveToLibrary = (png: Blob) =>
    run('library', async () => {
      // The Library file must have a saved document behind it, or it could not be reopened.
      if (!(await queue.flush())) return;
      const stored = await loadPhotoProject({ brandId, projectId });
      const next = await savePhotoToLibrary({
        brandId,
        title,
        file: await encodePhoto(png, format),
        format,
        previous: output,
        document: stored.document,
      });
      setOutput(next);
      if (await queue.push({ output: next })) show({ title: t('savedToLibrary') });
    });

  const keepMine = () =>
    run('resolve', async () => {
      const latest = await loadPhotoProject({ brandId, projectId });
      await queue.keepMine(latest.updatedAt, document);
    });

  return (
    <div className="flex h-[var(--app-content-h)] flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border/60 px-4 py-3">
        <Link
          href={`/library?assetId=${encodeURIComponent(project.source.assetId)}`}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          <ArrowLeft className="size-3.5" aria-hidden /> {t('backToLibrary')}
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h1>
        <span className="text-xs text-muted-foreground" role="status">
          {t(`save_${saveState.status}`)}
        </span>
        <Button
          type="button"
          size="sm"
          disabled={saveState.status === 'conflict'}
          onClick={() => setEditing(true)}
        >
          <SquarePen className="size-3.5" aria-hidden /> {t('editLayers')}
        </Button>
      </header>

      {saveState.status === 'conflict' ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 border-b border-border/60 bg-warning/10 px-4 py-3 text-sm"
        >
          <p className="min-w-0 flex-1">{t('conflictDescription')}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={onReload}
          >
            {t('loadLatest')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() => void keepMine()}
          >
            {t('keepMine')}
          </Button>
        </div>
      ) : null}

      <main className="flex min-h-0 flex-1 items-center justify-center bg-muted/30 p-6">
        {rendered ? (
          // biome-ignore lint/performance/noImgElement: a blob: URL of this tab's own render.
          <img src={rendered.url} alt={title} className="max-h-full max-w-full object-contain" />
        ) : renderError ? (
          <p role="alert" className="text-sm">
            {errorText(renderError)}
          </p>
        ) : (
          <Spinner
            className="size-4 animate-spin text-muted-foreground"
            aria-label={t('rendering')}
          />
        )}
      </main>

      <footer className="flex flex-wrap items-center gap-3 border-t border-border/60 px-4 py-3">
        <fieldset className="flex items-center gap-1" aria-label={t('format')}>
          {PHOTO_FORMATS.map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={option === format ? 'secondary' : 'ghost'}
              aria-pressed={option === format}
              onClick={() => setFormat(option)}
            >
              {t(`format_${option}`)}
            </Button>
          ))}
        </fieldset>
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">
          {format === 'jpeg' ? t('jpegHint') : null}
        </p>
        {output ? (
          <Link
            href={`/library?assetId=${encodeURIComponent(output.assetId)}`}
            title={t('videoHint')}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          >
            {t('openInLibrary')}
          </Link>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!rendered || busy !== null}
          onClick={() => rendered && void download(rendered.png)}
        >
          <ArrowDownToLine className="size-3.5" aria-hidden /> {t('download')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!rendered || busy !== null || saveState.status === 'conflict'}
          onClick={() => rendered && void saveToLibrary(rendered.png)}
        >
          {busy === 'library' ? (
            <Spinner className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <FolderPlus className="size-3.5" aria-hidden />
          )}
          {t('saveToLibrary')}
        </Button>
      </footer>

      <LayerEditorDialog
        open={editing}
        onOpenChange={setEditing}
        frame={document.frame}
        layers={document.layers}
        background={document.background}
        brandId={brandId}
        sources={NO_SOURCES}
        onPersist={(next) => {
          setDocument(next);
          void queue.push({ document: next });
        }}
        onCompose={async () => setEditing(false)}
      />
    </div>
  );
}

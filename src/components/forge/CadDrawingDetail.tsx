'use client';

import {
  type CadRefusalCode,
  type CadTemplateView,
  cadRefusalCodeOf,
  type TemplateSourceSummary,
} from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { type Fact, FactList } from '@/components/forge/FactList';
import { OpenInLibrary } from '@/components/forge/libraryState';
import { FORGE_STALE_MS, forgeQueryKeys } from '@/components/forge/queryKeys';
import { InlineRename, sourceDisplayName } from '@/components/forge/TemplateCard';
import {
  ArrowLeft,
  CalendarClock,
  FileText,
  Info,
  Layers2,
  LayoutTemplate,
  PencilRuler,
  Shapes,
  Trash2,
} from '@/components/icons';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cadLayers, cadPaperSize, cadSummary, cadTexts } from '@/lib/library/cadDrawing';
import { fetchCadTemplate, sceneProblem } from '@/lib/library/sceneTemplates';

// An AutoCAD drawing's sheet: what the file is, how much of it was read, and the words and sheets
// in it. Nothing renders a drawing yet, and the page says so before anything else.

/** Rows a list shows before it asks: a drawing can hold tens of thousands of texts. */
const FIRST_ROWS = 50;

const REFUSAL_KEYS = {
  autocad_version_unsupported: 'cadRefusalVersion',
  autocad_password_protected: 'cadRefusalPassword',
  autocad_not_a_drawing: 'cadRefusalNotDrawing',
  autocad_file_damaged: 'cadRefusalDamaged',
  autocad_too_large: 'cadRefusalTooLarge',
  autocad_source_refused: 'cadRefusalUnreadable',
} as const satisfies Record<CadRefusalCode, string>;

export function CadDrawingDetail({
  brandId,
  source,
  onBack,
  onRename,
  onRemove,
}: {
  brandId: string;
  source: TemplateSourceSummary;
  onBack: () => void;
  onRename: (title: string) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('forge');
  const { assetId } = source;
  const parsed = source.parseState === 'parsed';
  const drawing = useQuery({
    queryKey: [...forgeQueryKeys.sceneTemplate(brandId, assetId), source.versionId],
    queryFn: ({ signal }) => fetchCadTemplate(brandId, assetId, signal),
    enabled: parsed,
    staleTime: FORGE_STALE_MS.lists,
  });
  const refusal = cadRefusalCodeOf(source.parseError);

  return (
    <div className="flex flex-col divide-y divide-border">
      <header className="flex flex-wrap items-center justify-between gap-2 px-[var(--card-pad)] py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={onBack}>
            <ArrowLeft className="size-3.5" aria-hidden /> {t('templates_56b564b7')}
          </Button>
          <h2 className="min-w-0 text-base font-semibold">
            <InlineRename value={sourceDisplayName(source)} onRename={onRename} />
          </h2>
          <p className="truncate text-xs text-muted-foreground">{t('cadDrawing')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <OpenInLibrary brandId={brandId} assetId={assetId} />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5 text-destructive"
            onClick={onRemove}
          >
            <Trash2 className="size-3.5" aria-hidden /> {t('remove_c3812fc4')}
          </Button>
        </div>
      </header>

      {source.parseState === 'pending' || (parsed && drawing.isPending) ? (
        <p role="status" className="m-0 p-[var(--card-pad)] text-sm text-muted-foreground">
          {t('cadReading')}
        </p>
      ) : !parsed ? (
        <p role="alert" className="m-0 p-[var(--card-pad)] text-sm text-muted-foreground">
          {refusal ? t(REFUSAL_KEYS[refusal]) : (source.parseError ?? t('cadRefusalUnreadable'))}
        </p>
      ) : drawing.data ? (
        <DrawingBody view={drawing.data} />
      ) : (
        <div
          role="alert"
          className="flex flex-col items-start gap-2 p-[var(--card-pad)] text-sm text-destructive"
        >
          {sceneProblem(drawing.error).message}
          <Button size="sm" variant="outline" onClick={() => void drawing.refetch()}>
            {t('retry_942087cc')}
          </Button>
        </div>
      )}
    </div>
  );
}

function DrawingBody({ view }: { view: CadTemplateView }) {
  const t = useTranslations('forge');
  const format = useFormatter();
  const { drawing, externals } = view;
  const summary = cadSummary(drawing);
  const layers = cadLayers(view);
  const { attributes, texts } = cadTexts(view.fields);
  const facts: Fact[] = [
    { icon: FileText, label: t('cadRelease'), value: summary.release },
    {
      icon: PencilRuler,
      label: t('cadUnits'),
      value: t('cadUnitName', { unit: summary.units ?? 'unset' }),
    },
    {
      icon: LayoutTemplate,
      label: t('cadSheets'),
      value: summary.sheets ? format.number(summary.sheets.length) : t('cadNotRead'),
      numeric: summary.sheets !== null,
    },
    {
      icon: Layers2,
      label: t('layers_0bcd66e6'),
      value: format.number(summary.layerCount),
      numeric: true,
    },
    {
      icon: Shapes,
      label: t('cadObjectsRead'),
      value: t('cadObjectsReadOf', { read: summary.objectsRead, total: summary.objects }),
      numeric: true,
    },
    ...(drawing.updated
      ? [{ icon: CalendarClock, label: t('cadLastSaved'), value: drawing.updated, numeric: true }]
      : []),
  ];

  return (
    <>
      <div className="flex flex-col gap-4 p-[var(--card-pad)]">
        {/* A standing fact, not an interruption: the default role would announce it as one. */}
        <Alert role="note">
          <Info aria-hidden />
          <AlertTitle>{t('cadCannotRender')}</AlertTitle>
          <AlertDescription>{t('cadCannotRenderDetail')}</AlertDescription>
        </Alert>
        <FactList facts={facts} />
        {summary.unread.length ? (
          <p className="m-0 text-xs text-muted-foreground">
            {t('cadUnread', {
              types: format.list(
                summary.unread
                  .slice(0, 8)
                  .map(({ type, count }) => `${type} (${format.number(count)})`),
                { type: 'unit' },
              ),
              more: Math.max(0, summary.unread.length - 8),
            })}
          </p>
        ) : null}
        {summary.objectsDamaged > 0 ? (
          <p className="m-0 text-xs text-muted-foreground">
            {t('cadDamaged', { count: summary.objectsDamaged })}
          </p>
        ) : null}
        {drawing.headerRefused ? (
          <p className="m-0 text-xs text-muted-foreground">{t('cadHeaderRefused')}</p>
        ) : null}
      </div>

      <Section
        title={t('cadSheets')}
        empty={summary.sheets ? t('cadNoSheets') : t('cadSheetsNotRead')}
        rows={summary.sheets ?? []}
        head={[t('cadName'), t('cadPaper'), t('cadViewports')]}
        row={(sheet, index) => (
          <TableRow key={`${index}:${sheet.name}`}>
            <TableCell className="font-medium">{sheet.name}</TableCell>
            <TableCell className="tabular-nums text-muted-foreground">
              {cadPaperSize(sheet) ?? '–'}
            </TableCell>
            <TableCell className="tabular-nums">{format.number(sheet.viewports)}</TableCell>
          </TableRow>
        )}
      />
      <Section
        title={t('cadAttributes')}
        empty={t('cadNoAttributes')}
        rows={attributes}
        head={[t('cadBlock'), t('cadTag'), t('cadValue')]}
        row={(attribute) => (
          <TableRow key={attribute.key}>
            <TableCell className="text-muted-foreground">{attribute.block}</TableCell>
            <TableCell className="font-medium">{attribute.tag}</TableCell>
            <TableCell className="whitespace-pre-wrap break-words">
              {attribute.value || '–'}
            </TableCell>
          </TableRow>
        )}
      />
      <Section
        title={t('cadTexts')}
        empty={t('cadNoTexts')}
        rows={texts}
        row={(text) => (
          <TableRow key={text.key}>
            <TableCell className="whitespace-pre-wrap break-words">{text.value}</TableCell>
          </TableRow>
        )}
      />
      <Section
        title={t('layers_0bcd66e6')}
        total={summary.layerCount}
        empty={t('cadNoLayers')}
        rows={layers}
        row={(layer, index) => (
          <TableRow key={`${index}:${layer.name}`}>
            <TableCell>
              <span className="flex items-center gap-2">
                {layer.name}
                {layer.visible === false ? (
                  <Badge variant="secondary">{t('cadLayerHidden')}</Badge>
                ) : null}
              </span>
            </TableCell>
          </TableRow>
        )}
      />
      {externals.length ? (
        <Section
          title={t('cadExternals')}
          empty=""
          rows={externals}
          row={(external, index) => (
            <TableRow key={`${index}:${external.path}`}>
              <TableCell className="break-all">{external.path || external.node}</TableCell>
            </TableRow>
          )}
        />
      ) : null}
    </>
  );
}

function Section<Row>({
  title,
  empty,
  rows,
  total = rows.length,
  head,
  row,
}: {
  title: string;
  empty: string;
  rows: readonly Row[];
  /** The drawing's own count, when the list the parser sent was cut. */
  total?: number;
  head?: string[];
  row: (row: Row, index: number) => ReactNode;
}) {
  const t = useTranslations('forge');
  const format = useFormatter();
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-2 p-[var(--card-pad)]">
      <h3 className="m-0 flex items-center gap-2 text-sm font-medium">
        {title}
        {total ? (
          <span className="font-normal tabular-nums text-muted-foreground">
            {format.number(total)}
          </span>
        ) : null}
      </h3>
      {rows.length ? (
        <Table className="text-xs">
          {head ? (
            <TableHeader>
              <TableRow>
                {head.map((label) => (
                  <TableHead key={label}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
          ) : null}
          <TableBody>{shown.map(row)}</TableBody>
        </Table>
      ) : (
        <p className="m-0 text-xs text-muted-foreground">{empty}</p>
      )}
      {rows.length > shown.length ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setAll(true)}
        >
          {t('cadShowAll', { count: rows.length })}
        </Button>
      ) : null}
      {all && total > rows.length ? (
        <p className="m-0 text-xs text-muted-foreground">
          {t('cadMoreInFile', { count: total - rows.length })}
        </p>
      ) : null}
    </section>
  );
}

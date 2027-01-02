'use client';

import {
  API_RENDER_MEDIA_LIST_MAX,
  type ApiRenderDeliveryTarget,
  type ApiRenderFitReport,
  type ApiRenderFitVerdict,
  type ApiRenderInputValue,
  type ApiRenderJob,
  type ApiRenderTemplateContract,
  type ApiRenderVariable,
  checkAssetSwap,
  classifyLibraryFile,
  clipRequirement,
  FORGE_RENDER_SET_MAX_DESCENDANT_DEPTH,
  type ForgeRenderSetSettings,
  isLayerSwitch,
  type MediaAsset,
  readableLayerName,
} from '@continuum/contracts';
import type { DraggableAttributes, DraggableSyntheticListeners } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { type CellContext, flexRender, type Row, type Table } from '@tanstack/react-table';
import { useLocale as useUiLocale, useTranslations as useUiTranslations } from 'next-intl';
import {
  createContext,
  Fragment,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { BrandColorField } from '@/components/forge/BrandColorField';
import type { DataGridRowProps } from '@/components/forge/DataGrid';
import {
  adSetName,
  DeliveryTargetPicker,
  isUnresolvedTarget,
  type MetaPickerState,
  type ReplaceFormats,
} from '@/components/forge/DeliveryTargetPicker';
import { EncodeOverrideCell } from '@/components/forge/EncodeOverrideCell';
import { ActionMenuItems, rowActions, takeFocusAfter } from '@/components/forge/gridActions';
import { RatioGlyph } from '@/components/forge/RatioGlyph';
import { lookupLibraryAsset } from '@/components/forge/RenderRowsImport';
import { explainFinding, type LabelOf } from '@/components/forge/readinessCopy';
import { jobSteps } from '@/components/forge/renderJobChecks';
import {
  clipShortBy,
  effectiveEvidence,
  effectiveMedia,
  effectiveOutputIds,
  effectiveValues,
  hasSavedDefault,
  isDefaultValue,
  isEmptyInput,
  MAX_BATCH_ROWS,
  missingInputs,
  ownChangeCount,
  type RenderOverride,
  type RequestRow,
  type RequestRowMedia,
  type RowDrop,
  type RowStatus,
  renderOverrideCopy,
  rowBreadcrumb,
  seededValue,
  toPreflightDelivery,
} from '@/components/forge/renderRequestRows';
import {
  ArrowUpFromLine,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Ellipsis,
  GripVertical,
  type IconComponent,
  Image,
  Info,
  Library,
  Plus,
  RotateCcw,
  Spinner,
  Video,
  X,
} from '@/components/icons';
import { MediaSelectPopover } from '@/components/organic/primitives/MediaSelectPopover';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast-imperative';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { UiLocale } from '@/i18n/config';
import { formatDecimal } from '@/lib/format/decimal';
import { uploadMediaAsset } from '@/lib/library/uploadMediaAsset';
import { cn } from '@/lib/utils';
import { pickedPins } from '@/StudioCanvas/nodes/api-render/RenderVariableFields';

type ForgeText = ReturnType<typeof useUiTranslations<'forge'>>;

// The render-requests grid's cells, as module-level components.
//
// Why this file exists: react-table's `flexRender` does `createElement(columnDef.cell)`, so a
// cell function created inside the grid's render is a NEW component type on every keystroke —
// React unmounts the input you are typing in and focus drops. These components never change
// identity. Everything that changes per render (rows, errors, callbacks) reaches them through
// the table's `meta`, and the variable a column draws rides on its `columnDef.meta`.

const UNSET = '__unset__';

export type RequestRowActions = {
  /** `coalesce` names a stream of edits — typing in one field — that undo takes back as one step. */
  updateRow: (id: string, patch: (row: RequestRow) => RequestRow, coalesce?: string) => void;
  setValue: (id: string, key: string, value: ApiRenderInputValue | undefined) => void;
  clearValue: (id: string, key: string) => void;
  resetValue: (id: string, key: string) => void;
  pickMedia: (id: string, variable: ApiRenderVariable, assets: MediaAsset[]) => void;
  clearMedia: (id: string, key: string) => void;
  /** Child rows that inherit until changed. Focuses the first; the selection stays as it is. */
  fork: (ids: string[]) => void;
  /** A row straight after this one's subtree, under the same parent. */
  addRowBelow: (id: string) => void;
  duplicate: (ids: string[]) => void;
  /** Deletes at once, variations included, with Undo on the toast. */
  remove: (ids: string[]) => void;
  saveAsInputs: (id: string) => void;
  addRow: () => void;
  /** One row's value for `key` given to others — "Apply to selected" and fill-down. */
  applyValue: (key: string, fromId: string, toIds: string[]) => void;
  applyFormats: (fromId: string, toIds: string[]) => void;
  clearIn: (key: string, ids: string[]) => void;
  resetIn: (key: string, ids: string[]) => void;
  hideColumn: (columnId: string) => void;
  showAllColumns: () => void;
  /** Proposed rows into the set — with the proposed rows above them — or gone, with what is under them. */
  keepProposed: (ids: string[]) => void;
  discardProposed: (ids: string[]) => void;
  /** Opens the AI draft dialog for variations of this row, with `varyKeys` already ticked. */
  varyWithAi: (id: string, varyKeys?: string[]) => void;
  /** Drafts variations straight from a menu: no dialog, no brief to write. */
  generateWithAi: (args: { ids: string[]; count: number; varyKeys: string[] }) => void;
};

export type RequestGridMeta = {
  brandId: string;
  contract: ApiRenderTemplateContract;
  rows: RequestRow[];
  clientErrors: Map<string, Record<string, string>>;
  /** Fields the server fills from another (see `derivedFrom`); a source of lines takes several. */
  linkedFields?: ApiRenderVariable[];
  actions: RequestRowActions;
  /** Rows ticked for Render, in grid order — what "Apply to selected" writes to. */
  selectedIds: string[];
  hiddenColumns: number;
  /** A draft already running: the row menu's AI items say so rather than starting a second. */
  generating: boolean;
  /** Per row, per variable: does the value fit the design, from the Live kit (`useLiveFit`). */
  liveFit: ReadonlyMap<string, ReadonlyMap<string, ApiRenderFitVerdict>>;
  /** Per row, what the browser can tell about it (`rowStatusOf`): an edit asks the server nothing. */
  statuses?: ReadonlyMap<string, RowStatus>;
  /** A format's Live kit is still on its way: a row with nothing else to say is being measured. */
  fitLoading?: boolean;
  /**
   * Per row, the refusals a person may render through, each with what it is about. Not errors:
   * the row still renders once someone says so at Render.
   */
  calls?: ReadonlyMap<
    string,
    ReadonlyArray<{ override: RenderOverride; message: string; key?: string }>
  >;
  /** Where each row's renders go, and the set's default for rows with no target of their own. */
  destination?: DestinationMeta;
  /** Each rendered row's newest job, while the row is still what was rendered. */
  runs?: ReadonlyMap<string, ApiRenderJob>;
};

export type DestinationMeta = {
  meta: MetaPickerState;
  outputs: ReplaceFormats;
  /** The set's default ad set (new paused ads), or null: rows with no target go to the Library. */
  setDefault: ForgeRenderSetSettings['metaTarget'];
  onDeliveryChange: (rowId: string, delivery: ApiRenderDeliveryTarget | null) => void;
  onFormatChange: (rowId: string, outputId: string) => void;
};

export type VariableColumnMeta = { variable: ApiRenderVariable };

// react-table types `meta` as an empty interface; augmenting it globally would retype every
// other table in the app, so the one cast lives here.
const gridMeta = (table: Table<RequestRow>) => table.options.meta as RequestGridMeta;

/** What an empty cell renders: the brand's saved default, else the designer's own copy. */
const placeholderOf = (variable: ApiRenderVariable) =>
  typeof variable.defaultValue === 'string' || typeof variable.defaultValue === 'number'
    ? String(variable.defaultValue)
    : (variable.sample ?? undefined);

const isMedia = (variable: ApiRenderVariable) =>
  variable.kind === 'image' || variable.kind === 'video';

function fitTone(verdict: ApiRenderFitVerdict | null) {
  if (!verdict) return null;
  if (verdict.state === 'unknown')
    return { variant: 'muted' as const, text: '?', title: verdict.why };
  if (verdict.state === 'clipped') {
    const [l, t, r, b] = verdict.clippedPx ?? [0, 0, 0, 0];
    return { variant: 'warning' as const, text: 'Clips', title: `Clips ${l}/${t}/${r}/${b} px` };
  }
  return { variant: 'success' as const, text: 'Fits', title: verdict.why };
}

const secs = (value: number, locale: UiLocale) => `${formatDecimal(value, 1, locale)}s`;

function MediaPicker({
  variable,
  value,
  media,
  brandId,
  verdict,
  onPick,
  onClear,
}: {
  variable: ApiRenderVariable;
  value: ApiRenderInputValue | undefined;
  media: RequestRowMedia | undefined;
  brandId: string;
  verdict: ApiRenderFitVerdict | null;
  onPick: (assets: MediaAsset[]) => void;
  onClear: () => void;
}) {
  const translateUi = useUiTranslations('forge');
  const displayLocale = useUiLocale();

  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const pins = pickedPins(value);
  const fit = fitTone(pins.length ? verdict : null);
  const Kind = variable.kind === 'video' ? Video : Image;
  // An empty slot with a saved Library default renders that default, so it says so. The default
  // is a bare pin with no sidecar, so it shows the kind's icon rather than a thumbnail.
  const defaulted = isDefaultValue(variable, value);
  const picked = pins.length
    ? variable.multiple
      ? translateUi('mediaPickedCount', { count: pins.length })
      : (media?.name ?? translateUi('mediaPickedFallback'))
    : defaulted
      ? translateUi('default_21b111cb')
      : translateUi('choose_c7f93783');
  // A video slot plays a fixed stretch of its clip — the render keeps the layer's timing — so its
  // length rides in the field like a text budget does. A length the Library never stored is read
  // from the file's own metadata.
  const clip = variable.clip;
  const [measured, setMeasured] = useState<{ url: string; sec: number } | null>(null);
  const clipSec =
    media?.durationSec ?? (measured?.url === media?.clipUrl ? measured?.sec : undefined);
  const shortBy = pins.length ? clipShortBy(clip, clipSec) : null;
  // Same wording as the template editor's badge — one formatter, so the two cannot drift.
  const clipNeed = clipRequirement(clip)?.detail ?? null;
  // One line whatever was picked: a fixed-width anchor that truncates, controls that never wrap.
  return (
    <div className="flex items-center gap-1.5">
      <MediaSelectPopover
        brandProfileId={brandId}
        open={open}
        onOpenChange={setOpen}
        initialKind={variable.kind === 'video' ? 'video' : 'image'}
        maxSelectable={variable.multiple ? API_RENDER_MEDIA_LIST_MAX : 1}
        onAttachAssets={onPick}
        anchor={
          <button
            type="button"
            aria-label={`${pins.length ? translateUi('change_c0bf75bd') : translateUi('choose_c7f93783')} ${variable.label}`}
            title={
              [
                pins.length
                  ? picked
                  : defaulted
                    ? translateUi('templateDefaultChooseToReplace')
                    : null,
                clipNeed,
              ]
                .filter(Boolean)
                .join(' · ') || undefined
            }
            className="flex h-7 w-32 shrink-0 items-center gap-1.5 rounded-md border border-border/70 px-1.5 text-2xs text-muted-foreground hover:bg-muted/50"
            onClick={() => setOpen(true)}
          >
            {media?.thumbnailUrl ? (
              <img
                src={media.thumbnailUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className="size-5 shrink-0 rounded-sm object-cover"
              />
            ) : (
              <Kind className="size-3 shrink-0" aria-hidden />
            )}
            <span className="min-w-0 flex-1 truncate text-left">{picked}</span>
            {clip ? (
              <span
                className={cn(
                  'shrink-0 font-mono tabular-nums',
                  shortBy !== null && 'text-warning',
                )}
              >
                {clipRequirement(clip)?.chip}
              </span>
            ) : !pins.length ? (
              <Library className="size-3 shrink-0" aria-hidden />
            ) : null}
          </button>
        }
      />
      <input
        ref={fileInput}
        type="file"
        accept={variable.kind === 'video' ? 'video/*' : 'image/*'}
        aria-label={translateUi('upload_value0_d0166fa5', { value0: String(variable.label) })}
        className="sr-only"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const format = classifyLibraryFile({ fileName: file.name, mimeType: file.type });
          if (!format.accepted || format.originalKind !== variable.kind) {
            toast.error(
              translateUi('choose_an_value0_file_66ba4888', {
                value0: String(variable.kind === 'image' ? 'image' : 'video'),
              }),
            );
            return;
          }
          setUploading(true);
          try {
            const uploaded = await uploadMediaAsset({ file, brandId });
            const asset = await lookupLibraryAsset(brandId, uploaded.assetId);
            if (!asset || asset.kind !== variable.kind)
              throw new Error('Uploaded file is not ready in the Library.');
            onPick([asset]);
          } catch (error) {
            toast.error(
              error instanceof Error
                ? error.message
                : translateUi('could_not_upload_this_file_91efc96a'),
            );
          } finally {
            setUploading(false);
          }
        }}
      />
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label={translateUi('upload_value0_d0166fa5', { value0: String(variable.label) })}
        title={translateUi('upload_a_file_here_3cd8f22b')}
        disabled={uploading}
        className="shrink-0 text-muted-foreground"
        onClick={() => fileInput.current?.click()}
      >
        {uploading ? (
          <Spinner className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <ArrowUpFromLine className="size-3.5" aria-hidden />
        )}
      </Button>
      {clip && pins.length && clipSec === undefined && media?.clipUrl ? (
        // biome-ignore lint/a11y/useMediaCaption: read for its length, never shown
        <video
          src={media.clipUrl}
          preload="metadata"
          muted
          hidden
          onLoadedMetadata={(event) => {
            const sec = event.currentTarget.duration;
            if (Number.isFinite(sec) && media.clipUrl) setMeasured({ url: media.clipUrl, sec });
          }}
        />
      ) : null}
      {shortBy !== null && clipSec !== undefined && clip ? (
        <Badge
          variant="warning"
          title={translateUi('this_clip_is_value0_the_template_pl_7bdd3332', {
            value0: String(secs(clipSec, displayLocale)),
            value1: String(secs(clip.toSec, displayLocale)),
            value2: String(secs(shortBy, displayLocale)),
          })}
          className="shrink-0 px-1 py-0 text-2xs"
        >
          {' '}
          {translateUi('short_f5d61ead')}
        </Badge>
      ) : null}
      {fit ? (
        <Badge variant={fit.variant} title={fit.title} className="shrink-0 px-1 py-0 text-2xs">
          {fit.text}
        </Badge>
      ) : null}
      {pins.length ? (
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={translateUi('clear_value0_9016417b', { value0: String(variable.label) })}
          className="shrink-0 text-muted-foreground"
          onClick={onClear}
        >
          <X className="size-3" aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}

/** Why a row's frame goes to the AI check, from the slots the placement check could not settle. */
function aiCheckWhy(fit: ApiRenderFitReport, translateUi: ForgeText): string {
  const unknown = fit.slots.some((slot) => slot.state === 'unknown');
  const clipped = fit.slots.some((slot) => slot.state === 'clipped');
  return translateUi('aiCheckBecause', {
    reason: unknown && clipped ? 'both' : unknown ? 'unknown' : clipped ? 'clipped' : 'none',
  });
}

/** A status word with its one-sentence reason, on hover and on keyboard focus. */
function Explained({ why, children }: { why: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger className="rounded-md text-left focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-hidden">
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{why}</TooltipContent>
    </Tooltip>
  );
}

function StatusBadge({
  status,
  invalidReason,
  fitWarning,
  fitLoading,
  labelOf,
}: {
  status: RowStatus;
  invalidReason?: string;
  /** Text the Live kit says will not fit as typed: it still renders, shrunk or clipped. */
  fitWarning: string | null;
  fitLoading: boolean;
  labelOf: LabelOf;
}) {
  const translateUi = useUiTranslations('forge');

  switch (status.state) {
    case 'invalid':
      return (
        <Explained why={invalidReason ?? ''}>
          <Badge variant="destructive">{translateUi('invalid_96c34a07')}</Badge>
        </Explained>
      );
    case 'refused':
      return (
        <Explained why={status.reason}>
          <Badge variant="destructive">{translateUi('rejected_aea4a04a')}</Badge>
        </Explained>
      );
    // A refusal a person may render through is a question for Render, not an error in the row.
    case 'call':
      return (
        <Explained
          why={status.calls
            .map(
              (call) => `${renderOverrideCopy(call.override, translateUi).title}: ${call.message}`,
            )
            .join(' ')}
        >
          <Badge variant="warning">{translateUi('needs_your_call_a33293c8')}</Badge>
        </Explained>
      );
    case 'unchecked':
      if (status.findings.length)
        return (
          <Explained
            why={[
              ...new Set(
                status.findings.map((finding) => explainFinding(finding, labelOf, translateUi)),
              ),
            ].join(' ')}
          >
            <Badge variant="warning">{translateUi('needs_review_07297fa9')}</Badge>
          </Explained>
        );
      // No kit for the template: the readiness line says so once, not per row.
      return fitLoading ? (
        <Badge variant="muted">
          <Spinner className="size-3 animate-spin" aria-hidden /> {translateUi(
            'checking_0dfe1d63',
          )}{' '}
        </Badge>
      ) : null;
    case 'warning':
    case 'ai-check':
      return (
        <Explained
          why={[
            fitWarning,
            status.state === 'ai-check'
              ? aiCheckWhy(status.fit, translateUi)
              : [
                  ...new Set(
                    status.findings.map((finding) => explainFinding(finding, labelOf, translateUi)),
                  ),
                ].join(' '),
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <Badge variant="warning">
            <Info className="size-3" aria-hidden /> {translateUi('ready_fit_warning_363f14d8')}
          </Badge>
        </Explained>
      );
    default:
      return fitWarning ? (
        <Explained why={fitWarning}>
          <Badge variant="warning">
            <Info className="size-3" aria-hidden /> {translateUi('ready_fit_warning_363f14d8')}
          </Badge>
        </Explained>
      ) : (
        <Badge variant="success">{translateUi('ready_5fa7aac5')}</Badge>
      );
  }
}

function InheritanceAction({
  row,
  variable,
  value,
  actions,
}: {
  row: RequestRow;
  variable: ApiRenderVariable;
  value: ApiRenderInputValue | undefined;
  actions: RequestRowActions;
}) {
  const translateUi = useUiTranslations('forge');

  if (!row.parentId) {
    // A root inherits nothing; its reset puts back what a new row starts with — the designer's
    // value, or nothing where a saved default fills it. A media slot's own clear already does that.
    const restore = seededValue(variable);
    const canRestore = restore !== undefined || hasSavedDefault(variable);
    if (isMedia(variable) || !canRestore || isDefaultValue(variable, value)) return null;
    return (
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        className="text-muted-foreground"
        aria-label={translateUi('reset_value0_to_default_85248570', {
          value0: String(variable.label),
        })}
        title={translateUi('reset_to_default_bc5b45ae')}
        onClick={() => actions.setValue(row.id, variable.key, restore)}
      >
        <RotateCcw className="size-3" aria-hidden />
      </Button>
    );
  }
  const changed = variable.key in row.values || row.clearedKeys.includes(variable.key);
  return changed ? (
    <Button
      type="button"
      size="icon-xs"
      variant="ghost"
      className="text-muted-foreground"
      aria-label={translateUi('reset_value0_to_inherited_57bb9253', {
        value0: String(variable.label),
      })}
      title={translateUi('reset_to_inherited_af537e74')}
      onClick={() => actions.resetValue(row.id, variable.key)}
    >
      <RotateCcw className="size-3" aria-hidden />
    </Button>
  ) : (
    <Button
      type="button"
      size="icon-xs"
      variant="ghost"
      className="text-muted-foreground"
      aria-label={translateUi('clear_inherited_value0_2cb2c5dc', {
        value0: String(variable.label),
      })}
      title={translateUi('clear_inherited_value_6a234cfc')}
      onClick={() => actions.clearValue(row.id, variable.key)}
    >
      <X className="size-3" aria-hidden />
    </Button>
  );
}

/** Marks a cell still holding what the design or a saved default supplied, not typed input. */
function DefaultTag({
  variable,
  value,
}: {
  variable: ApiRenderVariable;
  value: ApiRenderInputValue | undefined;
}) {
  const translateUi = useUiTranslations('forge');

  const saved = isEmptyInput(variable, value) && hasSavedDefault(variable);
  return (
    <Badge
      variant="muted"
      title={translateUi('defaultTagTitle', {
        source: saved ? 'saved' : 'design',
        kind: variable.kind === 'boolean' ? 'switch' : 'type',
      })}
      className="shrink-0 px-1 py-0 text-2xs"
    >
      {' '}
      {translateUi('default_21b111cb')}
    </Badge>
  );
}

/**
 * A number typed as text. The draft is the source of truth while typing, so `1.` and `-` stay
 * on screen; only a finite number (or an empty cell) is committed to the row.
 */
function NumberInput({
  label,
  value,
  error,
  invalid,
  muted,
  placeholder,
  onCommit,
}: {
  label: string;
  value: ApiRenderInputValue | undefined;
  error: string | undefined;
  invalid: boolean;
  muted: boolean;
  placeholder: string | undefined;
  onCommit: (value: number | undefined) => void;
}) {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value));
  // A value that changed underneath (reset, paste, another row's inheritance) replaces the
  // draft — unless the draft already means that number.
  useEffect(() => {
    setDraft((current) =>
      current.trim() !== '' && Number(current) === value
        ? current
        : value === undefined
          ? ''
          : String(value),
    );
  }, [value]);
  return (
    <Input
      size={1}
      className={cn(
        'h-7 text-xs tabular-nums',
        muted && 'text-muted-foreground',
        invalid && 'border-destructive',
      )}
      type="text"
      inputMode="decimal"
      aria-label={label}
      title={error}
      placeholder={placeholder}
      value={draft}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        if (raw.trim() === '') onCommit(undefined);
        else if (Number.isFinite(Number(raw))) onCommit(Number(raw));
      }}
    />
  );
}

export function VariableCell({
  row: { original: row },
  column,
  table,
}: CellContext<RequestRow, unknown>) {
  const translateUi = useUiTranslations('forge');

  const { variable } = column.columnDef.meta as VariableColumnMeta;
  const { brandId, contract, rows, clientErrors, calls, actions, liveFit } = gridMeta(table);
  const clientError = clientErrors.get(row.id)?.[variable.key];
  // A call is said on the cell too — never red: the row still renders once someone says so.
  const error =
    clientError ?? calls?.get(row.id)?.find((call) => call.key === variable.key)?.message;
  const value = effectiveValues(rows, row.id)[variable.key];
  const fit = liveFit.get(row.id)?.get(variable.key);
  // A required blank is "Needs input" on the row, not a red cell: only a wrong value is marked.
  const invalid =
    clientError !== undefined && !(variable.required && isEmptyInput(variable, value));
  const inheritance = (
    <InheritanceAction row={row} variable={variable} value={value} actions={actions} />
  );
  // Display only: a default renders muted and tagged, so typed input stands out from it.
  const isDefault = isDefaultValue(variable, value);
  const defaultTag = isDefault ? <DefaultTag variable={variable} value={value} /> : null;

  if (variable.reserved)
    return (
      <Explained why={translateUi('automaticBrandLogoExplanation')}>
        <span className="text-2xs text-muted-foreground underline decoration-dotted underline-offset-2">
          {translateUi('continuum_fills_this_43ee4b3a')}
        </span>
      </Explained>
    );

  if (isMedia(variable)) {
    const dims = effectiveMedia(rows, row.id)[variable.key];
    // A rig-placed slot is answered by the kit's rig arithmetic; every other by the closed form.
    const verdict =
      fit?.subject === 'media'
        ? fit
        : checkAssetSwap({
            key: variable.key,
            placement: variable.placement,
            asset: dims?.w && dims.h ? { w: dims.w, h: dims.h } : null,
            neighbours: (contract.layout?.boxes ?? []).filter((box) => box.key !== variable.key),
          });
    return (
      <div
        title={error}
        className={cn('flex items-center gap-1', invalid && 'rounded-md ring-1 ring-destructive')}
      >
        <MediaPicker
          variable={variable}
          value={value}
          media={dims}
          brandId={brandId}
          verdict={verdict}
          onPick={(assets) => actions.pickMedia(row.id, variable, assets)}
          onClear={() =>
            row.parentId
              ? actions.clearValue(row.id, variable.key)
              : actions.clearMedia(row.id, variable.key)
          }
        />
        {inheritance}
      </div>
    );
  }

  if (variable.kind === 'boolean') {
    // A row that has not set the switch renders what the file authored, so that is what it
    // shows — reading it as Off hid 253/254's career logo from anyone checking the grid.
    const authored = variable.sample === 'true' ? true : variable.sample === 'false' ? false : null;
    // A saved default outranks the file, as it does at render time.
    const fallback = typeof variable.defaultValue === 'boolean' ? variable.defaultValue : authored;
    const shown = typeof value === 'boolean' ? value : fallback;
    const [on, off] = isLayerSwitch(variable.sourceSlotKey) ? ['Shown', 'Hidden'] : ['On', 'Off'];
    return (
      <div className="flex items-center gap-1.5">
        <Switch
          size="sm"
          aria-label={readableLayerName(variable.label)}
          checked={shown === true}
          onCheckedChange={(next) => actions.setValue(row.id, variable.key, next)}
        />
        <span className="text-2xs text-muted-foreground">
          {shown === null ? translateUi('as_designed_76de4b46') : shown ? on : off}
        </span>
        {defaultTag}
        {inheritance}
      </div>
    );
  }

  if (variable.kind === 'enum' && variable.options.length > 0)
    return (
      <div className="flex items-center gap-1">
        <Select
          value={String(value ?? '')}
          onValueChange={(next) =>
            actions.setValue(row.id, variable.key, next === UNSET ? undefined : (next ?? undefined))
          }
        >
          <SelectTrigger
            className={cn('h-7 min-w-28 text-xs', invalid && 'border-destructive')}
            aria-label={variable.label}
            title={error}
          >
            <SelectValue
              placeholder={
                variable.required ? translateUi('choose_7ca41615') : translateUi('not_set_a2d5e1dc')
              }
            />
          </SelectTrigger>
          <SelectContent>
            {variable.required ? null : (
              <SelectItem value={UNSET}>{translateUi('not_set_a2d5e1dc')}</SelectItem>
            )}
            {variable.options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {inheritance}
      </div>
    );

  if (variable.kind === 'color')
    return (
      <div
        title={error}
        className={cn(
          'flex min-w-44 items-center gap-1',
          invalid && 'rounded-md ring-1 ring-destructive',
        )}
      >
        <BrandColorField
          brandId={brandId}
          label={variable.label}
          value={typeof value === 'string' && value ? value : null}
          onChange={(hex) => actions.setValue(row.id, variable.key, hex)}
        />
        {inheritance}
      </div>
    );

  if (variable.kind === 'number')
    return (
      <div className="flex min-w-28 items-center gap-1.5">
        <NumberInput
          label={variable.label}
          value={value}
          error={error}
          invalid={invalid}
          muted={isDefault}
          placeholder={placeholderOf(variable)}
          onCommit={(next) => actions.setValue(row.id, variable.key, next)}
        />
        {defaultTag}
        {inheritance}
      </div>
    );

  // A headline set on several layers: one line per layer, the first on this one.
  const lineFields = (gridMeta(table).linkedFields ?? []).filter(
    (field) => field.derivedFrom?.key === variable.key && field.derivedFrom.line !== null,
  );
  const text = value === undefined ? '' : String(value);
  const onText = (next: string) =>
    actions.setValue(row.id, variable.key, next === '' ? undefined : next);
  const misfit = fit?.subject === 'text' && fit.state === 'clipped' ? fit.why : null;
  return (
    <div className="flex min-w-32 items-center gap-1.5">
      <div className="min-w-0 flex-1">
        {lineFields.length ? (
          <Textarea
            rows={lineFields.length + 1}
            className={cn(
              'min-h-0 resize-none py-1 text-xs',
              isDefault && 'text-muted-foreground',
              misfit && 'border-warning',
              invalid && 'border-destructive',
            )}
            aria-label={translateUi('value0_one_line_each_for_value1_d84baf6f', {
              value0: String(variable.label),
              value1: String([variable, ...lineFields].map((field) => field.label).join(', ')),
            })}
            title={error}
            placeholder={[variable, ...lineFields]
              .map((field) => field.sample ?? field.label)
              .join('\n')}
            value={text}
            onChange={(event) => onText(event.target.value)}
          />
        ) : (
          <Input
            size={1}
            className={cn(
              'h-7 text-xs',
              isDefault && 'text-muted-foreground',
              misfit && 'border-warning',
              invalid && 'border-destructive',
            )}
            aria-label={variable.label}
            title={error}
            placeholder={placeholderOf(variable)}
            value={text}
            onChange={(event) => onText(event.target.value)}
          />
        )}
      </div>
      {misfit ? (
        // A warning, never a block: the render still runs, and the AI check reads the frame.
        <Explained why={translateUi('willRenderMayClipBecause', { why: misfit })}>
          <Info
            className="size-3.5 text-warning"
            aria-label={translateUi('will_render_may_shrink_or_clip_726b2f3a')}
          />
        </Explained>
      ) : null}
      {defaultTag}
      {inheritance}
    </div>
  );
}

function RowMenu({ row, meta }: { row: RequestRow; meta: RequestGridMeta }) {
  const translateUi = useUiTranslations('forge');

  const focusAfter = useRef<(() => HTMLElement | null) | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={translateUi('row_actions_for_value0_f91c02e7', {
              value0: String(row.label || translateUi('untitledFallback')),
            })}
          >
            <Ellipsis aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-48" finalFocus={takeFocusAfter(focusAfter)}>
        <ActionMenuItems
          kind="dropdown"
          groups={rowActions({ ...meta, translate: translateUi }, row.id)}
          focusAfter={focusAfter}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * A row's quick add, shown while the row is hovered or holds focus. Disabled with the reason
 * rather than hidden, so the limit is something a person can read.
 */
function RowAddButton({
  label,
  hint,
  disabledReason,
  icon: Icon,
  onAdd,
}: {
  label: string;
  hint: string;
  disabledReason: string | null;
  icon: IconComponent;
  onAdd: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={label}
            disabled={disabledReason !== null}
            // Disabled but still hoverable, so the tooltip can say why.
            focusableWhenDisabled
            // Not a tab stop: both live in the row's menus, and a tab stop per row is two too many.
            tabIndex={-1}
            // The row's own click previews that row; this one previews the row it adds.
            onClick={(event) => {
              event.stopPropagation();
              onAdd();
            }}
          >
            <Icon aria-hidden />
          </Button>
        }
      />
      <TooltipContent side="bottom">{disabledReason ?? hint}</TooltipContent>
    </Tooltip>
  );
}

export function LabelCell({ row: tableRow, table }: CellContext<RequestRow, unknown>) {
  const translateUi = useUiTranslations('forge');

  const meta = gridMeta(table);
  const { rows, actions } = meta;
  const row = tableRow.original;
  const breadcrumb = rowBreadcrumb(rows, row.id).slice(0, -1).join(' / ');
  const full =
    rows.length >= MAX_BATCH_ROWS
      ? translateUi('a_render_set_holds_at_most_value0_r_8bc0f843', {
          value0: String(MAX_BATCH_ROWS),
        })
      : null;
  return (
    <div className="relative flex min-w-52 items-center gap-1">
      {/* One guide per level, reaching through the cell's padding so a branch reads as a line. */}
      {Array.from({ length: tableRow.depth }, (_, level) => (
        <span
          key={level}
          aria-hidden
          data-guide
          className="-my-1 ml-1.5 w-1.5 shrink-0 self-stretch border-l border-border"
        />
      ))}
      {tableRow.getCanExpand() ? (
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          className="text-muted-foreground"
          aria-label={`${tableRow.getIsExpanded() ? translateUi('collapse_be6eb1fc') : translateUi('expand_07548c2c')} ${row.label}`}
          onClick={tableRow.getToggleExpandedHandler()}
        >
          {tableRow.getIsExpanded() ? (
            <ChevronDown className="size-3" aria-hidden />
          ) : (
            <ChevronRight className="size-3" aria-hidden />
          )}
        </Button>
      ) : (
        <span className="size-4" />
      )}
      {/* contain: a truncated breadcrumb or delivery note still counts its full text when a table
          sizes its columns; containing the block's inline size keeps the column at its own width. */}
      <div className="min-w-0 flex-1 [contain:inline-size]">
        {row.proposed ? (
          <p className="text-3xs font-medium text-primary">
            {translateUi('proposed_not_saved_yet_a623700c')}
          </p>
        ) : null}
        {breadcrumb ? (
          <div className="flex min-w-0 items-center gap-1.5">
            <p className="truncate text-3xs text-muted-foreground" title={breadcrumb}>
              {breadcrumb}
            </p>
            <span className="shrink-0 rounded-sm bg-muted px-1 font-mono text-3xs tabular-nums text-muted-foreground">
              {translateUi('inherits_8f7d01d4')} {ownChangeCount(row)}{' '}
              {translateUi('changed_d67e2e94')}
            </span>
          </div>
        ) : null}
        <Input
          // size=1: a text field's own default width (about 20 characters) would otherwise set
          // the column's width; the column's size and min-w decide it instead.
          size={1}
          className="h-7 text-xs"
          data-row-name-input
          aria-label={translateUi('row_name_62c6f265')}
          placeholder={translateUi('render_value0_aba29037', {
            value0: String(rows.findIndex((item) => item.id === row.id) + 1),
          })}
          value={row.label}
          onChange={(event) =>
            actions.updateRow(
              row.id,
              (current) => ({ ...current, label: event.target.value }),
              `label:${row.id}`,
            )
          }
        />
      </div>
      {/* Over the end of the name while the row is hovered, so they cost the name no width. */}
      <div className="invisible absolute inset-y-0 right-7 flex items-center gap-0.5 rounded-md bg-card/95 px-0.5 group-hover/row:visible">
        <RowAddButton
          label={translateUi('add_variation_6e60a034')}
          hint={translateUi('execution_closure_be76d9f0')}
          icon={CornerDownRight}
          disabledReason={
            full ??
            (tableRow.depth >= FORGE_RENDER_SET_MAX_DESCENDANT_DEPTH
              ? translateUi('variations_go_at_most_value0_levels_67852798', {
                  value0: String(FORGE_RENDER_SET_MAX_DESCENDANT_DEPTH),
                })
              : null)
          }
          onAdd={() => actions.fork([row.id])}
        />
        <RowAddButton
          label={translateUi('row_below_d377bb94')}
          hint={
            row.parentId
              ? translateUi('add_another_variation_of_the_same_p_75c51391')
              : translateUi('add_a_row_below_86e118ec')
          }
          icon={Plus}
          disabledReason={full}
          onAdd={() => actions.addRowBelow(row.id)}
        />
      </div>
      <RowMenu row={row} meta={meta} />
    </div>
  );
}

const VISIBLE_RATIOS = 3;

/**
 * Which ratios a row renders, as their shapes: up to three, then `+N`. An inherited set is drawn
 * muted with dashed shapes — the row renders it, but changing it happens on an ancestor.
 */
export function RatioChips({ ratios, inherited }: { ratios: string[]; inherited?: boolean }) {
  return (
    <span
      data-formats={inherited ? 'inherited' : 'own'}
      className={cn(
        'flex items-center gap-1.5 font-mono text-2xs tabular-nums',
        inherited ? 'text-muted-foreground' : 'text-foreground',
      )}
    >
      {ratios.slice(0, VISIBLE_RATIOS).map((ratio, index) => (
        <span key={`${ratio}:${index}`} data-ratio={ratio} className="flex items-center gap-1">
          <RatioGlyph ratio={ratio} className={inherited ? 'border-dashed' : undefined} />
          {ratio}
        </span>
      ))}
      {ratios.length > VISIBLE_RATIOS ? <span>+{ratios.length - VISIBLE_RATIOS}</span> : null}
    </span>
  );
}

/** The nearest ancestor that picks formats — else the root, whose "none" is every format. */
function formatsSource(rows: RequestRow[], row: RequestRow): RequestRow | undefined {
  const byId = new Map(rows.map((item) => [item.id, item]));
  let source = row.parentId ? byId.get(row.parentId) : undefined;
  while (source?.parentId && source.outputIds.length === 0) source = byId.get(source.parentId);
  return source;
}

export function FormatsCell({ row: { original: row }, table }: CellContext<RequestRow, unknown>) {
  const translateUi = useUiTranslations('forge');

  const { contract, rows, actions } = gridMeta(table);
  const outputs = contract.outputs;
  if (outputs.length === 0) {
    const { ratios } = contract.template;
    const together = translateUi('allFormatsTogether');
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            // biome-ignore lint/a11y/useSemanticElements: a labelled run of chips, not a form fieldset.
            <span
              role="group"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: read-only formats, focusable so the keyboard reaches why they cannot be picked.
              tabIndex={0}
              aria-label={translateUi('formats_value0_value1_c0b9a714', {
                value0: String(ratios.join(', ')),
                value1: String(together),
              })}
              className="flex h-6 w-max items-center rounded-md px-1.5 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-hidden"
            >
              <RatioChips ratios={ratios} />
            </span>
          }
        />
        <TooltipContent side="bottom">{together}</TooltipContent>
      </Tooltip>
    );
  }
  const effective = effectiveOutputIds(rows, row.id);
  const selectedIds = effective.length ? effective : outputs.map((output) => output.id);
  // Two outputs at one ratio are arrangements of the design ("Model in front" / "Headline in
  // front"), which the ratio alone cannot tell apart — those chips carry their name.
  const ratios = outputs
    .filter((output) => selectedIds.includes(output.id))
    .map((output) =>
      output.ratio && outputs.filter((other) => other.ratio === output.ratio).length === 1
        ? output.ratio
        : output.label,
    );
  const inheritedFrom =
    row.parentId && row.outputIds.length === 0
      ? formatsSource(rows, row)?.label.trim() || translateUi('untitledFallback')
      : null;
  return (
    <div className="flex items-center gap-1">
      <DropdownMenu>
        {/* Always mounted, only disabled: a trigger that changed shape on the first tick would
            remount under the open menu. */}
        <Tooltip disabled={inheritedFrom === null}>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-label={translateUi('formats_value0_value1_f2c822e6', {
                      value0: String(ratios.join(', ')),
                      value1: inheritedFrom
                        ? translateUi('formatsInheritedFrom', { name: inheritedFrom })
                        : '',
                    })}
                  >
                    <RatioChips ratios={ratios} inherited={inheritedFrom !== null} />
                    <ChevronDown
                      data-icon="inline-end"
                      className="text-muted-foreground"
                      aria-hidden
                    />
                  </Button>
                }
              />
            }
          />
          <TooltipContent side="bottom">
            {translateUi('inherited_from_871fdb7a')} {inheritedFrom}
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent className="w-48">
          <DropdownMenuGroup>
            {outputs.map((output) => (
              <DropdownMenuCheckboxItem
                key={output.id}
                checked={selectedIds.includes(output.id)}
                disabled={selectedIds.length === 1 && selectedIds.includes(output.id)}
                onCheckedChange={(checked) =>
                  actions.updateRow(row.id, (current) => ({
                    ...current,
                    outputIds: checked
                      ? [...selectedIds, output.id]
                      : selectedIds.filter((id) => id !== output.id),
                  }))
                }
              >
                <RatioGlyph ratio={output.ratio} />
                {output.label}
                {output.ratio ? (
                  <span className="ml-auto font-mono text-2xs tabular-nums text-muted-foreground">
                    {output.ratio}
                  </span>
                ) : null}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {row.parentId && row.outputIds.length ? (
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          className="text-muted-foreground"
          aria-label={translateUi('reset_formats_to_inherited_3789c12a')}
          onClick={() => actions.updateRow(row.id, (current) => ({ ...current, outputIds: [] }))}
        >
          <RotateCcw className="size-3" aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}

export function EncodeCell({ row: { original: row }, table }: CellContext<RequestRow, unknown>) {
  const { contract, rows, actions } = gridMeta(table);
  return (
    <EncodeOverrideCell
      row={row}
      rows={rows}
      outputs={contract.outputs}
      onChange={(patch) => actions.updateRow(row.id, (current) => ({ ...current, ...patch }))}
    />
  );
}

/** What a row's chip says: its own target, else the set's default, else the Library only. */
export function destinationLabel(
  delivery: ApiRenderDeliveryTarget | undefined,
  setDefault: ForgeRenderSetSettings['metaTarget'],
  translateUi: ForgeText,
): { text: string; own: boolean } {
  if (!delivery)
    return setDefault
      ? { text: translateUi('destinationSetDefault', { name: adSetName(setDefault) }), own: false }
      : { text: translateUi('library_only_c143238b'), own: false };
  if (delivery.action === 'create')
    return {
      text: translateUi('destinationNewAd', { name: delivery.adsetName ?? delivery.adsetId }),
      own: true,
    };
  return {
    text: isUnresolvedTarget(delivery)
      ? translateUi('destinationReplaceAdId', { id: delivery.adId })
      : translateUi('destinationReplace', { name: delivery.adName ?? delivery.adId }),
    own: true,
  };
}

/**
 * Where this row's renders go, editable in place: replace an ad, a new ad in another ad set, or
 * back to the set's default. The row is the source of truth — the choice is saved with the set.
 */
export function DestinationCell({
  row: { original: row },
  table,
}: CellContext<RequestRow, unknown>) {
  const translateUi = useUiTranslations('forge');

  const { brandId, rows, destination } = gridMeta(table);
  if (!destination) return null;
  const label = destinationLabel(
    toPreflightDelivery(row.delivery),
    destination.setDefault,
    translateUi,
  );
  const name = row.label.trim() || translateUi('untitled_f59ab8d1');
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="ghost"
            aria-label={translateUi('destination_for_value0_value1_04a41fef', {
              value0: String(name),
              value1: String(label.text),
            })}
            title={label.text}
            className={cn(
              'h-6 max-w-full justify-start truncate px-1.5 text-xs font-normal',
              label.own ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            <span className="truncate">{label.text}</span>
          </Button>
        }
      />
      <PopoverContent align="start" className="w-96 p-2">
        <DeliveryTargetPicker
          brandId={brandId}
          meta={destination.meta}
          rows={[
            {
              rowId: row.id,
              label: name,
              labelPath: rowBreadcrumb(rows, row.id),
              outputIds: effectiveOutputIds(rows, row.id),
              ...(row.delivery ? { delivery: toPreflightDelivery(row.delivery) } : {}),
            },
          ]}
          outputs={destination.outputs}
          fallback={destinationLabel(undefined, destination.setDefault, translateUi).text}
          onDeliveryChange={destination.onDeliveryChange}
          onFormatChange={destination.onFormatChange}
        />
      </PopoverContent>
    </Popover>
  );
}

/** A fired row's render, where it is now: the grid's Status cell follows it until it settles. */
function RunBadge({ job }: { job: ApiRenderJob }) {
  const translateUi = useUiTranslations('forge');
  const checkLocale = useUiLocale();

  const steps = jobSteps(job, { t: translateUi, locale: checkLocale });
  const now =
    steps.find((item) => item.state === 'error') ??
    steps.find((item) => item.state === 'active') ??
    steps.findLast((item) => item.state === 'done');
  const where = now ? [now.label, now.detail].filter(Boolean).join(' · ') : 'Queued';
  if (job.status === 'finished')
    return (
      <Explained why={where}>
        {job.approval?.status === 'awaiting_approval' ? (
          <Badge variant="warning">{translateUi('awaiting_approval_ae25c9b1')}</Badge>
        ) : (
          <Badge variant="success">{translateUi('rendered_331e25aa')}</Badge>
        )}
      </Explained>
    );
  if (job.status === 'failed')
    return (
      <Explained why={job.taskUid ? where : translateUi('renderServiceRefusedRow')}>
        <Badge variant="destructive">
          {job.taskUid ? translateUi('render_failed_b704deeb') : translateUi('not_sent_cd5f943d')}
        </Badge>
      </Explained>
    );
  return (
    <Explained why={where}>
      <Badge variant="muted">
        <Spinner className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />{' '}
        {translateUi('rendering_e2fe3539')}
      </Badge>
    </Explained>
  );
}

export function StatusCell({ row: { original: row }, table }: CellContext<RequestRow, unknown>) {
  const translateUi = useUiTranslations('forge');

  const { contract, rows, clientErrors, liveFit, runs, statuses, fitLoading } = gridMeta(table);
  const run = runs?.get(row.id);
  if (run) return <RunBadge job={run} />;
  const errors = clientErrors.get(row.id) ?? {};
  const errorKeys = Object.keys(errors);
  const values = effectiveValues(rows, row.id);
  const missing = missingInputs(contract.variables, values);
  // Blank is not wrong: a row that is only waiting on required inputs reads muted, never red.
  if (errorKeys.length && errorKeys.every((key) => missing.includes(key))) {
    const names = missing.map((key) =>
      readableLayerName(contract.variables.find((item) => item.key === key)?.label ?? key),
    );
    return (
      <Badge
        variant="muted"
        title={translateUi('fill_in_value0_8f5e7ca4', { value0: String(names.join(', ')) })}
      >
        {' '}
        {translateUi('needs_input_aecc044c')}
      </Badge>
    );
  }
  const labelOf: LabelOf = (key) => {
    const label = contract.variables.find((variable) => variable.key === key)?.label;
    return label ? readableLayerName(label) : undefined;
  };
  const misfits = [...(liveFit.get(row.id) ?? new Map()).entries()].filter(
    ([, verdict]) => verdict.subject === 'text' && verdict.state === 'clipped',
  );
  // The warning the text cell shows: the design's measure. A character budget is only a reference
  // length, so going past it is never a warning on its own.
  const warned = misfits.map(([key]) => key);
  const fitWarning = warned.length
    ? translateUi('willRenderLayersMayClip', {
        layers: warned.map((key) => labelOf(key) ?? key).join(', '),
      })
    : null;
  return (
    <StatusBadge
      status={statuses?.get(row.id) ?? { state: 'unchecked', findings: [] }}
      labelOf={labelOf}
      fitWarning={fitWarning}
      fitLoading={fitLoading ?? false}
      invalidReason={Object.entries(errors)
        .map(([key, message]) => {
          const label = contract.variables.find((variable) => variable.key === key)?.label ?? key;
          return `${readableLayerName(label)}: ${message}`;
        })
        .join('; ')}
    />
  );
}

/**
 * One row's fields at full width — the same cells the grid draws, so an edit here is an edit
 * there. Hidden columns are still here: hiding a column is about the grid's width, not the data.
 */
export function RowFields({ table, rowId }: { table: Table<RequestRow>; rowId: string }) {
  const translateUi = useUiTranslations('forge');

  let row: Row<RequestRow>;
  try {
    row = table.getRow(rowId, true);
  } catch {
    return null;
  }
  const cells = row
    .getAllCells()
    .filter((cell) => (cell.column.columnDef.meta as Partial<VariableColumnMeta>)?.variable);
  const evidenceByKey = effectiveEvidence(table.options.data, rowId);
  const hasDraftEvidence = row.original.evidence !== undefined;
  const values = effectiveValues(table.options.data, rowId);
  return (
    <dl className="grid grid-cols-[minmax(5rem,max-content)_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-xs">
      {cells.map((cell) => {
        const { variable } = cell.column.columnDef.meta as VariableColumnMeta;
        const evidence = evidenceByKey[variable.key];
        return (
          <Fragment key={cell.id}>
            <dt className="truncate text-muted-foreground" title={variable.label}>
              {readableLayerName(variable.label)}
            </dt>
            <dd className="min-w-0 [&_input]:w-full">
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
              {hasDraftEvidence && !variable.reserved && variable.key in values ? (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {evidence?.kind === 'document'
                    ? translateUi('source_value0_value1_value2_f4465fdc', {
                        value0: String(evidence.name),
                        value1: String(evidence.sheet ? ` · ${evidence.sheet}` : ''),
                        value2: String(evidence.excerpt),
                      })
                    : evidence?.kind === 'media'
                      ? translateUi('source_selected_library_asset_acbe8008')
                      : translateUi('needs_review_07297fa9')}
                </p>
              ) : null}
            </dd>
          </Fragment>
        );
      })}
    </dl>
  );
}

// --- drag and drop -------------------------------------------------------------------------

type SortableHandle = {
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  setActivatorNodeRef: (element: HTMLElement | null) => void;
};

const SortableHandleContext = createContext<SortableHandle | null>(null);

/** Where the row being dragged would land, drawn by the row it would land on. */
export const RowDropHintContext = createContext<RowDrop | null>(null);

// Drawn by the cells, not the row: a sticky cell paints over its row, so a line on the `tr` would
// stop short under the handle, checkbox and name.
const DROP_HINT_CLASS = {
  before: '[&>td]:shadow-[inset_0_2px_0_0_var(--color-primary)]',
  after: '[&>td]:shadow-[inset_0_-2px_0_0_var(--color-primary)]',
  // Opaque, like every row surface, so the sticky cells that inherit it hide what scrolls under.
  inside:
    'bg-[color-mix(in_oklab,var(--color-primary)_10%,var(--color-card))] hover:bg-[color-mix(in_oklab,var(--color-primary)_10%,var(--color-card))]',
} as const;

/**
 * A draggable, droppable `tr`. Other rows do not shift while dragging — a drop is "before",
 * "inside" or "after" the row under the pointer, so the rows have to stay where they are for
 * the middle of one to mean anything.
 */
export function SortableRequestRow({ row, className, ...props }: DataGridRowProps<RequestRow>) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useSortable({
    id: row.id,
  });
  const hint = useContext(RowDropHintContext);
  const position = hint?.rowId === row.id ? hint.position : null;
  return (
    <SortableHandleContext.Provider value={{ attributes, listeners, setActivatorNodeRef }}>
      <TableRow
        ref={setNodeRef}
        data-row-id={row.id}
        data-drop={position ?? undefined}
        className={cn(
          'group/row',
          className,
          isDragging && 'opacity-40',
          position && DROP_HINT_CLASS[position],
        )}
        {...props}
      />
    </SortableHandleContext.Provider>
  );
}

export function DragHandleCell({ row: { original: row } }: CellContext<RequestRow, unknown>) {
  const translateUi = useUiTranslations('forge');

  const handle = useContext(SortableHandleContext);
  if (!handle) return null;
  return (
    <button
      type="button"
      ref={handle.setActivatorNodeRef}
      className="flex cursor-grab touch-none items-center rounded-md p-0.5 text-muted-foreground hover:bg-muted/50 active:cursor-grabbing"
      {...handle.attributes}
      {...handle.listeners}
      aria-label={translateUi('drag_value0_ec7c9477', { value0: String(row.label || 'Untitled') })}
      onClick={(event) => event.stopPropagation()}
    >
      <GripVertical className="size-3.5" aria-hidden />
    </button>
  );
}

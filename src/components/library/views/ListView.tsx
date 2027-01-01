'use client';

import type { CustomField, LibrarySort, MediaAsset } from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { ArrowDown, ArrowUp, Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCustomFieldValue } from '@/lib/library/customFieldValue';
import { normalizeReviewStatus } from '@/lib/library/reviewStatus';
import { useDisplayCustomFields } from '@/lib/library/useSeededLabels';
import { useMentionTargets } from '../detail/useMentionTargets';
import { reviewDisplay } from '../review/reviewDisplay';
import { useReviewCustomStates, useReviewStateLabels } from '../review/useReviewStateLabels';
import { AssetThumb } from './AssetThumb';
import {
  BUILT_IN_CARD_FIELDS,
  type CardFieldLookups,
  type CardViewOptions,
  cardFieldSortValue,
  cardFieldValue,
  isBuiltInCardField,
  memberNameLookup,
  visibleCardFields,
} from './cardOptions';
import {
  BUILT_IN_LIST_COLUMNS,
  builtInSortValue,
  type ListSort,
  listSortFromServer,
  nextListSort,
  type SortValue,
  serverSortFor,
  sortRows,
} from './listSort';
import { type FieldValuesByAsset, useAssetCommentCounts } from './useAssetFieldValues';
import { useCardFieldDisplay, useLibraryFieldOptions } from './useLibraryFieldOptions';

// A built-in the List always shows, by its List key; 'name' is the card's 'title'.
const DEFAULT_COLUMN_KEYS: ReadonlySet<string> = new Set([
  ...BUILT_IN_LIST_COLUMNS.map((column) => column.key),
  'title',
]);

export function ListView({
  assets,
  card,
  customFields: storedFields,
  fieldValues,
  serverSort,
  onServerSort,
  onOpenDetail,
  selectedAssetIds,
  onToggleSelected,
  onLoadMore,
  hasMore = false,
  loadingMore = false,
  emptyHint,
}: {
  assets: MediaAsset[];
  /** The chosen card fields; a built-in one the List does not already show adds a column. */
  card?: CardViewOptions;
  /** The custom fields the user chose to show, in column order. */
  customFields: CustomField[];
  fieldValues: FieldValuesByAsset;
  serverSort: LibrarySort;
  onServerSort: (sort: LibrarySort) => void;
  onOpenDetail: (asset: MediaAsset) => void;
  selectedAssetIds: ReadonlySet<string>;
  onToggleSelected: (asset: MediaAsset) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  emptyHint?: string;
}) {
  const translateUi = useUiTranslations('library');
  const customFields = useDisplayCustomFields(storedFields);
  const fieldDisplay = useCardFieldDisplay();
  const { fields: BUILT_IN_CARD_FIELDS, columns: BUILT_IN_LIST_COLUMNS } = useLibraryFieldOptions();

  const [clientSort, setClientSort] = useState<ListSort | null>(null);
  const reviewLabels = useReviewStateLabels(assets[0]?.brandId);
  const customStates = useReviewCustomStates(assets[0]?.brandId);
  const reviewLabel = (asset: MediaAsset) =>
    reviewDisplay(
      normalizeReviewStatus(asset.reviewStatus),
      asset.reviewStateId,
      reviewLabels,
      customStates,
    ).label;
  const activeSort = clientSort ?? listSortFromServer(serverSort);

  const extraColumns = visibleCardFields(card).filter(
    (key) => isBuiltInCardField(key) && !DEFAULT_COLUMN_KEYS.has(key),
  );
  const commentCount = useAssetCommentCounts(
    assets.map((asset) => asset.id),
    extraColumns.includes('comments'),
  );
  const needsMembers =
    extraColumns.includes('uploader') ||
    customFields.some((field) => field.type === 'user' || field.type === 'user_multi');
  const members = useMentionTargets(needsMembers ? assets[0]?.brandId : null);
  const memberName = memberNameLookup(members);
  const lookups: CardFieldLookups = { ...fieldDisplay, commentCount, memberName, reviewLabel };
  const builtInCell = (asset: MediaAsset, key: string): string =>
    cardFieldValue(asset, key === 'name' ? 'title' : key, lookups) ?? '—';

  const fieldById = new Map(customFields.map((field) => [field.id, field]));
  const customCell = (asset: MediaAsset, fieldId: string): string => {
    const field = fieldById.get(fieldId);
    const value = fieldValues.get(asset.id)?.get(fieldId);
    return field && value !== undefined
      ? formatCustomFieldValue(field, value, memberName, fieldDisplay)
      : '';
  };
  const sortValue = (asset: MediaAsset, key: string): SortValue => {
    if (fieldById.has(key)) {
      const field = fieldById.get(key);
      const value = fieldValues.get(asset.id)?.get(key);
      if (field?.type === 'number' || field?.type === 'rating')
        return typeof value === 'number' ? value : null;
      if (field?.type === 'date') return typeof value === 'string' ? value : null;
      return customCell(asset, key).toLocaleLowerCase(fieldDisplay.locale);
    }
    return DEFAULT_COLUMN_KEYS.has(key)
      ? builtInSortValue(asset, key)
      : cardFieldSortValue(asset, key, lookups);
  };

  // ponytail: a client-side sort orders only the loaded page(s); a server sort per
  // column (and per custom field) if users need whole-library ordering here.
  const rows = clientSort
    ? sortRows(assets, (asset) => sortValue(asset, clientSort.key), clientSort.direction)
    : assets;

  const onHeaderClick = (key: string) => {
    const next = nextListSort(activeSort, key);
    const server = serverSortFor(next);
    if (server) {
      setClientSort(null);
      onServerSort(server);
    } else {
      setClientSort(next);
    }
  };

  const builtInColumns = [
    ...BUILT_IN_LIST_COLUMNS,
    ...extraColumns.map((key) => ({
      key,
      label: BUILT_IN_CARD_FIELDS.find((field) => field.key === key)?.label ?? key,
    })),
  ];
  const columns = [
    ...builtInColumns,
    ...customFields.map((field) => ({ key: field.id, label: field.name })),
  ];

  if (assets.length === 0) {
    return (
      <div
        data-testid="library-list-view"
        className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border/60 text-sm text-muted-foreground"
      >
        {emptyHint ?? translateUi('no_media_yet_78144e53')}
      </div>
    );
  }

  return (
    <div data-testid="library-list-view" className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <span className="sr-only">{translateUi('select_2a78025d')}</span>
              </TableHead>
              <TableHead className="w-14">
                <span className="sr-only">{translateUi('thumbnail_f3fe2c93')}</span>
              </TableHead>
              {columns.map((column) => {
                const direction = activeSort?.key === column.key ? activeSort.direction : null;
                const sortState = direction
                  ? direction === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none';
                return (
                  <TableHead key={column.key} aria-sort={sortState}>
                    <button
                      type="button"
                      data-testid={`library-list-sort-${column.key}`}
                      // aria-sort is only valid on the header cell; the bench reads this mirror.
                      data-sort={sortState}
                      onClick={() => onHeaderClick(column.key)}
                      className="inline-flex items-center gap-1 font-medium hover:text-foreground"
                    >
                      {column.label}
                      {direction === 'asc' ? (
                        <ArrowUp className="size-3" aria-hidden />
                      ) : direction === 'desc' ? (
                        <ArrowDown className="size-3" aria-hidden />
                      ) : null}
                    </button>
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((asset) => {
              const selected = selectedAssetIds.has(asset.id);
              return (
                <TableRow
                  key={asset.id}
                  data-testid="library-list-row"
                  data-asset-id={asset.id}
                  data-state={selected ? 'selected' : undefined}
                  className="cursor-pointer"
                  onClick={() => onOpenDetail(asset)}
                >
                  {/* biome-ignore lint/a11y/useKeyWithClickEvents: the click only stops the row from opening; the checkbox itself is the keyboard control */}
                  <TableCell onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                      checked={selected}
                      onCheckedChange={() => onToggleSelected(asset)}
                      aria-label={`${selected ? translateUi('deselect_142174c1') : translateUi('select_2a78025d')} ${asset.title ?? asset.fileName}`}
                    />
                  </TableCell>
                  <TableCell>
                    <AssetThumb asset={asset} />
                  </TableCell>
                  {builtInColumns.map((column) =>
                    column.key === 'name' ? (
                      <TableCell key={column.key} className="max-w-72 font-medium">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onOpenDetail(asset);
                          }}
                          className="block max-w-full truncate text-left hover:underline"
                        >
                          {builtInCell(asset, column.key)}
                        </button>
                      </TableCell>
                    ) : (
                      <TableCell
                        key={column.key}
                        data-testid={`library-list-cell-${column.key}`}
                        className="max-w-48 truncate tabular-nums text-muted-foreground"
                      >
                        {builtInCell(asset, column.key)}
                      </TableCell>
                    ),
                  )}
                  {customFields.map((field) => (
                    <TableCell key={field.id} className="max-w-48 truncate text-muted-foreground">
                      {customCell(asset, field.id) || '—'}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {onLoadMore && hasMore ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-center"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? <Spinner className="size-4 animate-spin" /> : null}{' '}
          {translateUi('load_more_ac8991ef')}
        </Button>
      ) : null}
    </div>
  );
}

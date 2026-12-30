'use client';

// The brand's field vocabulary, editable in one place: create a field, rename
// it, reorder it, edit a select's options, delete it.
//
// A field's TYPE is fixed once created. Every value already stored is shaped by
// that type, and flipping single_select → date would leave a column of option
// ids that no longer mean anything; deleting the field and making a new one at
// least says out loud that the old answers are gone.
//
// Removing an OPTION does not rewrite the assets holding it. The contract keeps
// those ids valid until each asset is re-saved, and the surfaces render them as
// "Removed option" — silently rewriting history across a brand's library is the
// worse of the two failures.

import {
  type CustomField,
  type CustomFieldOption,
  type CustomFieldOptions,
  type CustomFieldType,
  customFieldChoiceOptions,
  DEFAULT_RATING_MAX,
  MAX_CUSTOM_FIELDS_PER_BRAND,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Spinner, Trash2, X } from '@/components/icons';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast-imperative';
import { useUiErrorMessage } from '@/i18n/errors';
import {
  createCustomField,
  deleteCustomField,
  updateCustomField,
} from '@/lib/library/customFields';
import { displayCustomField } from '@/lib/library/seededLabels';
import type { LibraryMessageKey } from '@/lib/media/filters';

const TYPE_LABEL_KEYS = {
  single_select: 'fieldTypeSingleSelect',
  multi_select: 'fieldTypeMultiSelect',
  text: 'fieldTypeText',
  date: 'fieldTypeDate',
  number: 'fieldTypeNumber',
  checkbox: 'fieldTypeCheckbox',
  rating: 'rating_9f295304',
  user: 'fieldTypeUser',
  user_multi: 'fieldTypePeople',
  url: 'fieldTypeUrl',
  status: 'status_920e413c',
  long_text: 'fieldTypeLongText',
} as const satisfies Record<CustomFieldType, LibraryMessageKey>;

const CREATABLE_TYPES = Object.keys(TYPE_LABEL_KEYS) as CustomFieldType[];

// The types defined by a list of options. A status is a select whose every option
// carries a colour, so the board and the chips can show the stage at a glance.
const CHOICE_TYPES: CustomFieldType[] = ['single_select', 'multi_select', 'status'];

// New stages cycle through these until someone picks their own.
const STATUS_PALETTE = ['#94a3b8', '#3b82f6', '#f59e0b', '#8b5cf6', '#10b981', '#ef4444'];

function newOption(type: CustomFieldType, label: string, index: number): CustomFieldOption {
  const option = { id: crypto.randomUUID(), label };
  return type === 'status'
    ? { ...option, color: STATUS_PALETTE[index % STATUS_PALETTE.length] }
    : option;
}

export type CustomFieldManagerDialogProps = {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The fields as stored: what is not edited here must go back unchanged, never translated. */
  fields: CustomField[];
  /** Re-reads the vocabulary after a write, so every surface sees the same list. */
  onChanged: () => void | Promise<void>;
};

export function CustomFieldManagerDialog({
  brandId,
  open,
  onOpenChange,
  fields,
  onChanged,
}: CustomFieldManagerDialogProps) {
  const translateUi = useUiTranslations('library');
  const uiErrorText = useUiErrorMessage();

  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CustomField | null>(null);

  const run = async (work: () => Promise<unknown>, failure: LibraryMessageKey) => {
    setBusy(true);
    try {
      await work();
      await onChanged();
    } catch (err) {
      toast.error(`${translateUi(failure)} · ${uiErrorText(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const renameField = (field: CustomField, name: string) => {
    const trimmed = name.trim();
    // Blurring an untouched translated name is not a rename.
    const shownName = displayCustomField(field, translateUi).name;
    if (!trimmed || trimmed === field.name || trimmed === shownName) return;
    void run(
      () => updateCustomField({ brandId, fieldId: field.id, name: trimmed }),
      'fieldRenameFailed',
    );
  };

  const saveOptions = (field: CustomField, options: CustomFieldOptions) => {
    void run(
      () => updateCustomField({ brandId, fieldId: field.id, options }),
      'fieldOptionsFailed',
    );
  };

  // Reorder is a SWAP of two positions, not a re-index of the whole list: the
  // two writes are independent, and a half-applied swap still leaves every field
  // with a position.
  const moveField = (index: number, direction: -1 | 1) => {
    const field = fields[index];
    const neighbour = fields[index + direction];
    if (!field || !neighbour) return;
    void run(
      () =>
        Promise.all([
          updateCustomField({ brandId, fieldId: field.id, position: neighbour.position }),
          updateCustomField({ brandId, fieldId: neighbour.id, position: field.position }),
        ]),
      'fieldReorderFailed',
    );
  };

  const confirmDelete = () => {
    const field = pendingDelete;
    setPendingDelete(null);
    if (!field) return;
    void run(() => deleteCustomField({ brandId, fieldId: field.id }), 'fieldDeleteFailed');
  };

  const atCapacity = fields.length >= MAX_CUSTOM_FIELDS_PER_BRAND;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[80dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="shrink-0 border-b border-border px-4 py-3">
            <DialogTitle className="text-sm">{translateUi('custom_fields_5566db49')}</DialogTitle>
            <DialogDescription className="text-xs">
              {translateUi('your_brand_s_own_metadata_on_an_ass_ea2bfd7a')}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
            {fields.length === 0 ? (
              <p className="py-2 text-xs text-muted-foreground">
                {translateUi('no_fields_yet_add_one_below_a_ratin_39c82322')}
              </p>
            ) : null}

            {fields.map((field, index) => (
              <FieldRow
                key={field.id}
                field={field}
                busy={busy}
                canMoveUp={index > 0}
                canMoveDown={index < fields.length - 1}
                onRename={(name) => renameField(field, name)}
                onMoveUp={() => moveField(index, -1)}
                onMoveDown={() => moveField(index, 1)}
                onSaveOptions={(options) => saveOptions(field, options)}
                onDelete={() => setPendingDelete(field)}
              />
            ))}
          </div>

          <div className="shrink-0 border-t border-border p-4">
            {atCapacity ? (
              <p className="text-xs text-muted-foreground">
                {translateUi('this_brand_has_the_maximum_of_16df4da4')}{' '}
                {MAX_CUSTOM_FIELDS_PER_BRAND} {translateUi('fields_64805f12')}
              </p>
            ) : (
              <NewFieldForm
                busy={busy}
                onCreate={(input) =>
                  run(() => createCustomField({ brandId, ...input }), 'fieldCreateFailed')
                }
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(next) => (!next ? setPendingDelete(null) : undefined)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm">
              {translateUi('delete_fdd77e66')}
              {pendingDelete ? displayCustomField(pendingDelete, translateUi).name : null}”?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              {translateUi('every_value_your_assets_hold_for_th_a0e67bb2')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{translateUi('cancel_19766ed6')}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>
              {translateUi('delete_field_0a73a606')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function FieldRow({
  field,
  busy,
  canMoveUp,
  canMoveDown,
  onRename,
  onMoveUp,
  onMoveDown,
  onSaveOptions,
  onDelete,
}: {
  field: CustomField;
  busy: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onRename: (name: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onSaveOptions: (options: CustomFieldOptions) => void;
  onDelete: () => void;
}) {
  const translateUi = useUiTranslations('library');

  const [draftOption, setDraftOption] = useState('');
  const isSelect = CHOICE_TYPES.includes(field.type);
  const options = customFieldChoiceOptions(field);
  const shownField = displayCustomField(field, translateUi);
  const shownLabels = new Map(
    customFieldChoiceOptions(shownField).map((option) => [option.id, option.label]),
  );
  const shownLabel = (option: CustomFieldOption) => shownLabels.get(option.id) ?? option.label;

  const addOption = () => {
    const label = draftOption.trim();
    if (!label) return;
    setDraftOption('');
    onSaveOptions([...options, newOption(field.type, label, options.length)]);
  };

  const relabelOption = (optionId: string, label: string) => {
    const trimmed = label.trim();
    const existing = options.find((option) => option.id === optionId);
    if (!trimmed || !existing) return;
    // Blurring an untouched translated label is not a rename.
    if (trimmed === existing.label || trimmed === shownLabel(existing)) return;
    // The id is untouched: the assets holding it keep their answer, and the new
    // label shows up wherever it is read.
    onSaveOptions(
      options.map((option) => (option.id === optionId ? { ...option, label: trimmed } : option)),
    );
  };

  const recolorOption = (optionId: string, color: string) => {
    onSaveOptions(
      options.map((option) => (option.id === optionId ? { ...option, color } : option)),
    );
  };

  const removeOption = (optionId: string) => {
    if (options.length <= 1) {
      toast.error(translateUi('a_select_field_needs_at_least_one_o_58ed4a9d'));
      return;
    }
    onSaveOptions(options.filter((option) => option.id !== optionId));
  };

  return (
    <div className="rounded-lg border border-border p-2">
      <div className="flex items-center gap-1.5">
        <Input
          defaultValue={shownField.name}
          disabled={busy}
          aria-label={translateUi('field_name_value0_65741a14', {
            value0: String(shownField.name),
          })}
          className="h-7 border-transparent bg-transparent px-1.5 text-xs font-medium shadow-none hover:border-border focus-visible:border-border"
          onBlur={(event) => onRename(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
        <span className="shrink-0 text-2xs text-muted-foreground">
          {translateUi(TYPE_LABEL_KEYS[field.type])}
        </span>
        <div className="flex shrink-0 items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6 text-muted-foreground"
            disabled={busy || !canMoveUp}
            aria-label={translateUi('move_value0_up_4f93d150', { value0: String(shownField.name) })}
            onClick={onMoveUp}
          >
            <ChevronUp className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6 text-muted-foreground"
            disabled={busy || !canMoveDown}
            aria-label={translateUi('move_value0_down_7c18b9ea', {
              value0: String(shownField.name),
            })}
            onClick={onMoveDown}
          >
            <ChevronDown className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6 text-muted-foreground hover:text-destructive"
            disabled={busy}
            aria-label={translateUi('delete_value0_8782b778', { value0: String(shownField.name) })}
            onClick={onDelete}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {isSelect ? (
        <div className="mt-1.5 space-y-1 border-t border-border/60 pt-1.5 pl-1.5">
          {options.map((option) => (
            <div key={option.id} className="flex items-center gap-1">
              {field.type === 'status' ? (
                <input
                  type="color"
                  defaultValue={option.color ?? STATUS_PALETTE[0]}
                  disabled={busy}
                  aria-label={translateUi('colour_of_value0_f30861fb', {
                    value0: String(shownLabel(option)),
                  })}
                  className="size-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                  onBlur={(event) => {
                    if (event.target.value !== option.color) {
                      recolorOption(option.id, event.target.value);
                    }
                  }}
                />
              ) : null}
              <Input
                defaultValue={shownLabel(option)}
                disabled={busy}
                aria-label={translateUi('option_value0_9080106c', {
                  value0: String(shownLabel(option)),
                })}
                className="h-7 border-transparent bg-transparent px-1.5 text-xs shadow-none hover:border-border focus-visible:border-border"
                onBlur={(event) => relabelOption(option.id, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-6 shrink-0 text-muted-foreground"
                disabled={busy}
                aria-label={translateUi('remove_option_value0_f13ad12d', {
                  value0: String(shownLabel(option)),
                })}
                onClick={() => removeOption(option.id)}
              >
                <X className="size-3" />
              </Button>
            </div>
          ))}
          <div className="flex items-center gap-1">
            <Input
              value={draftOption}
              disabled={busy}
              placeholder={translateUi('add_an_option_e74b28f5')}
              aria-label={translateUi('add_an_option_to_value0_d3334080', {
                value0: String(shownField.name),
              })}
              className="h-7 px-1.5 text-xs"
              onChange={(event) => setDraftOption(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addOption();
                }
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-6 shrink-0 text-muted-foreground"
              disabled={busy || draftOption.trim().length === 0}
              aria-label={translateUi('add_option_to_value0_6e50a77c', {
                value0: String(shownField.name),
              })}
              onClick={addOption}
            >
              <Plus className="size-3.5" />
            </Button>
          </div>
        </div>
      ) : null}

      {field.type === 'rating' ? (
        <RatingScalePicker
          value={ratingMaxOf(field.options)}
          disabled={busy}
          onChange={(max) => onSaveOptions({ max })}
        />
      ) : null}
    </div>
  );
}

function ratingMaxOf(options: CustomFieldOptions): number {
  return !Array.isArray(options) && options.max ? options.max : DEFAULT_RATING_MAX;
}

function RatingScalePicker({
  value,
  disabled,
  onChange,
}: {
  value: number;
  disabled: boolean;
  onChange: (max: number) => void;
}) {
  const translateUi = useUiTranslations('library');

  return (
    <div className="mt-1.5 flex items-center gap-2 border-t border-border/60 pt-1.5 pl-1.5">
      <span className="text-2xs text-muted-foreground">{translateUi('out_of_0286d42a')}</span>
      <Select
        value={String(value)}
        disabled={disabled}
        onValueChange={(next) => onChange(Number(next))}
      >
        <SelectTrigger
          size="sm"
          className="h-7 w-20 text-xs"
          aria-label={translateUi('rating_scale_9db16857')}
        >
          <SelectValue
            items={Object.fromEntries(
              Array.from({ length: 10 }, (_, index) => [
                String(index + 1),
                `${index + 1} ${translateUi('stars_b2547aa0')}`,
              ]),
            )}
          />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: 10 }, (_, index) => index + 1).map((max) => (
            <SelectItem key={max} value={String(max)} className="text-xs">
              {max} {translateUi('stars_b2547aa0')}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function NewFieldForm({
  busy,
  onCreate,
}: {
  busy: boolean;
  onCreate: (input: {
    name: string;
    type: CustomFieldType;
    options?: CustomFieldOptions;
  }) => Promise<void>;
}) {
  const translateUi = useUiTranslations('library');

  const [name, setName] = useState('');
  const [type, setType] = useState<CustomFieldType>('single_select');
  const [optionsText, setOptionsText] = useState('');
  const [ratingScale, setRatingScale] = useState(DEFAULT_RATING_MAX);

  const isSelect = CHOICE_TYPES.includes(type);
  const options = optionsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((label, index) => newOption(type, label, index));
  const ready = name.trim().length > 0 && (!isSelect || options.length > 0);

  const submit = async () => {
    if (!ready || busy) return;
    await onCreate({
      name: name.trim(),
      type,
      ...(isSelect ? { options } : type === 'rating' ? { options: { max: ratingScale } } : {}),
    });
    setName('');
    setOptionsText('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Input
          value={name}
          disabled={busy}
          placeholder={translateUi('new_field_name_aabd2ec9')}
          aria-label={translateUi('new_field_name_aabd2ec9')}
          className="h-8 flex-1 text-xs"
          onChange={(event) => setName(event.target.value)}
        />
        <Select
          value={type}
          disabled={busy}
          onValueChange={(next) => setType(next as CustomFieldType)}
        >
          <SelectTrigger
            size="sm"
            className="h-8 w-32 text-xs"
            aria-label={translateUi('new_field_type_4c2511b1')}
          >
            <SelectValue
              items={Object.fromEntries(
                CREATABLE_TYPES.map((candidate) => [
                  candidate,
                  translateUi(TYPE_LABEL_KEYS[candidate]),
                ]),
              )}
            />
          </SelectTrigger>
          <SelectContent>
            {CREATABLE_TYPES.map((candidate) => (
              <SelectItem key={candidate} value={candidate} className="text-xs">
                {translateUi(TYPE_LABEL_KEYS[candidate])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="sm"
          className="h-8 shrink-0"
          disabled={!ready || busy}
          onClick={() => void submit()}
        >
          {busy ? <Spinner className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}{' '}
          {translateUi('add_9fd728c6')}
        </Button>
      </div>
      {isSelect ? (
        <Textarea
          value={optionsText}
          disabled={busy}
          rows={3}
          placeholder={
            type === 'status'
              ? translateUi('one_stage_per_line_b26f7a8d')
              : translateUi('one_option_per_line_62a34483')
          }
          aria-label={translateUi('new_field_options_one_per_line_a5d5dc36')}
          className="resize-none text-xs"
          onChange={(event) => setOptionsText(event.target.value)}
        />
      ) : null}
      {type === 'rating' ? (
        <RatingScalePicker value={ratingScale} disabled={busy} onChange={setRatingScale} />
      ) : null}
    </div>
  );
}

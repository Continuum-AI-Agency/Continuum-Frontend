'use client';

// The selected layer's editable facts, in AE's own units: comp pixels, degrees, percent, points.
// Every field shows the pending edit over the file's value and reports changes upward; the editor
// decides what counts as an edit. A property the file animates or rigs is shown, never written:
// X/Y (the layer's Position) and the other transforms follow `transformLocks`, a text box's
// width and height follow `geometryReason`. Typed text fields report validity so the editor can
// hold Save while a value is blank or out of range.

import type {
  FontInventoryRow,
  TemplateEditableLayer,
  TemplateLayerEdit,
  TemplateOperationOrigin,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { z } from 'zod';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NumberScrubField } from '@/components/ui/number-field';
import { Switch } from '@/components/ui/switch';

/** Bold uses an available face of the same family and style, preserving the source font. */
export function boldFaceFor(font: string | null, fonts: FontInventoryRow[]) {
  const face = fonts.find((f) => f.postScriptName === font);
  const bold = face?.weight != null ? face.weight >= 600 : /bold|black|heavy/i.test(font ?? '');
  const target = face
    ? fonts
        .filter(
          (f) =>
            f.familyKey === face.familyKey &&
            f.style === face.style &&
            f.postScriptName &&
            f.weight != null &&
            (bold ? f.weight < 600 : f.weight >= 600),
        )
        .sort(
          (a, b) =>
            Math.abs((a.weight ?? 400) - (bold ? 400 : 700)) -
            Math.abs((b.weight ?? 400) - (bold ? 400 : 700)),
        )[0]
    : undefined;
  return { bold, target };
}

const KIND: Record<TemplateEditableLayer['kind'], string> = {
  text: 'Text',
  composition: 'Composition',
  artwork: 'Artwork',
};

/** Old writer responses omit fontReason; explicit null means the font fields are writable. */
export function fontEditReason(layer: Pick<TemplateEditableLayer, 'fontReason' | 'textReason'>) {
  return Object.hasOwn(layer, 'fontReason') ? layer.fontReason : layer.textReason;
}

const sizeSchema = z.number().finite().min(1).max(1000);
const boxSchema = z.number().finite().positive().max(100_000);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h4 className="text-3xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </h4>
      {children}
    </section>
  );
}

/** AE stores colours as RGB in 0..1; the colour input speaks #rrggbb. */
export const rgbToHex = (rgb: readonly number[]) =>
  `#${rgb
    .slice(0, 3)
    .map((v) =>
      Math.round(Math.max(0, Math.min(1, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
export const hexToRgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-2xs text-muted-foreground">{children}</p>
);

export function TemplateLayerInspector({
  layer,
  edit,
  fonts,
  disabled,
  onEdit,
  onValidity,
  inputValues,
  invalidFields,
  onInputValue,
  onEditCommit,
  idPrefix = 'inspector',
}: {
  layer: TemplateEditableLayer;
  edit?: TemplateLayerEdit;
  fonts: FontInventoryRow[];
  disabled: boolean;
  onEdit: (
    change: Partial<TemplateLayerEdit>,
    group?: string,
    origin?: TemplateOperationOrigin,
  ) => void;
  onEditCommit?: (group: string) => void;
  onValidity: (invalidFields: string[]) => void;
  /** What was typed into a text field, kept so a blank or invalid entry stays on screen. */
  inputValues: Record<string, string>;
  invalidFields: string[];
  onInputValue: (field: string, value: string) => void;
  /** Keeps DOM ids unique when the same layer is inspected twice (panel + canvas popover). */
  idPrefix?: string;
}) {
  const translateUi = useUiTranslations('forge');

  const locks = layer.transformLocks ?? {};
  const positionLock = disabled || !!locks.position;
  const x = edit?.x ?? layer.x;
  const y = edit?.y ?? layer.y;
  const scale = edit?.scale ?? layer.scale ?? [100, 100];
  const reasons = [...new Set(Object.values(locks))];
  const font = edit?.font ?? layer.font;
  const weight = boldFaceFor(font, fonts);
  const fontLocked = disabled || !!fontEditReason(layer);
  const controlOrigin = (control: string): TemplateOperationOrigin => ({
    tool: 'Forge inspector',
    control,
  });
  const editGroup = (field: string) => `native-layer:${layer.compId}:${layer.layerId}:${field}`;
  const commitGroup = (field: string) => onEditCommit?.(editGroup(field));
  const textLocked = disabled || !!layer.textReason;
  const boxErrors = invalidFields.filter((name) => name !== 'size');
  const typed = (field: 'size' | 'width' | 'height', schema: z.ZodNumber, value: string) => {
    onInputValue(field, value);
    const parsed = schema.safeParse(value.trim() === '' ? Number.NaN : Number(value));
    const next = new Set(invalidFields);
    if (parsed.success) next.delete(field);
    else next.add(field);
    onValidity([...next]);
    if (parsed.success)
      onEdit(
        field === 'size' ? { fontSize: parsed.data } : { [field]: parsed.data },
        editGroup(field),
        controlOrigin(field === 'size' ? 'Text size (pt)' : `Text box ${field}`),
      );
  };
  return (
    <div className="flex flex-col gap-5">
      <Section title={translateUi('layer_ac9ffcb2')}>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{layer.text || layer.name}</p>
          <p className="truncate text-2xs text-muted-foreground">
            {KIND[layer.kind]} · {layer.comp}
          </p>
        </div>
        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor={`${idPrefix}-visible-${layer.compId}-${layer.layerId}`}
            className="text-xs"
          >
            {' '}
            {translateUi('visible_in_template_105b588a')}
          </label>
          <Switch
            id={`${idPrefix}-visible-${layer.compId}-${layer.layerId}`}
            size="sm"
            checked={edit?.visible ?? layer.visible}
            disabled={disabled || !!layer.visibilityReason}
            onCheckedChange={(visible) =>
              onEdit({ visible }, editGroup('visible'), controlOrigin('Visible in template'))
            }
          />
        </div>
        {layer.fillColor ? (
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor={`${idPrefix}-fill-${layer.compId}-${layer.layerId}`}
              className="text-xs"
            >
              {layer.kind === 'text'
                ? translateUi('text_colour_25e9c809')
                : translateUi('fill_033955d4')}
            </label>
            <input
              id={`${idPrefix}-fill-${layer.compId}-${layer.layerId}`}
              type="color"
              className="h-7 w-10 cursor-pointer rounded border border-border bg-transparent disabled:cursor-not-allowed disabled:opacity-50"
              value={rgbToHex(edit?.fillColor ?? layer.fillColor)}
              disabled={disabled || layer.fillReason !== null}
              title={layer.fillReason ?? undefined}
              onChange={(event) =>
                onEdit(
                  { fillColor: hexToRgb(event.target.value) },
                  editGroup('fill'),
                  controlOrigin(layer.kind === 'text' ? 'Text colour' : 'Fill'),
                )
              }
              onBlur={() => commitGroup('fill')}
            />
          </div>
        ) : null}
        {layer.fillColor && layer.fillReason ? (
          <Note>
            {translateUi('fill_c4c3a7a5')} {layer.fillReason.replaceAll('_', ' ')}
          </Note>
        ) : null}
        {layer.visibilitySlotKeys.length ? (
          <Note>{translateUi('visibility_follows_this_layer_s_sha_3bcde801')}</Note>
        ) : null}
        {layer.visibilityReason ? <Note>{layer.visibilityReason}</Note> : null}
      </Section>

      <Section title={translateUi('transform_d2d68041')}>
        <div className="grid grid-cols-2 gap-2">
          <NumberScrubField
            label="X"
            ariaLabel={translateUi('positionXLabel')}
            suffix="px"
            min={-100_000}
            max={100_000}
            value={x ?? 0}
            disabled={positionLock || x == null}
            onChange={(next) => onEdit({ x: next }, editGroup('x'), controlOrigin('Position X'))}
            onCommit={() => commitGroup('x')}
          />
          <NumberScrubField
            label="Y"
            ariaLabel={translateUi('positionYLabel')}
            suffix="px"
            min={-100_000}
            max={100_000}
            value={y ?? 0}
            disabled={positionLock || y == null}
            onChange={(next) => onEdit({ y: next }, editGroup('y'), controlOrigin('Position Y'))}
            onCommit={() => commitGroup('y')}
          />
          <NumberScrubField
            label={translateUi('rotation_57b5e2fc')}
            suffix="°"
            min={-36_000}
            max={36_000}
            value={edit?.rotation ?? layer.rotation ?? 0}
            disabled={disabled || !!locks.rotation || layer.rotation == null}
            onChange={(rotation) =>
              onEdit({ rotation }, editGroup('rotation'), controlOrigin('Rotation'))
            }
            onCommit={() => commitGroup('rotation')}
          />
          <NumberScrubField
            label={translateUi('opacity_6062652e')}
            suffix="%"
            min={0}
            max={100}
            value={edit?.opacity ?? layer.opacity ?? 100}
            disabled={disabled || !!locks.opacity || layer.opacity == null}
            onChange={(opacity) =>
              onEdit({ opacity }, editGroup('opacity'), controlOrigin('Opacity'))
            }
            onCommit={() => commitGroup('opacity')}
          />
          <NumberScrubField
            label={translateUi('scale_x_9e894f3e')}
            suffix="%"
            min={-10_000}
            max={10_000}
            value={scale[0]}
            disabled={disabled || !!locks.scale || layer.scale == null}
            onChange={(next) =>
              onEdit({ scale: [next, scale[1]] }, editGroup('scale-x'), controlOrigin('Scale X'))
            }
            onCommit={() => commitGroup('scale-x')}
          />
          <NumberScrubField
            label={translateUi('scale_y_5001e575')}
            suffix="%"
            min={-10_000}
            max={10_000}
            value={scale[1]}
            disabled={disabled || !!locks.scale || layer.scale == null}
            onChange={(next) =>
              onEdit({ scale: [scale[0], next] }, editGroup('scale-y'), controlOrigin('Scale Y'))
            }
            onCommit={() => commitGroup('scale-y')}
          />
        </div>
        {layer.parentName ? (
          <Note>
            {translateUi('x_and_y_are_relative_to_fa334ca1')} {layer.parentName}.
          </Note>
        ) : null}
        {reasons.map((reason) => (
          <Note key={reason}>{reason}</Note>
        ))}
      </Section>

      {layer.kind === 'text' ? (
        <Section title={translateUi('text_71988c4d')}>
          <label
            htmlFor={`${idPrefix}-text-${layer.compId}-${layer.layerId}`}
            className="flex flex-col gap-1 text-xs"
          >
            {' '}
            {translateUi('text_71988c4d')}{' '}
            <Input
              id={`${idPrefix}-text-${layer.compId}-${layer.layerId}`}
              aria-label={translateUi('layer_text_ac7a392d')}
              className="h-8 text-xs"
              value={edit?.text ?? layer.text ?? ''}
              disabled={textLocked}
              onChange={(event) =>
                onEdit({ text: event.target.value }, editGroup('text'), controlOrigin('Layer text'))
              }
              onBlur={() => commitGroup('text')}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            {translateUi('font_face_565a166e')}{' '}
            <select
              aria-label={translateUi('font_face_565a166e')}
              className="h-8 w-full rounded-md border bg-background px-2"
              value={font ?? ''}
              disabled={fontLocked}
              onChange={(event) =>
                onEdit({ font: event.target.value }, editGroup('font'), controlOrigin('Font face'))
              }
              onBlur={() => commitGroup('font')}
            >
              <option value={font ?? ''}>{font || translateUi('source_font_1b360834')}</option>
              {fonts
                .filter((face) => face.postScriptName && face.postScriptName !== font)
                .map((face) => (
                  <option key={face.id} value={face.postScriptName ?? ''}>
                    {face.familyKey || face.postScriptName} · {face.style}
                  </option>
                ))}
            </select>
          </label>
          <div className="grid grid-cols-2 items-end gap-2">
            <label
              htmlFor={`${idPrefix}-size-${layer.compId}-${layer.layerId}`}
              className="flex flex-col gap-1 text-xs"
            >
              {' '}
              {translateUi('text_size_pt_e978300b')}{' '}
              <Input
                id={`${idPrefix}-size-${layer.compId}-${layer.layerId}`}
                type="number"
                min={1}
                max={1000}
                step="0.5"
                className="h-8 text-xs"
                disabled={fontLocked}
                value={inputValues.size ?? edit?.fontSize ?? layer.fontSize ?? ''}
                aria-invalid={invalidFields.includes('size')}
                onChange={(event) => typed('size', sizeSchema, event.currentTarget.value)}
                onBlur={() => commitGroup('size')}
              />
            </label>
            <label
              htmlFor={`${idPrefix}-bold-${layer.compId}-${layer.layerId}`}
              // The checkbox's 32 px tap area reaches 8 px left of its box: keep it off the size field.
              className="flex h-8 items-center gap-2 pl-2 text-xs"
            >
              <Checkbox
                id={`${idPrefix}-bold-${layer.compId}-${layer.layerId}`}
                checked={weight.bold}
                disabled={textLocked || !weight.target}
                onCheckedChange={() => {
                  if (weight.target?.postScriptName)
                    onEdit(
                      { font: weight.target.postScriptName },
                      undefined,
                      controlOrigin('Bold'),
                    );
                }}
              />{' '}
              {translateUi('bold_94fee62e')}
            </label>
          </div>
          {invalidFields.includes('size') ? (
            <p role="alert" className="text-xs text-destructive">
              {translateUi('enter_a_size_from_1_to_1000_5d9bb0da')}
            </p>
          ) : null}
          {font ? <Note>{font}</Note> : null}
          {!layer.textReason && !weight.target ? (
            <Note>
              {translateUi('upload_this_font_s_5e0f94e7')}{' '}
              {weight.bold ? translateUi('regular_667937c3') : translateUi('bold_e0007a5b')}{' '}
              {translateUi('face_to_change_bold_d0eca551')}
            </Note>
          ) : null}
          {layer.textReason ? <Note>{layer.textReason}</Note> : null}
          <div className="grid grid-cols-2 gap-2">
            {(['width', 'height'] as const).map((property) => (
              <label
                key={property}
                htmlFor={`${idPrefix}-${property}-${layer.compId}-${layer.layerId}`}
                className="flex flex-col gap-1 text-xs"
              >
                {property === 'width'
                  ? translateUi('text_box_width_f5c6038c')
                  : translateUi('text_box_height_c1cee723')}
                <Input
                  id={`${idPrefix}-${property}-${layer.compId}-${layer.layerId}`}
                  type="number"
                  aria-label={property}
                  className="h-8 text-xs"
                  disabled={disabled || !!layer.geometryReason || layer[property] == null}
                  value={inputValues[property] ?? edit?.[property] ?? layer[property] ?? ''}
                  aria-invalid={invalidFields.includes(property)}
                  onChange={(event) => typed(property, boxSchema, event.currentTarget.value)}
                  onBlur={() => commitGroup(property)}
                />
              </label>
            ))}
          </div>
          {boxErrors.length ? (
            <p role="alert" className="text-xs text-destructive">
              {translateUi('enter_valid_values_for_64758329')} {boxErrors.join(', ')}
              {translateUi('text_box_dimensions_must_be_positiv_85d70dcd')}
            </p>
          ) : null}
          {layer.geometryReason ? <Note>{layer.geometryReason}</Note> : null}
        </Section>
      ) : null}
    </div>
  );
}

'use client';

import { type LayerDetails, layerDetailsSchema } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SliderField } from '@/components/ui/slider-field';
import type { LayerEditorLayer } from '../../types';

type Patch = (value: Partial<LayerEditorLayer>) => void;

export function LayerDetailControls({
  layer,
  onChange,
  onCommit,
}: {
  layer: LayerEditorLayer;
  onChange: Patch;
  onCommit: Patch;
}) {
  const t = useTranslations('studio');
  const parsed = layerDetailsSchema.safeParse(layer.details ?? {});
  if (!parsed.success)
    return (
      <Button disabled={layer.locked} onClick={() => onCommit({ details: undefined })}>
        {t('resetDetails')}
      </Button>
    );
  const details = parsed.data;
  const { mask, text, stamps = [] } = details;
  const stamp = stamps.at(-1);
  const patch = (update: LayerDetails) => {
    const next = { ...details, ...update };
    return { details: next.mask || next.text || next.stamps?.length ? next : undefined };
  };
  const field = (
    label: string,
    value: number,
    update: (value: number) => LayerDetails,
    min = 0,
    max = 100,
  ) => (
    <SliderField
      label={label + ' %'}
      min={min}
      max={max}
      step={1}
      value={value}
      disabled={layer.locked}
      onChange={(v) => onChange(patch(update(v)))}
      onCommit={(v) => onCommit(patch(update(v)))}
    />
  );
  const toggle = (label: string, selected: boolean, update: LayerDetails) => (
    <Button
      type="button"
      variant={selected ? 'secondary' : 'outline'}
      size="sm"
      aria-pressed={selected}
      onClick={() => onCommit(patch(update))}
    >
      {label}
    </Button>
  );
  const last = (update: Partial<NonNullable<LayerDetails['stamps']>[number]>) => ({
    stamps: stamp ? [...stamps.slice(0, -1), { ...stamp, ...update }] : [],
  });
  return (
    <fieldset disabled={layer.locked} className="flex flex-col gap-2 text-xs">
      <legend className="mb-2">{t('photoMask')}</legend>
      <div className="flex flex-wrap gap-1">
        {(['ellipse', 'rectangle'] as const).map((shape) => (
          <span key={shape}>
            {toggle(t(shape === 'ellipse' ? 'photoOval' : 'photoBox'), mask?.shape === shape, {
              mask:
                mask?.shape === shape
                  ? undefined
                  : { x: 50, y: 50, width: 80, height: 80, ...mask, shape },
            })}
          </span>
        ))}
      </div>
      {mask && (
        <>
          {field('X', mask.x, (x) => ({ mask: { ...mask, x } }))}
          {field('Y', mask.y, (y) => ({ mask: { ...mask, y } }))}
          {field(t('photoWidth'), mask.width, (width) => ({ mask: { ...mask, width } }), 1)}
          {field(t('photoHeight'), mask.height, (height) => ({ mask: { ...mask, height } }), 1)}
        </>
      )}
      {toggle(t('photoType'), !!text, {
        text: text
          ? undefined
          : {
              x: 50,
              y: 50,
              size: 10,
              content: layer.name.slice(0, 80).replace(/\s/g, ' '),
              family: 'sans-serif',
              color: '#ffffff',
              bold: true,
              textOnly: false,
            },
      })}
      {text && (
        <>
          <Input
            aria-label={t('photoType')}
            maxLength={500}
            value={text.content}
            onChange={(e) => onChange(patch({ text: { ...text, content: e.target.value } }))}
            onBlur={(e) => onCommit(patch({ text: { ...text, content: e.target.value } }))}
          />
          <div className="flex flex-wrap items-center gap-1">
            <select
              aria-label={t('photoFont')}
              value={text.family}
              className="rounded border bg-background p-1"
              onChange={(e) =>
                onCommit(patch({ text: { ...text, family: e.target.value as typeof text.family } }))
              }
            >
              {(['sans-serif', 'serif', 'monospace'] as const).map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            {toggle(t('photoBold'), text.bold, { text: { ...text, bold: !text.bold } })}
            <input
              type="color"
              aria-label={t('photoColor')}
              value={text.color}
              onChange={(e) => onCommit(patch({ text: { ...text, color: e.target.value } }))}
            />
          </div>
          {toggle(t('photoTextOnly'), text.textOnly, {
            text: { ...text, textOnly: !text.textOnly },
          })}
          {field(t('photoSize'), text.size, (size) => ({ text: { ...text, size } }), 1)}
          {field('X', text.x, (x) => ({ text: { ...text, x } }))}
          {field('Y', text.y, (y) => ({ text: { ...text, y } }))}
        </>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={stamps.length >= 64 || text?.textOnly}
        onClick={() =>
          onCommit(
            patch({ stamps: [...stamps, { x: 50, y: 50, fromX: 40, fromY: 50, radius: 4 }] }),
          )
        }
      >
        {t('photoClone')} · {stamps.length}/64
      </Button>
      {stamp && (
        <>
          {field(t('photoSource') + ' X', stamp.fromX, (fromX) => last({ fromX }))}
          {field(t('photoSource') + ' Y', stamp.fromY, (fromY) => last({ fromY }))}
          {field('X', stamp.x, (x) => last({ x }))}
          {field('Y', stamp.y, (y) => last({ y }))}
          {field(t('photoRadius'), stamp.radius, (radius) => last({ radius }), 1, 50)}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onCommit(patch({ stamps: stamps.slice(0, -1) }))}
          >
            {t('photoRemove')}
          </Button>
        </>
      )}
    </fieldset>
  );
}

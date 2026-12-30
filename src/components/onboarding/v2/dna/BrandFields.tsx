'use client';

// Brand facts as plain fields: always labelled, always open, saved when the customer leaves them.

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { X } from '@/components/icons';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useDraft } from '../drafts';

type BrandFieldProps = {
  /** Names the field's draft. */
  field: string;
  label: string;
  value: string;
  multiline?: boolean;
  required?: boolean;
  /** Resolves once saved. A rejection keeps what was typed. */
  onCommit: (next: string) => Promise<void>;
};

export function BrandField({
  field,
  label,
  value,
  multiline,
  required,
  onCommit,
}: BrandFieldProps) {
  const id = useId();
  const { text, setText, clear, restored } = useDraft(field, value);
  const commit = () => {
    const next = text.trim();
    if (next === value || (required && !next)) clear();
    else
      onCommit(next).then(
        () => clear(text),
        () => {}, // Already reported. The text stays, and leaving the field tries again.
      );
  };
  // An edit a refresh cut off is finished here; nobody would think to leave the field again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, for the text that came back.
  useEffect(() => {
    if (restored) commit();
  }, [restored]);

  const control = {
    id,
    value: text,
    onChange: (event: { target: { value: string } }) => setText(event.target.value),
    onBlur: commit,
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea {...control} rows={3} className="max-h-48 bg-card text-base" />
      ) : (
        <Input
          {...control}
          autoComplete="organization"
          className="h-[44px] bg-card text-base"
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      )}
    </div>
  );
}

const MAX_COLORS = 8;

export function BrandColorField({
  colors,
  onCommit,
}: {
  colors: string[];
  onCommit: (next: string[]) => void;
}) {
  const tUi = useTranslations('onboarding');
  const [picked, setPicked] = useState<string | null>(null);
  const addId = useId();
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{tUi('liveColors')}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {colors.map((color) => (
          <span
            key={color}
            className="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-card pr-1 pl-2 font-mono text-xs tabular-nums"
          >
            <span
              aria-hidden
              className="size-4 rounded-full border border-border"
              style={{ backgroundColor: color }}
            />
            {color}
            <button
              type="button"
              aria-label={tUi('remove_name_e6a3c4a', { name: color })}
              onClick={() => onCommit(colors.filter((other) => other !== color))}
              className="hit-area rounded-full p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
        {colors.length < MAX_COLORS ? (
          <span className="inline-flex min-h-8 items-center gap-2 text-sm text-muted-foreground">
            <input
              id={addId}
              type="color"
              value={picked ?? colors[0] ?? '#808080'}
              onChange={(event) => setPicked(event.target.value)}
              // The picker reports every color it passes over; only the one left on is saved.
              onBlur={() => {
                if (picked && !colors.some((color) => color.toLowerCase() === picked))
                  onCommit([...colors, picked]);
                setPicked(null);
              }}
              className="size-8 cursor-pointer max-lg:size-[44px] rounded-full border border-border bg-card p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <label htmlFor={addId}>{tUi('xpAddColor')}</label>
          </span>
        ) : null}
      </div>
    </fieldset>
  );
}

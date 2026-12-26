'use client';

// The inspector's control vocabulary. Deliberately plain buttons rather than the
// shadcn Select: every list here is short and the whole point of moving config off
// the node was to end the "four hover-throughs to reach a generator" nested-submenu
// trip. A visible chip row is one click, and it says what the current value IS
// without being opened.

import { useTranslations as useUiTranslations } from 'next-intl';
import { createContext, type ReactNode, useContext, useId } from 'react';
import { cn } from '@/lib/utils';
import { ReferenceTextarea } from '../ReferenceTextarea';

/**
 * The fields whose value differs across the nodes a bulk inspector is editing. A control
 * bound to one of them (its `field`) shows "Mixed" and no current value; choosing a value
 * writes it to every node.
 */
const MixedFieldsContext = createContext<ReadonlySet<string>>(new Set());
export const MixedFieldsProvider = MixedFieldsContext.Provider;

const useIsMixed = (field: string | undefined): boolean => {
  const mixed = useContext(MixedFieldsContext);
  return field !== undefined && mixed.has(field);
};

function MixedBadge() {
  const translateUi = useUiTranslations('studio');
  return (
    <span
      data-testid="mixed-value"
      className="rounded-sm bg-muted px-1 text-[0.6rem] font-medium uppercase tracking-wide text-muted-foreground"
    >
      {translateUi('mixed_7b1d2f0e')}
    </span>
  );
}

export function InspectorSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <p className="text-[0.65rem] font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      {children}
    </section>
  );
}

export function InspectorNote({ children }: { children: ReactNode }) {
  return <p className="text-[0.65rem] leading-snug text-muted-foreground">{children}</p>;
}

export type InspectorOption<T extends string> = {
  value: T;
  label: string;
  /** One short clause under the chip: the ceiling to expect, or why it is unreachable. */
  note?: string;
  disabled?: boolean;
};

export function OptionRow<T extends string>({
  label,
  value,
  options,
  onChange,
  field,
}: {
  label: string;
  value: T | undefined;
  options: readonly InspectorOption<T>[];
  onChange: (value: T) => void;
  /** The data field this row edits; names it for the bulk inspector's Mixed state. */
  field?: string;
}) {
  const mixed = useIsMixed(field);
  if (options.length === 0) return null;

  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {label}
        {mixed ? <MixedBadge /> : null}
      </span>
      <div className="flex flex-wrap gap-1">
        {options.map((option) => {
          const active = !mixed && option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              disabled={option.disabled}
              aria-pressed={active}
              title={option.note}
              onClick={() => onChange(option.value)}
              className={cn(
                'rounded-md border px-2 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                active
                  ? 'border-brand-primary bg-brand-primary/10 font-medium text-brand-primary'
                  : 'border-border text-foreground hover:bg-muted/60',
              )}
            >
              {option.label}
              {option.note ? (
                <span className="ml-1 text-[0.6rem] font-normal text-muted-foreground">
                  {option.note}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function InspectorTextarea({
  nodeId,
  label,
  value,
  placeholder,
  onChange,
  field,
}: {
  label: string;
  value: string;
  placeholder?: string;
  nodeId?: string;
  onChange: (value: string) => void;
  /** The data field this edits; names it for the bulk inspector's Mixed state. */
  field?: string;
}) {
  const translateUi = useUiTranslations('studio');
  const mixed = useIsMixed(field);
  const id = useId();
  return (
    <label htmlFor={id} className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {label}
        {mixed ? <MixedBadge /> : null}
      </span>
      <ReferenceTextarea
        id={id}
        nodeId={nodeId}
        className="nodrag nowheel min-h-16 resize-y rounded-md border border-input bg-transparent px-2 py-1.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        value={mixed ? '' : value}
        placeholder={mixed ? translateUi('mixed_7b1d2f0e') : placeholder}
        onValueChange={onChange}
      />
    </label>
  );
}

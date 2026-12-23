'use client';

// Configure before adding: the module's Recipe for a type not placed yet (window, account, metric,
// breakdown, comparison — whatever its catalog entry and its mapper really take), its size and the
// canvas it goes on. "Agregar al lienzo" is the ordinary place op (useLiveOp) with the statement
// the chips composed: the same write an agent's place makes, no parallel path. The preview redraws
// at the chosen size as the person picks.

import type {
  LiveCanvas,
  LiveLibraryEntry,
  LiveRecipeIngredient,
  LiveSize,
} from '@continuum/contracts';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useLiveCanvases, useLiveOp } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { useLibraryConfig } from './api';
import { say, useLibraryCopy, useLibraryLocale } from './copy';
import { type LibraryStatement, pickedOption, pickOption } from './group';
import { LibraryPreview } from './LibraryPreview';

const SIZES: readonly LiveSize[] = ['S', 'M', 'L', 'XL'];

/** Where a module can be added: Now, and every saved canvas that is not locked. */
export function placeableCanvases(canvases: readonly LiveCanvas[] | undefined): LiveCanvas[] {
  return (canvases ?? []).filter((canvas) => canvas.kind === 'now' || !canvas.locked);
}

function Choice({
  pressed,
  onClick,
  children,
  testId,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'max-w-full truncate rounded-full border px-3 py-1 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        pressed
          ? 'border-primary bg-primary/10 text-foreground'
          : 'border-border/70 text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

function Field({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0 space-y-1.5">
      <legend className="text-xs font-medium text-muted-foreground">{legend}</legend>
      <div className="flex min-w-0 flex-wrap gap-1.5">{children}</div>
    </fieldset>
  );
}

export function ConfigureDialog({
  brandId,
  entry,
  onClose,
}: {
  brandId: string;
  entry: LiveLibraryEntry | null;
  onClose: () => void;
}) {
  const copy = useLibraryCopy();
  const locale = useLibraryLocale();
  const toast = useToastContext();
  const open = entry !== null;
  const config = useLibraryConfig(brandId, entry?.configurable ? entry.type : null, locale);
  const canvases = useLiveCanvases(brandId, open);
  const place = useLiveOp(brandId);
  const [statement, setStatement] = useState<LibraryStatement>({ type: '', params: {} });
  const [size, setSize] = useState<LiveSize>('M');
  const [canvasId, setCanvasId] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    setStatement({ type: entry.type, params: {} });
    setSize(entry.size);
    setCanvasId(null);
    place.reset();
  }, [entry]);

  const targets = useMemo(() => placeableCanvases(canvases.data), [canvases.data]);
  const target = targets.find((canvas) => canvas.id === canvasId) ?? null;
  const targetName = target && target.kind !== 'now' ? target.name : copy.now;
  const ingredients: LiveRecipeIngredient[] = config.data?.ingredients ?? [];

  if (!entry) return null;
  const title = say(entry.title, locale);

  const submit = () => {
    place.mutate(
      {
        canvasId: target && target.kind !== 'now' ? target.id : null,
        op: {
          op: 'place',
          module: {
            type: statement.type,
            ...(Object.keys(statement.params).length > 0 ? { params: statement.params } : {}),
            size,
          },
        },
      },
      {
        onSuccess: () => {
          toast?.show({ title: copy.added(targetName), variant: 'success' });
          onClose();
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="sm:max-w-3xl" data-testid="live-library-configure">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {say(config.data?.question ?? entry.question, locale)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
          <div className="space-y-2">
            <div className="max-h-80 overflow-hidden rounded-lg border border-border/60 bg-muted/30 p-3">
              <LibraryPreview
                eager
                type={entry.type}
                archetype={entry.archetype}
                title={title}
                size={size}
                locale={locale}
              />
            </div>
            <p className="text-xs text-muted-foreground">{copy.sampleNote}</p>
          </div>
          <div className="space-y-4">
            {entry.configurable && config.isPending ? (
              <p className="text-sm text-muted-foreground">{copy.configLoading}</p>
            ) : null}
            {!entry.configurable || (config.isSuccess && ingredients.length === 0) ? (
              <p className="text-sm text-muted-foreground">{copy.nothingToConfigure}</p>
            ) : null}
            {ingredients.map((chip) => {
              const picked = pickedOption(statement, chip);
              return (
                <Field key={`${chip.kind}:${chip.param ?? ''}`} legend={say(chip.label, locale)}>
                  {[chip.current, ...chip.alternatives].map((option) => (
                    <Choice
                      key={option.value}
                      pressed={picked.value === option.value}
                      onClick={() => setStatement((now) => pickOption(now, chip, option))}
                      testId="live-library-option"
                    >
                      {say(option.label, locale)}
                    </Choice>
                  ))}
                </Field>
              );
            })}
            <Field legend={copy.size}>
              {SIZES.map((option) => (
                <Choice key={option} pressed={size === option} onClick={() => setSize(option)}>
                  {copy.sizes[option]}
                </Choice>
              ))}
            </Field>
            <Field legend={copy.canvas}>
              {(targets.length > 0 ? targets : []).map((canvas) => {
                const isNow = canvas.kind === 'now';
                const pressed = isNow ? target === null || target.kind === 'now' : target?.id === canvas.id;
                return (
                  <Choice
                    key={canvas.id}
                    pressed={pressed}
                    onClick={() => setCanvasId(isNow ? null : canvas.id)}
                    testId="live-library-canvas"
                  >
                    {isNow ? copy.now : canvas.name}
                  </Choice>
                );
              })}
              {targets.length === 0 ? (
                <Choice pressed onClick={() => setCanvasId(null)}>
                  {copy.now}
                </Choice>
              ) : null}
            </Field>
          </div>
        </div>
        {place.isError ? (
          <p className="text-sm text-destructive" role="alert">
            {copy.addFailed}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button onClick={submit} disabled={place.isPending} data-testid="live-library-add">
            {place.isPending ? copy.adding : copy.addToCanvas}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

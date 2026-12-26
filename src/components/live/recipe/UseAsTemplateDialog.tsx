'use client';

// "Usar como plantilla" (F06): duplicates a canvas into another brand the person can open in Live.
// Every module keeps its Recipe; the Backend maps accounts and platforms to the target's own and
// flags what it cannot map (the module lands with a "to resolve" state naming what is missing).
// The dialog lists the target brands, takes a name, and then shows what landed and what is flagged.

import type { LiveTemplateResponse } from '@continuum/contracts';
import { useEffect, useState } from 'react';
import { CircleCheck, CircleDashed } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { useCanvasTemplate, useTemplateTargets } from './api';
import { say, useRecipeCopy, useRecipeLocale } from './copy';

export type UseAsTemplateDialogProps = {
  brandId: string;
  canvasId: string;
  canvasName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the new canvas in the target brand (e.g. to offer switching brand). */
  onDone?: (response: LiveTemplateResponse) => void;
};

export function UseAsTemplateDialog({
  brandId,
  canvasId,
  canvasName,
  open,
  onOpenChange,
  onDone,
}: UseAsTemplateDialogProps) {
  const copy = useRecipeCopy();
  const locale = useRecipeLocale();
  const targets = useTemplateTargets(brandId, open);
  const template = useCanvasTemplate(brandId);
  const [target, setTarget] = useState<string | null>(null);
  const [name, setName] = useState(canvasName);
  const [result, setResult] = useState<LiveTemplateResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setName(canvasName);
    template.reset();
    // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the dialog opens
  }, [open, canvasName]);
  useEffect(() => {
    if (!target && targets.data?.[0]) setTarget(targets.data[0].brandId);
  }, [target, targets.data]);

  const targetName = targets.data?.find((t) => t.brandId === result?.canvas.brandId)?.name ?? '';
  const submit = () => {
    if (!target) return;
    template.mutate(
      { canvasId, targetBrandId: target, ...(name.trim() ? { name: name.trim() } : {}) },
      {
        onSuccess: (response) => {
          setResult(response);
          onDone?.(response);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-lg"
        data-testid="recipe-template-dialog"
      >
        <DialogHeader>
          <DialogTitle>{copy.templateTitle}</DialogTitle>
          <DialogDescription>{copy.templateDescription}</DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="space-y-3" data-testid="recipe-template-result">
            <p className="text-sm">{copy.templateDone(result.modules.length, targetName)}</p>
            <ul className="divide-y divide-border/60 rounded-md border border-border/70">
              {result.mapping.map((item) => {
                const module = result.modules.find((m) => m.id === item.moduleId);
                const flagged = item.status === 'needs_input';
                return (
                  <li
                    key={item.moduleId}
                    className="flex items-start gap-2 px-3 py-2 text-sm"
                    data-status={item.status}
                  >
                    {flagged ? (
                      <CircleDashed
                        className="mt-0.5 size-4 shrink-0 text-warning"
                        aria-hidden="true"
                      />
                    ) : (
                      <CircleCheck
                        className="mt-0.5 size-4 shrink-0 text-success"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate font-medium">{module?.title ?? item.type}</p>
                      {flagged ? (
                        <p className="text-xs text-muted-foreground">{module?.envelope.reason}</p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {item.params
                            .filter((p) => p.status === 'mapped')
                            .map((p) => say(p.note, locale))
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                    <Badge
                      variant={flagged ? 'warning' : 'muted'}
                      className="h-5 shrink-0 px-1.5 text-[10px]"
                    >
                      {flagged ? copy.templateFlagged : copy.templateMapped}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <div className="space-y-4">
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">{copy.templateTarget}</legend>
              {targets.data && targets.data.length === 0 ? (
                <p className="text-sm text-muted-foreground">{copy.templateNoTargets}</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {(targets.data ?? []).map((option) => (
                    <button
                      key={option.brandId}
                      type="button"
                      aria-pressed={target === option.brandId}
                      className={cn(
                        'max-w-full truncate rounded-full border px-3 py-1 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                        target === option.brandId
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'border-border/70 text-muted-foreground hover:text-foreground',
                      )}
                      onClick={() => setTarget(option.brandId)}
                      data-testid="recipe-template-target"
                    >
                      {option.name}
                    </button>
                  ))}
                </div>
              )}
            </fieldset>
            <div className="space-y-1.5">
              <Label htmlFor="recipe-template-name">{copy.templateName}</Label>
              <Input
                id="recipe-template-name"
                value={name}
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            {template.isError ? (
              <p className="text-sm text-destructive" role="alert">
                {copy.templateFailed}
              </p>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {copy.templateClose}
          </Button>
          {result ? null : (
            <Button
              onClick={submit}
              disabled={!target || template.isPending}
              data-testid="recipe-template-submit"
            >
              {template.isPending ? copy.templateWorking : copy.templateSubmit}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

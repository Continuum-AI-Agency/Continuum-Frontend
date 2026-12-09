'use client';

// "Learned today" / "Everything": the facts Continuum may rely on, newest first. Each can be edited
// (the Backend rewrites its brand-knowledge document) or deleted (archived, and taken out of brand
// knowledge), after a confirmation that says so.

import type { LearnedFact } from '@continuum/contracts';
import { Pencil, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { type FactScope, useArchiveFact, useEditFact, useLearnedFacts } from './api';
import { useContextCopy, useContextLocale } from './copy';

function FactRow({ brandId, fact }: { brandId: string; fact: LearnedFact }) {
  const copy = useContextCopy();
  const locale = useContextLocale();
  const editId = useId();
  const edit = useEditFact(brandId);
  const archive = useArchiveFact(brandId);
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm'>('view');
  const [draft, setDraft] = useState(fact.text);
  const when = new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(fact.createdAt));

  return (
    <li
      className="group flex flex-col gap-2 border-b border-border/60 py-3 last:border-b-0"
      data-fact-id={fact.id}
    >
      {mode === 'edit' ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const text = draft.trim();
            if (!text || text === fact.text) return setMode('view');
            edit.mutate({ factId: fact.id, text }, { onSuccess: () => setMode('view') });
          }}
        >
          <label htmlFor={editId} className="sr-only">
            {copy.editAria}
          </label>
          <Textarea
            id={editId}
            value={draft}
            maxLength={2000}
            rows={3}
            onChange={(event) => setDraft(event.target.value)}
            className="text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode('view')}>
              {copy.cancel}
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="cta"
              disabled={edit.isPending || !draft.trim()}
            >
              {edit.isPending ? copy.saving : copy.save}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-sm leading-relaxed text-foreground">{fact.text}</p>
          <div className="flex shrink-0 gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={copy.editAria}
              onClick={() => {
                setDraft(fact.text);
                setMode('edit');
              }}
            >
              <Pencil aria-hidden="true" />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={copy.removeAria}
              onClick={() => setMode('confirm')}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {mode === 'confirm' && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2"
          role="alertdialog"
          aria-label={copy.removeConfirm}
        >
          <div className="min-w-0 text-xs">
            <p className="font-medium text-foreground">{copy.removeConfirm}</p>
            <p className="text-muted-foreground">{copy.removeConfirmBody}</p>
          </div>
          <div className="flex gap-2">
            <Button size="xs" variant="ghost" onClick={() => setMode('view')}>
              {copy.cancel}
            </Button>
            <Button
              size="xs"
              variant="destructive"
              disabled={archive.isPending}
              onClick={() => archive.mutate({ factId: fact.id })}
            >
              {copy.remove}
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Badge variant="muted">{copy.source[fact.source]}</Badge>
        <Badge variant="outline">{fact.category}</Badge>
        <span className="tabular-nums">{when}</span>
      </div>
    </li>
  );
}

export function FactList({
  brandId,
  scope,
  active,
}: {
  brandId: string;
  scope: FactScope;
  active: boolean;
}) {
  const copy = useContextCopy();
  const facts = useLearnedFacts(brandId, scope, active);

  if (facts.isPending) {
    return (
      <div className="flex flex-col gap-3 py-2" aria-busy="true">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }
  if (facts.isError) {
    return (
      <div className="flex flex-col items-start gap-2 py-6 text-sm">
        <p className="text-muted-foreground">{copy.failed}</p>
        <Button size="sm" variant="outline" onClick={() => void facts.refetch()}>
          {copy.retry}
        </Button>
      </div>
    );
  }
  if (facts.data.facts.length === 0) {
    return (
      <div
        className="flex flex-col gap-1 py-8 text-center"
        data-testid={`context-facts-empty-${scope}`}
      >
        <p className="text-sm font-medium text-foreground">
          {scope === 'today' ? copy.emptyToday : copy.emptyAll}
        </p>
        <p className="text-xs text-muted-foreground">
          {scope === 'today' ? copy.emptyTodayBody : copy.emptyAllBody}
        </p>
      </div>
    );
  }
  return (
    <ul className="flex flex-col" data-testid={`context-facts-${scope}`}>
      {facts.data.facts.map((fact) => (
        <FactRow key={fact.id} brandId={brandId} fact={fact} />
      ))}
    </ul>
  );
}

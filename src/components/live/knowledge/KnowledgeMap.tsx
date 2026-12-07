'use client';

// <KnowledgeMap brandId> — F32: what Continuum knows about the brand, as cards (voice, audience,
// persona, PMF, margin, sales channels, documents, automatic analyses). Every item shows its value,
// its source and the date it is true as of, and its own status (up to date, expiring, to confirm,
// missing). An item a person can correct is edited in place ("no es 150, es 100"); saving answers
// which modules recomputed, and those light up on the canvas (highlight.ts). An old item asks to be
// confirmed (<ExpiringFactPrompt>).

import type {
  LiveKnowledgeCard,
  LiveKnowledgeItem,
  LiveKnowledgeStatus,
} from '@continuum/contracts';
import { Pencil, Upload } from 'lucide-react';
import { useId, useState } from 'react';
import { OfflineSalesUpload, useFunnelCopy } from '@/components/live/funnel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { useEditKnowledge, useKnowledgeMap } from './api';
import { useKnowledgeCopy, useKnowledgeLocale } from './copy';
import { ExpiringFactPrompt } from './ExpiringFactPrompt';

const STATUS_VARIANT: Record<LiveKnowledgeStatus, 'success' | 'warning' | 'destructive' | 'muted'> =
  {
    fresh: 'success',
    expiring: 'warning',
    stale: 'destructive',
    missing: 'muted',
  };

function useDay() {
  const locale = useKnowledgeLocale();
  const format = new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    dateStyle: 'medium',
  });
  return (iso: string) => format.format(new Date(iso));
}

function KnowledgeItemRow({ brandId, item }: { brandId: string; item: LiveKnowledgeItem }) {
  const copy = useKnowledgeCopy();
  const locale = useKnowledgeLocale();
  const day = useDay();
  const fieldId = useId();
  const edit = useEditKnowledge(brandId, locale);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.value ?? '');
  const [saved, setSaved] = useState<string | null>(null);
  const label = item.label[locale];

  const startEdit = () => {
    setDraft(item.value ?? '');
    setSaved(null);
    setEditing(true);
  };

  return (
    <li
      className="group flex flex-col gap-1.5 border-b border-border/60 py-2.5 last:border-b-0"
      data-testid="knowledge-item"
      data-item-key={item.key}
      data-status={item.status}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-xs font-medium text-muted-foreground">{label}</p>
        <div className="flex shrink-0 items-center gap-1">
          <Badge variant={STATUS_VARIANT[item.status]}>{copy.status[item.status]}</Badge>
          {item.editable && !editing ? (
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={copy.editAria(label)}
              onClick={startEdit}
            >
              <Pencil aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>

      {editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = draft.trim();
            if (!value || value === item.value) return setEditing(false);
            edit.mutate(
              { key: item.key, value },
              {
                onSuccess: (data) => {
                  setEditing(false);
                  setSaved(
                    data.dependents.length > 0
                      ? copy.recomputed(data.dependents.length)
                      : copy.nothingRecomputed,
                  );
                },
              },
            );
          }}
        >
          <label className="sr-only" htmlFor={fieldId}>
            {copy.editAria(label)}
          </label>
          <Textarea
            id={fieldId}
            value={draft}
            rows={2}
            maxLength={2000}
            onChange={(event) => setDraft(event.target.value)}
            className="text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="xs" variant="ghost" onClick={() => setEditing(false)}>
              {copy.cancel}
            </Button>
            <Button
              type="submit"
              size="xs"
              variant="cta"
              disabled={edit.isPending || !draft.trim()}
            >
              {edit.isPending ? copy.saving : copy.save}
            </Button>
          </div>
          {edit.isError ? <p className="text-xs text-destructive">{copy.saveFailed}</p> : null}
        </form>
      ) : (
        <p
          className={cn(
            'text-sm leading-relaxed',
            item.value ? 'text-foreground' : 'italic text-muted-foreground',
          )}
          data-testid="knowledge-value"
        >
          {item.value ?? copy.unknown}
        </p>
      )}

      {item.source || item.asOf ? (
        <p
          className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground"
          data-testid="knowledge-provenance"
        >
          {item.source ? <span>{item.source.label[locale]}</span> : null}
          {item.asOf ? <span className="tabular-nums">· {copy.asOf(day(item.asOf))}</span> : null}
          {item.expiresAt && item.status !== 'stale' ? (
            <span className="tabular-nums">· {copy.expires(day(item.expiresAt))}</span>
          ) : null}
          {!item.editable ? <span>· {copy.automatic}</span> : null}
        </p>
      ) : null}

      {!editing && item.confirmPrompt ? (
        <ExpiringFactPrompt brandId={brandId} item={item} onChange={startEdit} />
      ) : null}
      {saved ? (
        <p
          className="text-xs text-emerald-700 dark:text-emerald-300"
          role="status"
          data-testid="knowledge-saved"
        >
          {saved}
        </p>
      ) : null}
    </li>
  );
}

/** F37 — the sales channels card is where a team adds the sales Continuum cannot read (the CSV). */
function SalesUploadToggle({ brandId }: { brandId: string }) {
  const copy = useFunnelCopy();
  const [open, setOpen] = useState(false);
  if (open) {
    return (
      <div className="mt-2 border-t border-border/60 pt-2" data-testid="knowledge-sales-upload">
        <OfflineSalesUpload brandId={brandId} onUploaded={() => setOpen(false)} />
      </div>
    );
  }
  return (
    <Button
      size="sm"
      variant="ghost"
      className="mt-1 h-7 px-2 text-xs"
      onClick={() => setOpen(true)}
      data-testid="knowledge-sales-upload-open"
    >
      <Upload aria-hidden="true" />
      {copy.offerButton}
    </Button>
  );
}

function KnowledgeCardView({ brandId, card }: { brandId: string; card: LiveKnowledgeCard }) {
  const copy = useKnowledgeCopy();
  const locale = useKnowledgeLocale();
  return (
    <Card
      className="min-w-0"
      data-testid="knowledge-card"
      data-card-key={card.key}
      data-status={card.status}
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-1">
        <CardTitle className="text-sm">{card.title[locale]}</CardTitle>
        <Badge variant={STATUS_VARIANT[card.status]}>{copy.status[card.status]}</Badge>
      </CardHeader>
      <CardContent>
        {card.items.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">{copy.emptyCard}</p>
        ) : (
          <ul className="flex flex-col">
            {card.items.map((item) => (
              <KnowledgeItemRow key={item.key} brandId={brandId} item={item} />
            ))}
          </ul>
        )}
        {card.key === 'sales_channels' ? <SalesUploadToggle brandId={brandId} /> : null}
      </CardContent>
    </Card>
  );
}

export function KnowledgeMap({
  brandId,
  active = true,
  className,
}: {
  brandId: string;
  /** False while hidden (a closed drawer tab): nothing is read until it shows. */
  active?: boolean;
  className?: string;
}) {
  const copy = useKnowledgeCopy();
  const locale = useKnowledgeLocale();
  const map = useKnowledgeMap(brandId, locale, active);

  if (map.isPending) {
    return (
      <div
        className={cn('flex flex-col gap-3', className)}
        aria-busy="true"
        role="status"
        aria-label={copy.loading}
      >
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-40 w-full" />
        ))}
      </div>
    );
  }
  if (map.isError) {
    const notEnabled = map.error instanceof ApiError && map.error.code === 'live_not_enabled';
    return (
      <div className="flex flex-col items-start gap-2 py-6 text-sm" data-testid="knowledge-error">
        <p className="text-muted-foreground">{notEnabled ? copy.notEnabled : copy.failed}</p>
        {!notEnabled ? (
          <Button size="sm" variant="outline" onClick={() => void map.refetch()}>
            {copy.retry}
          </Button>
        ) : null}
      </div>
    );
  }
  const { cards, unread } = map.data.map;
  const reading = map.data.map.reading ?? [];
  return (
    <section
      className={cn('@container flex flex-col gap-3', className)}
      data-testid="knowledge-map"
      aria-label={copy.title}
    >
      <header className="flex flex-col gap-0.5">
        <h2 className="text-base font-semibold text-foreground">{copy.title}</h2>
        <p className="text-xs text-muted-foreground">{copy.description}</p>
        {unread.length > 0 ? (
          <p className="text-xs text-amber-800 dark:text-amber-300">
            {copy.unread(unread.join(', '))}
          </p>
        ) : null}
        {reading.length > 0 ? (
          <p className="text-xs text-muted-foreground" aria-live="polite" data-testid="knowledge-reading">
            {copy.reading(reading.join(', '))}
          </p>
        ) : null}
      </header>
      <div className="grid gap-3 @lg:grid-cols-2 @5xl:grid-cols-4">
        {cards.map((card) => (
          <KnowledgeCardView key={card.key} brandId={brandId} card={card} />
        ))}
      </div>
    </section>
  );
}

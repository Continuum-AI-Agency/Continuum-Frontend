'use client';

// F41 — the agency's portfolio: one card per brand with its traffic light, active alerts and
// pending Actions, ordered by urgency by the Backend. A tap enters the brand and opens its Live; a
// brand off the Live beta shows its card but opens the classic Home instead.

import type { LiveTone, PortfolioCard } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { isLiveNotEnabled } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { formatFigureValue } from '../archetypes/format';
import { usePortfolio } from './api';
import { type AgencyCopy, useAgencyCopy, useAgencyLocale } from './copy';

const LIGHT: Record<LiveTone, string> = {
  bad: 'bg-red-500',
  warning: 'bg-amber-400',
  info: 'bg-sky-500',
  good: 'bg-emerald-500',
  neutral: 'bg-muted-foreground/40',
};

export type AgencyPortfolioProps = {
  /** Enter a Live brand: switch to it and open its Live. */
  onOpenBrand: (brandId: string) => void;
  /** Enter a brand off the beta: switch to it and open the classic Home. */
  onOpenClassic?: (brandId: string) => void;
  className?: string;
};

export function PortfolioCardView({
  card,
  copy,
  onOpenBrand,
  onOpenClassic,
}: {
  card: PortfolioCard;
  copy: AgencyCopy;
  onOpenBrand: (brandId: string) => void;
  onOpenClassic?: (brandId: string) => void;
}) {
  const locale = useAgencyLocale();
  const open = () => (card.liveEnabled ? onOpenBrand(card.brandId) : onOpenClassic?.(card.brandId));
  return (
    <Card
      data-testid="portfolio-card"
      data-health={card.health}
      className={cn('flex h-full flex-col gap-3', !card.liveEnabled && 'opacity-80')}
    >
      <CardHeader className="gap-1">
        <div className="flex items-start gap-2">
          <span
            role="img"
            aria-label={copy.health[card.health]}
            className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', LIGHT[card.health])}
          />
          <CardTitle className="line-clamp-2 text-base leading-snug">{card.brandName}</CardTitle>
        </div>
        {card.healthReason ? (
          <CardDescription className="text-xs">{card.healthReason}</CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={card.alerts > 0 ? 'destructive' : 'secondary'}>
            {copy.alerts(card.alerts)}
          </Badge>
          <Badge variant={card.pendingActions > 0 ? 'default' : 'secondary'}>
            {copy.pending(card.pendingActions)}
          </Badge>
          <Badge variant="outline">
            {copy.connections(card.connections.healthy, card.connections.total)}
          </Badge>
        </div>
        {card.figures.length > 0 ? (
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
            {card.figures.map((figure) => (
              <div key={figure.label} className="min-w-0">
                <dt className="truncate text-xs text-muted-foreground">{figure.label}</dt>
                <dd className="font-medium tabular-nums">
                  {formatFigureValue(figure, locale, { compact: true })}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="mt-auto">
          {card.liveEnabled ? (
            <Button size="sm" className="w-full" onClick={open}>
              {copy.openLive}
            </Button>
          ) : (
            <div className="flex flex-col gap-1.5">
              <p className="text-xs text-muted-foreground">{copy.liveOff}</p>
              {onOpenClassic ? (
                <Button size="sm" variant="outline" className="w-full" onClick={open}>
                  {copy.openClassic}
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function AgencyPortfolio({ onOpenBrand, onOpenClassic, className }: AgencyPortfolioProps) {
  const copy = useAgencyCopy();
  const locale = useAgencyLocale();
  const portfolio = usePortfolio(locale);

  let body: ReactNode;
  if (portfolio.isPending) {
    body = (
      <div
        className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3"
        role="status"
        aria-label={copy.loading}
      >
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-44 w-full" />
        ))}
      </div>
    );
  } else if (portfolio.isError) {
    body = (
      <div className="flex flex-col items-start gap-2 text-sm">
        <p>{isLiveNotEnabled(portfolio.error) ? copy.notEnabled : copy.failed}</p>
        {!isLiveNotEnabled(portfolio.error) ? (
          <Button size="sm" variant="outline" onClick={() => void portfolio.refetch()}>
            {copy.retry}
          </Button>
        ) : null}
      </div>
    );
  } else if (portfolio.data.cards.length === 0) {
    body = <p className="text-sm text-muted-foreground">{copy.empty}</p>;
  } else {
    body = (
      <ul className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3">
        {portfolio.data.cards.map((card) => (
          <li key={card.brandId} className="min-w-0">
            <PortfolioCardView
              card={card}
              copy={copy}
              onOpenBrand={onOpenBrand}
              {...(onOpenClassic ? { onOpenClassic } : {})}
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section
      className={cn('@container flex flex-col gap-3', className)}
      aria-labelledby="agency-portfolio-title"
    >
      <header>
        <h2 id="agency-portfolio-title" className="text-lg font-semibold">
          {copy.portfolioTitle}
        </h2>
        <p className="text-sm text-muted-foreground">{copy.portfolioDescription}</p>
      </header>
      {body}
    </section>
  );
}

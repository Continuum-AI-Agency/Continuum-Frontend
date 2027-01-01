'use client';

import type { PipelineQuote } from '@continuum/contracts';
import { useLocale, useTranslations as useUiTranslations } from 'next-intl';
import { useCallback } from 'react';
import { CircleQuestionMark } from '@/components/icons';
import { formatCurrency } from '@/lib/money/display';
import { useNodeTitles } from '../../hooks/useNodeTitles';

/** Credits (1 = USD $0.01 billed) as the money a person reads ("$2.30 USD"). */
export function useBilledMoney(): (minor: number) => string {
  const locale = useLocale();
  return useCallback((minor: number) => formatCurrency(minor / 100, 'USD', locale), [locale]);
}

const VISIBLE_NODES = 6;

/**
 * A quote as a person checks it: the total, what each node costs, the costs nobody can state
 * up front and what the numbers assume. Shared by the Run price chip and the publish view.
 */
export function QuoteBreakdown({ quote }: { quote: PipelineQuote }) {
  const translateUi = useUiTranslations('studio');
  const money = useBilledMoney();
  const titleOf = useNodeTitles();

  // A batch prices one line per item; a person reads one row per node.
  const byNode = new Map<string, { model: string; minor: number | null }>();
  for (const line of quote.runs.flatMap((run) => run.lines)) {
    const seen = byNode.get(line.node_id);
    const minor =
      line.amount_minor === null || seen?.minor === null
        ? null
        : (seen?.minor ?? 0) + line.amount_minor;
    byNode.set(line.node_id, { model: line.model, minor });
  }
  const rows = [...byNode.entries()];
  const hidden = rows.length - VISIBLE_NODES;

  return (
    <div className="grid gap-3 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-muted-foreground">{translateUi('runPriceExpected')}</span>
        <span className="font-mono text-base font-medium tabular-nums text-foreground">
          {money(quote.expected_minor)}
          {quote.unknown.length > 0 ? ' + ?' : ''}
        </span>
      </div>
      {quote.worst_case_minor > quote.expected_minor ? (
        <div className="flex items-baseline justify-between gap-3 text-xs">
          <span className="text-muted-foreground">{translateUi('runPriceWorstCase')}</span>
          <span className="font-mono tabular-nums text-foreground">
            {money(quote.worst_case_minor)}
          </span>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <ul
          className="grid gap-1 border-t border-border/70 pt-2 text-xs"
          aria-label={translateUi('runPriceLines')}
        >
          {rows.slice(0, VISIBLE_NODES).map(([nodeId, row]) => (
            <li key={nodeId} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
              <span className="min-w-0 truncate">
                <span className="text-foreground">{titleOf(nodeId)}</span>{' '}
                <span className="text-muted-foreground">{row.model}</span>
              </span>
              <span className="font-mono tabular-nums text-foreground">
                {row.minor === null ? '?' : money(row.minor)}
              </span>
            </li>
          ))}
          {hidden > 0 ? (
            <li className="text-muted-foreground">
              {translateUi('runPriceMoreNodes', { count: hidden })}
            </li>
          ) : null}
        </ul>
      ) : null}

      {quote.unknown.length > 0 ? (
        <ul className="grid gap-1 text-xs" aria-label={translateUi('runPriceUnknown')}>
          {quote.unknown.map((entry) => (
            <li key={entry.node_id} className="flex gap-1.5 text-warning">
              <CircleQuestionMark className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                <span className="font-medium">{titleOf(entry.node_id)}</span>: {entry.reason}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <ul className="grid gap-0.5 text-xs text-muted-foreground">
        {quote.assumptions.map((assumption) => (
          <li key={assumption}>{assumption}</li>
        ))}
      </ul>
    </div>
  );
}

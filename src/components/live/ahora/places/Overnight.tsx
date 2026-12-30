'use client';

// «Anoche» on Ahora, as the approved S1 draws it: what ran on its own between 22:00 and 07:00 in
// the brand's day, oldest first, each line with its time, where it happened and why, a chip saying
// until when Ahora shows it («hasta las 12:00», the slot's hours), and a foot that says where
// what was done is kept (Ejecutar › Hecho), with the link there.

import { type LiveLocale, liveAhoraSlot } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { Clock, Moon } from '@/components/icons';
import { openExecute } from '../../execute/events';
import { ahoraPlaceCopy } from './copy';
import { PlaceChip, PlaceFoot, PlaceHead, PlaceLink, PlaceMark } from './kit';
import type { OvernightItem } from './placeReads';

export function AhoraOvernight({
  title,
  night,
  locale,
  tools,
}: {
  title: string;
  night: readonly OvernightItem[];
  locale: LiveLocale;
  tools?: ReactNode;
}) {
  const copy = ahoraPlaceCopy(locale).overnight;
  const until = liveAhoraSlot('overnight')?.hours?.[1];
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-overnight">
      <PlaceHead
        className="items-center"
        dot={false}
        end={
          until !== undefined ? (
            <PlaceChip icon={<Clock aria-hidden="true" />}>{copy.until(until)}</PlaceChip>
          ) : undefined
        }
        sub={copy.window}
        title={
          <span className="inline-flex items-center gap-2 [&_svg]:size-4">
            <Moon aria-hidden="true" />
            {title}
          </span>
        }
        tools={tools}
      />
      <ol className="mt-2 flex min-w-0 flex-col">
        {night.map((item) => (
          <li
            className="grid grid-cols-[44px_22px_minmax(0,1fr)] items-start gap-2 border-[var(--live-line-soft)] border-t py-2 first:border-t-0"
            data-testid="live-ahora-overnight-item"
            key={item.id}
          >
            <span className="pt-[3px] font-mono text-[12px] text-[var(--live-ink-muted)] tabular-nums">
              {item.time}
            </span>
            <PlaceMark mark={item.mark} />
            <span className="min-w-0 text-[13px] text-[var(--live-ink)] leading-[1.4]">
              {item.title}
              {item.body ? (
                <small className="block text-[12px] text-[var(--live-ink-muted)]">
                  {item.body}
                </small>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      <PlaceFoot action={<PlaceLink onClick={() => openExecute()}>{copy.seeAll}</PlaceLink>}>
        {copy.foot}
      </PlaceFoot>
    </div>
  );
}

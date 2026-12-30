'use client';

// Ahora's own presentation of a slot (approved screens S1, S2, S5): a slot built for Ahora draws its
// card here instead of the default section (a title over the module frames). A slot not built yet,
// or one whose modules are not in, draws as before (null). Only Ahora uses these; the project tabs
// and the chat keep the module look they have.

import type { LiveLocale, LiveModule } from '@continuum/contracts';
import type { ReactNode } from 'react';
import type { LiveStreamSection } from '../../layout/solver';
import { type AhoraDay, ahoraToday } from './day';
import { AhoraWaiting } from './Waiting';

export { type AhoraDay, ahoraToday };

export function ahoraPlaceOf({
  section,
  byId,
  locale,
  day,
  tools,
}: {
  section: LiveStreamSection;
  byId: ReadonlyMap<string, LiveModule>;
  locale: LiveLocale;
  day: AhoraDay | null;
  tools: ReactNode;
}): ReactNode | null {
  const members = section.placements.flatMap((placement) => byId.get(placement.id) ?? []);
  if (members.length === 0) return null;
  const title = section.title ?? section.slot ?? '';
  switch (section.slot) {
    case 'waiting':
      return (
        <AhoraWaiting
          locale={locale}
          members={members}
          timeZone={day?.timeZone ?? null}
          title={title}
          today={day?.today ?? null}
          tools={tools}
        />
      );
    default:
      return null;
  }
}

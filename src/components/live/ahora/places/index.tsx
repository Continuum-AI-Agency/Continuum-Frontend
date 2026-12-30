'use client';

// Ahora's own presentation of a slot (approved screens S1, S2, S5): a slot built for Ahora draws its
// card here instead of the default section (a title over the module frames). A slot not built yet,
// or one whose modules are not in, draws as before (null). Only Ahora uses these; the project tabs
// and the chat keep the module look they have.

import type { LiveLocale, LiveModule } from '@continuum/contracts';
import type { ReactNode } from 'react';
import type { LiveStreamSection } from '../../layout/solver';
import { AhoraBest } from './Best';
import { type AhoraDay, ahoraToday } from './day';
import { AhoraFading } from './Fading';
import { AhoraOvernight } from './Overnight';
import { AhoraPacing } from './Pacing';
import {
  bestOfModule,
  fadingOfModule,
  overnightOfModule,
  pacingOfModule,
  studioOfModule,
} from './placeReads';
import { AhoraStudio } from './Studio';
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
    case 'overnight': {
      const module = members.find((member) => member.type === 'home-overnight');
      const night = module
        ? overnightOfModule(module, day?.today ?? null, day?.timeZone ?? null)
        : null;
      return night ? (
        <AhoraOvernight locale={locale} night={night} title={title} tools={tools} />
      ) : null;
    }
    case 'pacing': {
      const module = members.find((member) => member.type === 'paid-budget-pacing');
      const pace = module ? pacingOfModule(module) : null;
      return pace ? (
        <AhoraPacing
          locale={locale}
          pace={pace}
          title={title}
          today={day?.today ?? null}
          tools={tools}
        />
      ) : null;
    }
    case 'fading': {
      const module = members.find((member) => member.type === 'fading-creative-alert');
      const fading = module ? fadingOfModule(module) : null;
      return module && fading ? (
        <AhoraFading fading={fading} locale={locale} module={module} title={title} tools={tools} />
      ) : null;
    }
    case 'studio': {
      const module = members.find((member) => member.type === 'library-review-queue');
      const studio = module ? studioOfModule(module) : null;
      return module && studio ? (
        <AhoraStudio locale={locale} module={module} studio={studio} title={title} tools={tools} />
      ) : null;
    }
    case 'best': {
      const groups = members.flatMap((module) => {
        const read = bestOfModule(module, locale);
        return read ? [{ module, read }] : [];
      });
      return groups.length > 0 ? (
        <AhoraBest groups={groups} locale={locale} title={title} tools={tools} />
      ) : null;
    }
    default:
      return null;
  }
}

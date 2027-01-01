'use client';

// Ahora's own presentation of a slot (approved screens S1, S2, S5): a slot built for Ahora draws its
// card here instead of the default section (a title over the module frames). A slot not built yet,
// or one whose modules are not in, draws as before (null). Only Ahora uses these; the project tabs
// and the chat keep the module look they have.

import type { LiveLocale, LiveModule, ScoutFinding } from '@continuum/contracts';
import type { ReactNode } from 'react';
import type { LiveStreamSection } from '../../layout/solver';
import { AhoraBest } from './Best';
import { AhoraCompetition } from './Competition';
import { type AhoraDay, ahoraToday } from './day';
import { AhoraFading } from './Fading';
import { AhoraOrganicWeek } from './OrganicWeek';
import { AhoraOvernight } from './Overnight';
import { AhoraPacing } from './Pacing';
import { AhoraPlanner } from './Planner';
import {
  ahoraNightOf,
  bestOfModule,
  competitionOfModule,
  fadingOfModule,
  organicWeekOfModule,
  pacingOfModule,
  plannerWeekOfModule,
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
  scoutNight = [],
}: {
  section: LiveStreamSection;
  byId: ReadonlyMap<string, LiveModule>;
  locale: LiveLocale;
  day: AhoraDay | null;
  tools: ReactNode;
  /** What Scout found overnight that is not already a row of «Lo que espera de ti». */
  scoutNight?: readonly ScoutFinding[];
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
      const night = ahoraNightOf(module, scoutNight, day?.today ?? null, day?.timeZone ?? null);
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
      const fading = module
        ? fadingOfModule(module, day?.today ?? null, day?.now ?? null, locale)
        : null;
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
    case 'planner': {
      const module = members.find((member) => member.type === 'planner-week-glance');
      const week = module ? plannerWeekOfModule(module, day?.today ?? null, locale) : null;
      return week ? <AhoraPlanner locale={locale} title={title} tools={tools} week={week} /> : null;
    }
    case 'organicWeek': {
      const module = members.find((member) => member.type === 'home-organic-week');
      const week = module
        ? organicWeekOfModule(module, day?.today ?? null, day?.now ?? null, locale)
        : null;
      return module && week && week.figures.length > 0 ? (
        <AhoraOrganicWeek
          figures={week.figures}
          leftOut={week.leftOut}
          module={module}
          title={title}
          tools={tools}
        />
      ) : null;
    }
    case 'competition': {
      const module = members.find((member) => member.type === 'competitor-new-ads-alert');
      const news = module ? competitionOfModule(module, day?.today ?? null, locale) : null;
      return module && news ? (
        <AhoraCompetition locale={locale} module={module} news={news} title={title} tools={tools} />
      ) : null;
    }
    default:
      return null;
  }
}

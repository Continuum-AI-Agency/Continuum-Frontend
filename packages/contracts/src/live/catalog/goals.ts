// Continuum Live catalog — goals (stage 5, "metas gana seguimiento por meta y por periodo"): how
// each goal target the team set is doing in its period, how it did in the periods before, and which
// goals are falling behind.
//
// A goal is one row of brand_profiles.home_goal_targets (how much of an objective, over which
// period; home/reads/goalTargets.ts), read against the same stored account overviews the Home
// brief's goal sentence sums (brand_profiles.reporting_cache), so a goal reads the same figure on
// the canvas as in the brief. Mappers: Continuum-Backend/App/live/catalog/goals/.
//
// No title names a window: each goal carries its own period (week, month, quarter or custom), and
// the module speaks in it.

import { HOME_READ_PATHS } from '../../home/reads/envelope';
import type { LiveCatalogEntry, LiveLocalized } from '../catalog';

const t = (es: string, en: string): LiveLocalized => ({ es, en });

/** The goal targets are what every module here is about; the read adds their results. */
const GOAL_TARGETS = { surface: 'http', endpoint: HOME_READ_PATHS.goalTargets } as const;

const GOAL_WORDS = ['meta', 'metas', 'objetivo', 'objetivos', 'goal', 'goals', 'target', 'targets'];

export const LIVE_GOALS_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: 'goal-progress',
    product: 'performance',
    archetype: 'gauge',
    title: t(
      'Meta del periodo: resultado, ritmo contra lo esperado y cierre proyectado',
      'Goal this period: result, pace against expected and projected close',
    ),
    question: t('¿Vamos a llegar a la meta este periodo?', 'Will we reach the goal this period?'),
    size: 'M',
    kind: 'read',
    source: GOAL_TARGETS,
    params: ['objectiveId', 'locale'],
    keywords: [...GOAL_WORDS, 'ritmo', 'pace', 'proyección', 'projection', 'cierre', 'llegamos'],
  },
  {
    type: 'goal-period-history',
    product: 'performance',
    archetype: 'table',
    title: t(
      'Meta por periodo: resultado contra la meta, cumplida o no',
      'Goal by period: result against target, hit or missed',
    ),
    question: t(
      '¿En qué periodos cumplimos la meta y en cuáles no?',
      'Which periods did we hit the goal in, and which did we miss?',
    ),
    size: 'L',
    kind: 'read',
    source: GOAL_TARGETS,
    params: ['objectiveId', 'locale'],
    keywords: [...GOAL_WORDS, 'historial', 'history', 'cumplimos', 'hit', 'miss'],
  },
  {
    type: 'goals-at-risk',
    product: 'performance',
    archetype: 'ranked_list',
    title: t(
      'Metas en riesgo: ritmo de cada meta contra lo esperado a hoy',
      'Goals at risk: each goal’s pace against what today expects',
    ),
    question: t('¿Qué metas van atrasadas?', 'Which goals are falling behind?'),
    size: 'M',
    kind: 'alert',
    source: GOAL_TARGETS,
    params: ['locale'],
    keywords: [...GOAL_WORDS, 'riesgo', 'risk', 'atrasadas', 'behind', 'ritmo', 'pace'],
  },
];

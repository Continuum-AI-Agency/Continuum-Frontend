// What the Overnight read (R2) adds to H07: every action with the outcome it really had, and the
// moves held back over the per-cycle cap. Nothing is inferred here: a row says what the read says,
// and a figure the ledger did not record stays out. Its words are in the brand's language.

import type {
  HomeBoardLanguage,
  HomeOvernightActor,
  HomeOvernightCapItem,
  HomeOvernightCounts,
  HomeOvernightEntry,
  HomeOvernightOutcome,
} from '@continuum/contracts';
import { formatCurrency } from '@/components/paid-media/optimizer/format';
import { minorToMajor } from '@/components/paid-media/optimizer/sections/actionRows';
import type { ActionOutcome, OvernightRow } from './overnightModel';

const OUTCOME_KINDS: Record<HomeOvernightOutcome, ActionOutcome['kind']> = {
  applied: 'applied',
  failed: 'failed',
  paused: 'recorded',
  created_paused: 'recorded',
  pending_approval: 'waiting',
  queued: 'waiting',
  undone: 'recorded',
  skipped: 'recorded',
};

const OUTCOME_LABELS: Record<HomeBoardLanguage, Record<HomeOvernightOutcome, string>> = {
  en: {
    applied: 'Applied',
    failed: 'Failed',
    paused: 'Paused',
    created_paused: 'Created paused',
    pending_approval: 'Waiting for approval',
    queued: 'Approved, waiting to write',
    undone: 'Undone',
    skipped: 'Skipped',
  },
  es: {
    applied: 'Aplicado',
    failed: 'Falló',
    paused: 'Pausado',
    created_paused: 'Creado en pausa',
    pending_approval: 'Esperando aprobación',
    queued: 'Aprobado, esperando para escribirse',
    undone: 'Deshecho',
    skipped: 'Omitido',
  },
};

const ACTORS: Record<HomeBoardLanguage, Record<HomeOvernightActor, string>> = {
  en: {
    autopilot: 'Autopilot',
    human: 'A person',
    optimizer: 'Optimizer proposal',
    bench: 'Live test',
  },
  es: {
    autopilot: 'Piloto automático',
    human: 'Una persona',
    optimizer: 'Propuesta del Optimizador',
    bench: 'Prueba en vivo',
  },
};

const NOT_RECORDED: Record<HomeBoardLanguage, string> = { en: 'Not recorded', es: 'Sin registro' };

function nameOf(entry: HomeOvernightEntry): string {
  return entry.entityName ?? entry.portfolioName ?? entry.title;
}

function changeLine(entry: HomeOvernightEntry): string {
  const name = nameOf(entry);
  const { change } = entry;
  if (!change) return name;
  if (change.fromStatus || change.toStatus) {
    return `${name}: ${change.fromStatus ?? '—'} → ${change.toStatus ?? '—'}`;
  }
  const { currency, fromMinor, toMinor } = change;
  if (!currency || fromMinor === null || toMinor === null) return name;
  const money = (minor: number) => formatCurrency(minorToMajor(minor, currency), currency);
  return `${name}: ${money(fromMinor)} → ${money(toMinor)}`;
}

export function overnightRowsOfRead(
  entries: readonly HomeOvernightEntry[],
  language: HomeBoardLanguage,
): OvernightRow[] {
  return entries.map((entry) => ({
    id: entry.id,
    ts: entry.at,
    portfolioName: entry.entityName ? entry.portfolioName : null,
    change: changeLine(entry),
    why: entry.outcomeReason ?? entry.justification,
    actor: entry.actor ? ACTORS[language][entry.actor] : NOT_RECORDED[language],
    outcome: { kind: OUTCOME_KINDS[entry.outcome], label: OUTCOME_LABELS[language][entry.outcome] },
  }));
}

const COUNT_KEYS: readonly (keyof HomeOvernightCounts)[] = [
  'applied',
  'paused',
  'createdPaused',
  'failed',
  'pendingApproval',
  'queued',
  'undone',
  'skipped',
  'skippedByCap',
];

// Spanish words agree with the count: «1 aplicado», «5 aplicados».
const COUNT_WORDS: Record<
  HomeBoardLanguage,
  Record<keyof HomeOvernightCounts, (count: number) => string>
> = {
  en: {
    applied: () => 'applied',
    paused: () => 'paused',
    createdPaused: () => 'created paused',
    failed: () => 'failed',
    pendingApproval: () => 'waiting for approval',
    queued: () => 'waiting to write',
    undone: () => 'undone',
    skipped: () => 'skipped',
    skippedByCap: () => 'skipped by cap',
  },
  es: {
    applied: (n) => (n === 1 ? 'aplicado' : 'aplicados'),
    paused: (n) => (n === 1 ? 'pausado' : 'pausados'),
    createdPaused: (n) => (n === 1 ? 'creado en pausa' : 'creados en pausa'),
    failed: (n) => (n === 1 ? 'falló' : 'fallaron'),
    pendingApproval: () => 'esperando aprobación',
    queued: () => 'esperando para escribirse',
    undone: (n) => (n === 1 ? 'deshecho' : 'deshechos'),
    skipped: (n) => (n === 1 ? 'omitido' : 'omitidos'),
    skippedByCap: (n) => (n === 1 ? 'omitido por el tope' : 'omitidos por el tope'),
  },
};

/** "5 applied · 1 failed · 3 skipped by cap": only what happened. */
export function overnightCountsLine(
  counts: HomeOvernightCounts,
  language: HomeBoardLanguage,
): string {
  const words = COUNT_WORDS[language];
  return COUNT_KEYS.filter((key) => counts[key] > 0)
    .map((key) => `${counts[key]} ${words[key](counts[key])}`)
    .join(' · ');
}

/** "Retargeting: +60%", or only the name when the cycle did not size the move. */
export function capItemLine(item: HomeOvernightCapItem): string {
  const name = item.entityName ?? item.entityId;
  if (item.changePct === null) return name;
  const pct = Math.round(item.changePct * 100);
  return `${name}: ${pct > 0 ? '+' : ''}${pct}%`;
}

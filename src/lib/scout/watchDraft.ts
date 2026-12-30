// The pure half of the watch editor (plan 079): a watch's schedule as people say it ("every
// weekday at 8 am") instead of cron, the draft a new watch starts from, what an ad hands the
// editor, and the largest thing a watch can do without another click. No React, no network.

import type {
  AutomationCheck,
  AutomationDecision,
  AutomationDraft,
  AutomationResult,
  AutomationWatch,
} from '@continuum/contracts/scout/agent';

export const WATCH_DAYS = ['everyday', 'weekdays', 'monday'] as const;
export type WatchDays = (typeof WATCH_DAYS)[number];
export type WatchCadence = { days: WatchDays; hour: number };

const CRON_DAYS: Record<WatchDays, string> = { everyday: '*', weekdays: '1-5', monday: '1' };
const CADENCE_CRON = /^0 (\d{1,2}) \* \* (\*|1-5|1)$/;

export function cadenceToCron({ days, hour }: WatchCadence): string {
  const safeHour = Math.min(23, Math.max(0, Math.trunc(hour)));
  return `0 ${safeHour} * * ${CRON_DAYS[days]}`;
}

/** The cadence a cron spells, or null for one the sentence cannot say (kept as is, read-only). */
export function cronToCadence(cron: string): WatchCadence | null {
  const match = CADENCE_CRON.exec(cron.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  if (hour > 23) return null;
  const days = (Object.keys(CRON_DAYS) as WatchDays[]).find((d) => CRON_DAYS[d] === match[2]);
  return days ? { days, hour } : null;
}

export const WATCH_DETECTORS = ['fatigue', 'cpl'] as const;
export type WatchDetector = (typeof WATCH_DETECTORS)[number];
export const WATCH_SCOPES = ['account', 'adset', 'ad'] as const;
export type WatchScope = (typeof WATCH_SCOPES)[number];

/** What an entry point (an ad's sheet, a Live metric, a link) hands the editor. */
export type WatchPrefill = {
  detector: WatchDetector;
  accountId: string;
  scope: WatchScope;
  entityId: string;
  name: string;
};

const member = <T extends string>(list: readonly T[], value: string | undefined): T | null =>
  value && (list as readonly string[]).includes(value) ? (value as T) : null;

/** Reads the /watches query an entry point built; null unless every part is present and known. */
export function readWatchPrefill(
  params: Record<string, string | string[] | undefined>,
): WatchPrefill | null {
  const one = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  };
  const detector = member(WATCH_DETECTORS, one('detector'));
  const scope = member(WATCH_SCOPES, one('scope'));
  const accountId = one('account');
  const entityId = one('entity');
  if (!detector || !scope || !accountId || !entityId) return null;
  if (scope === 'account' && entityId !== accountId) return null;
  return { detector, scope, accountId, entityId, name: (one('name') ?? entityId).slice(0, 200) };
}

/** The /watches link an entry point opens, so every start lands on the same editable summary. */
export function watchPrefillHref(prefill: WatchPrefill): string {
  const query = new URLSearchParams({
    detector: prefill.detector,
    account: prefill.accountId,
    scope: prefill.scope,
    entity: prefill.entityId,
    name: prefill.name,
  });
  return `/watches?${query.toString()}`;
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** A new watch is "Just alert me": no explanation, no generation, no spend, weekdays at 8. */
export function newWatchDraft(
  prefill: WatchPrefill,
  name: string,
  timezone: string,
): AutomationDraft {
  return {
    name: name.slice(0, 200),
    detector: prefill.detector,
    accountId: prefill.accountId,
    scope: prefill.scope,
    entityId: prefill.entityId,
    timezone,
    cron: cadenceToCron({ days: 'weekdays', hour: 8 }),
    explain: false,
    render: 'off',
    variations: 2,
    creditsPerCheck: 0,
    creditsPerMonth: 0,
  };
}

/** A switch to cost per lead drops what only fatigue may do; a switch back leaves it off. */
export function withDetector(draft: AutomationDraft, detector: WatchDetector): AutomationDraft {
  if (detector === 'fatigue') {
    const { threshold: _threshold, ...rest } = draft;
    return { ...rest, detector };
  }
  const { templateKey: _template, ...rest } = draft;
  return {
    ...rest,
    detector,
    render: 'off',
    creditsPerCheck: 0,
    creditsPerMonth: 0,
    threshold: draft.threshold ?? 1,
  };
}

/** Turning generation off clears its spend so a saved "never" can never carry a credit limit. */
export function withRender(draft: AutomationDraft, render: AutomationDraft['render']) {
  if (render !== 'off') return { ...draft, render };
  const { templateKey: _template, ...rest } = draft;
  return { ...rest, render, creditsPerCheck: 0, creditsPerMonth: 0 };
}

export type WatchReach = 'alert' | 'explain' | 'ask_generate' | 'auto_generate';

/** The largest change a watch can make without another click, said once on the turn-on step. */
export function watchReach(draft: AutomationDraft): WatchReach {
  if (draft.render === 'auto') return 'auto_generate';
  if (draft.render === 'approve') return 'ask_generate';
  return draft.explain ? 'explain' : 'alert';
}

/** activate answers a capability refusal with issues and no watch. */
export function isRefusal(result: AutomationResult): boolean {
  return !result.watches?.length && (result.issues?.length ?? 0) > 0;
}

/** Checks newest first, for one watch. */
export function checksFor(checks: readonly AutomationCheck[], watchId: string): AutomationCheck[] {
  return checks
    .filter((check) => check.watchId === watchId)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export type WatchHealth = {
  lastCheck: AutomationCheck | null;
  lastSuccess: AutomationCheck | null;
  /** The last check could not read; silence must not look like a quiet watch. */
  broken: boolean;
  checked: number;
  skipped: number;
  findings: number;
};

export function watchHealth(checks: readonly AutomationCheck[], watchId: string): WatchHealth {
  const mine = checksFor(checks, watchId);
  const lastCheck = mine[0] ?? null;
  const lastSuccess = mine.find((check) => check.error === null && check.scan !== null) ?? null;
  const scan = lastCheck?.scan ?? null;
  return {
    lastCheck,
    lastSuccess,
    broken: Boolean(lastCheck && (lastCheck.error !== null || lastCheck.scan === null)),
    checked: scan?.checked ?? 0,
    skipped: scan?.skipped ?? 0,
    findings: scan?.findings.length ?? 0,
  };
}

/** Waiting decisions, one per finding: the same ad and episode seen by several watches. */
export type DecisionGroup = { lead: AutomationDecision; also: AutomationDecision[] };

export function waitingDecisionGroups(decisions: readonly AutomationDecision[]): DecisionGroup[] {
  const groups = new Map<string, DecisionGroup>();
  const waiting = decisions
    .filter((decision) => decision.state === 'waiting')
    .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  for (const decision of waiting) {
    const key = `${decision.finding.entityId}\u0000${decision.finding.episode}`;
    const group = groups.get(key);
    if (group) group.also.push(decision);
    else groups.set(key, { lead: decision, also: [] });
  }
  return [...groups.values()];
}

/** The most credits one approval can spend: the watch's ceiling per check. */
export function decisionCeiling(watch: AutomationWatch | undefined): number {
  return watch && watch.draft.render !== 'off' ? watch.draft.creditsPerCheck : 0;
}

/** Watches in the order the home view shows them: active, then paused, then drafts. */
export function orderedWatches(watches: readonly AutomationWatch[]): AutomationWatch[] {
  const rank: Record<AutomationWatch['state'], number> = {
    active: 0,
    paused: 1,
    draft: 2,
    revoked: 3,
  };
  return watches
    .filter((watch) => watch.state !== 'revoked')
    .sort((a, b) => rank[a.state] - rank[b.state] || a.draft.name.localeCompare(b.draft.name));
}

'use client';

// Every word a watch's machine values turn into on screen, in one place, so a state, a finding
// kind or a receipt status reads the same on the home view, in a decision and in history.

import type {
  AutomationDecision,
  AutomationFinding,
  AutomationReceipt,
  AutomationWatch,
} from '@continuum/contracts/watchman';
import { useLocale, useTranslations } from 'next-intl';
import type { WatchDays, WatchDetector, WatchReach, WatchScope } from '@/lib/watchman/watchDraft';

export type WatchText = ReturnType<typeof useTranslations<'automations'>>;

export function useWatchLabels() {
  const uiText = useTranslations('automations');
  const locale = useLocale();
  const state: Record<AutomationWatch['state'], string> = {
    draft: uiText('watch_state_draft'),
    active: uiText('watch_state_active'),
    paused: uiText('watch_state_paused'),
    revoked: uiText('watch_state_revoked'),
  };
  const decision: Record<AutomationDecision['state'], string> = {
    waiting: uiText('watch_decision_waiting'),
    approved: uiText('watch_decision_approved'),
    rejected: uiText('watch_decision_rejected'),
    expired: uiText('watch_decision_expired'),
    running: uiText('watch_decision_running'),
    settled: uiText('watch_decision_settled'),
  };
  const receipt: Record<AutomationReceipt['status'], string> = {
    completed: uiText('watch_receipt_completed'),
    pending: uiText('watch_receipt_pending'),
    failed: uiText('watch_receipt_failed'),
    uncertain: uiText('watch_receipt_uncertain'),
    blocked: uiText('watch_receipt_blocked'),
  };
  const kind: Record<AutomationFinding['kind'], string> = {
    early: uiText('watch_kind_early'),
    creative: uiText('watch_kind_creative'),
    audience: uiText('watch_kind_audience'),
    uncertain: uiText('watch_kind_uncertain'),
    cpl: uiText('watch_kind_cpl'),
  };
  const detector: Record<WatchDetector, string> = {
    fatigue: uiText('watch_detector_fatigue'),
    cpl: uiText('watch_detector_cpl'),
  };
  const scope: Record<WatchScope, string> = {
    account: uiText('watch_scope_account'),
    adset: uiText('watch_scope_adset'),
    ad: uiText('watch_scope_ad'),
  };
  const days: Record<WatchDays, string> = {
    everyday: uiText('watch_days_everyday'),
    weekdays: uiText('watch_days_weekdays'),
    monday: uiText('watch_days_monday'),
  };
  const reach: Record<WatchReach, string> = {
    alert: uiText('watch_reach_alert'),
    explain: uiText('watch_reach_explain'),
    ask_generate: uiText('watch_reach_ask_generate'),
    auto_generate: uiText('watch_reach_auto_generate'),
  };
  const render: Record<AutomationWatch['draft']['render'], string> = {
    off: uiText('watch_render_off'),
    approve: uiText('watch_render_approve'),
    auto: uiText('watch_render_auto'),
  };
  const when = (iso: string | null | undefined) =>
    iso
      ? new Date(iso).toLocaleString(locale, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      : uiText('watch_never');
  const hour = (value: number) =>
    new Date(Date.UTC(2026, 0, 1, value)).toLocaleTimeString(locale, {
      hour: 'numeric',
      timeZone: 'UTC',
    });
  return {
    uiText,
    locale,
    state,
    decision,
    receipt,
    kind,
    detector,
    scope,
    days,
    reach,
    render,
    when,
    hour,
  };
}

export type WatchLabels = ReturnType<typeof useWatchLabels>;

/** The contract's field names, as the field a person fixes. */
export function fieldIssue(labels: WatchLabels, field: string): string {
  const { uiText } = labels;
  switch (field) {
    case 'name':
      return uiText('watch_issue_name');
    case 'entityId':
    case 'accountId':
    case 'scope':
      return uiText('watch_issue_scope');
    case 'threshold':
      return uiText('watch_issue_threshold');
    case 'render':
    case 'templateKey':
    case 'creditsPerCheck':
    case 'creditsPerMonth':
      return uiText('watch_issue_render');
    case 'timezone':
      return uiText('watch_issue_timezone');
    case 'cron':
      return uiText('watch_issue_schedule');
    default:
      return uiText('watch_issue_other');
  }
}

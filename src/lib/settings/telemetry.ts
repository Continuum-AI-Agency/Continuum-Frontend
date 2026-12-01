// Settings changes in PostHog: one `settings_changed` event per successful write, naming the
// change, the Settings section it came from, the person and the brand. Without it the only
// record of what people change here is each row's last `updated_at`. posthog-js loads lazily
// (instrumentation-client), so it is imported on demand; before it initialises, an event is
// dropped, not queued.

type EventProps = Record<string, string | number | boolean | null | undefined>;

export type SettingsChange =
  | 'brand_identity_saved'
  | 'brand_deleted'
  | 'invite_sent'
  | 'invite_resent'
  | 'invite_revoked'
  | 'member_role_changed'
  | 'member_removed'
  | 'pulse_changed'
  | 'project_saved'
  | 'document_uploaded'
  | 'skill_saved'
  | 'skill_archived'
  | 'prompt_saved'
  | 'prompt_archived'
  | 'integration_assigned'
  | 'ad_naming_saved'
  | 'auto_refill_changed'
  | 'notification_preference_changed'
  | 'profile_saved';

let actor: { userId: string | null; brandId: string | null } = { userId: null, brandId: null };

/** Set by the Settings shell, so every change names who made it and for which brand. */
export function setSettingsTelemetryActor(next: typeof actor): void {
  actor = next;
}

export function trackSettingsChange(change: SettingsChange, props?: EventProps): void {
  if (typeof window === 'undefined') return;
  const section = new URLSearchParams(window.location.search).get('section') ?? 'general';
  void import('posthog-js')
    .then(({ default: posthog }) =>
      posthog.capture('settings_changed', {
        change,
        section,
        user_id: actor.userId,
        brand_id: actor.brandId,
        ...props,
      }),
    )
    .catch((error: unknown) => console.warn('[settings-telemetry] capture failed', change, error));
}

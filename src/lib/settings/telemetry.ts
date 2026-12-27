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
  | 'design_system_changed'
  | 'brand_md_saved'
  | 'brand_book_deepened'
  | 'guideline_regenerated'
  | 'skill_saved'
  | 'skill_archived'
  | 'prompt_saved'
  | 'prompt_archived'
  | 'integration_assigned'
  | 'connection_shared'
  | 'connection_unshared'
  | 'connection_started'
  | 'connection_completed'
  | 'active_brand_switched'
  | 'ad_naming_saved'
  | 'auto_refill_changed'
  | 'slack_changed'
  | 'chat_route_changed'
  | 'mcp_connection_revoked'
  | 'optimizer_notifications_changed'
  | 'signed_out_everywhere'
  | 'plan_changed'
  | 'notification_preference_changed'
  | 'profile_saved'
  | 'interface_language_changed';

const SETTINGS_PATH = /\/settings(?:\/([^/]+))?/;

let actor: { userId: string | null; brandId: string | null } = { userId: null, brandId: null };

/** Set by the Settings shell, so every change names who made it and for which brand. */
export function setSettingsTelemetryActor(next: typeof actor): void {
  actor = next;
}

export function trackSettingsChange(change: SettingsChange, props?: EventProps): void {
  capture('settings_changed', { change, ...props });
}

/** Which sections people open, so cold paths can be ranked by visits as well as changes. */
export function trackSettingsSectionViewed(section: string): void {
  capture('settings_section_viewed', { section });
}

function capture(event: string, props?: EventProps): void {
  if (typeof window === 'undefined') return;
  // A shared control (grant, revoke, connect) also runs outside Settings: name its page then.
  const { pathname } = window.location;
  const inSettings = SETTINGS_PATH.exec(pathname);
  const section = inSettings ? (inSettings[1] ?? 'general') : pathname;
  void import('posthog-js')
    .then(({ default: posthog }) =>
      posthog.capture(event, {
        section,
        user_id: actor.userId,
        brand_id: actor.brandId,
        ...props,
      }),
    )
    .catch((error: unknown) => console.warn('[settings-telemetry] capture failed', event, error));
}
// The Organic studio's chat events in PostHog, fired from the browser. A studio turn goes straight
// to Jaina (`POST /api/jaina/chat/stream`) and the Backend has no PostHog client, so the event the
// old Next proxy (`/api/organic/agent/chat`) sent server-side is sent here, with the same name and
// properties, so the funnel reads the same across the switch. posthog-js loads on demand, as in
// `lib/billing/telemetry`; before PostHog has initialised, an event is dropped, not queued.

export const ORGANIC_CHAT_MESSAGE_SENT = 'organic_agent_chat_message_sent';

/** One turn sent from the studio's chat (a question, an approval or a plan verdict). */
export function trackOrganicChatMessageSent(turn: { brandId: string; sessionId: string }): void {
  if (typeof window === 'undefined') return;
  const props = { brand_id: turn.brandId, session_id: turn.sessionId };
  void import('posthog-js')
    .then(({ default: posthog }) => posthog.capture(ORGANIC_CHAT_MESSAGE_SENT, props))
    .catch((error: unknown) =>
      console.warn('[organic-telemetry] capture failed', ORGANIC_CHAT_MESSAGE_SENT, error),
    );
}

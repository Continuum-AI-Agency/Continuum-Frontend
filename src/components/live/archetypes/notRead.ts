// Whether a module's read did not land, and how it gets back (owner 2026-12-29: no old figure,
// ever; a broken connection shows no figures and asks to reconnect). Pure: the body (states.tsx)
// and the header's «No se pudo leer» pill (LiveModuleFrame) read the same verdict.
//
//   reconnect  the connection broke (a login expired or a permission was lost): the envelope's fix
//              names the platform to connect again (contracts callReconnectOf, the calls' rule), or
//              is a bare «Reconectar» / a fix whose words after it are not a platform's name
//              ("Reconnect the ad platform"): then the platform is null and the button says
//              «Volver a conectar» alone.
//   failed     the read failed (the Backend already asked once more): read it again.
//   null       an honest absence (never connected, no data, not live yet): no red box.

import { callReconnectOf, type LiveEnvelope, type LiveReasonCode } from '@continuum/contracts';

export type NotRead =
  | { kind: 'reconnect'; platform: string | null; href: string }
  | { kind: 'failed' };

const RECONNECT_WORDS = /^(volver a conectar|reconectar|reconecta|reconnect)\b\s*/i;
/** A platform's name starts with a capital (Meta, Google Ads, TikTok); "the ad platform" does not. */
const PLATFORM_NAME = /^\p{Lu}/u;

/** The reconnect a fix asks for, with its platform when the fix names one. */
function reconnectOf(envelope: LiveEnvelope): { platform: string | null; href: string } | null {
  const named = callReconnectOf(envelope);
  if (named && PLATFORM_NAME.test(named.platform)) return named;
  const fix = envelope.fix;
  if (!fix || !RECONNECT_WORDS.test(fix.label.trim())) return null;
  return {
    platform: null,
    href: fix.action.startsWith('/') ? fix.action.slice(0, 300) : '/settings/integrations',
  };
}

/** Codes of a read that ran and did not answer (the platform, the read, or this person's access). */
const FAILED: ReadonlySet<LiveReasonCode> = new Set([
  'read_failed',
  'platform_error',
  'permission_denied',
]);

/** Codes of a connection to fix: with a reconnect fix they are a broken connection. */
const CONNECTION: ReadonlySet<LiveReasonCode> = new Set(['needs_integration', 'permission_denied']);

export function notReadOf(envelope: LiveEnvelope): NotRead | null {
  if (envelope.status !== 'missing' && envelope.status !== 'unavailable') return null;
  const code = envelope.reasonCode;
  const reconnect = reconnectOf(envelope);
  if (reconnect && (envelope.status === 'unavailable' || (code && CONNECTION.has(code))))
    return { kind: 'reconnect', ...reconnect };
  if (envelope.status === 'unavailable' && (!code || FAILED.has(code))) return { kind: 'failed' };
  if (envelope.status === 'missing' && code && FAILED.has(code)) return { kind: 'failed' };
  return null;
}

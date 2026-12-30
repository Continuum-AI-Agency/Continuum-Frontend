// The Backend's sentences for the planner failure shots, in both languages, as it stores them on a
// failed row (`content_json.publishFailure`). The planner harness (o1-o6, p2b) and the planner-in-
// Live harness (l1) read the same rows, so the planner card and Live's row say the same words.
import type { PublishFailureNotice } from '@continuum/contracts';

export type Lang = 'es' | 'en';

export const REASONS: Record<string, Record<Lang, string>> = {
  linkedin: {
    es: 'Reconecta LinkedIn: la conexión venció o LinkedIn la rechazó, así que esto no se publicó. Hazlo en Configuración → Integraciones y vuelve a programar la publicación.',
    en: 'Reconnect LinkedIn: the connection expired or LinkedIn refused it, so this did not post. Do it in Settings → Integrations and schedule the post again.',
  },
  meta: {
    es: 'Esta cuenta de Instagram no puede publicar: conéctala con Facebook (Configuración → Integraciones, botón de Facebook) y permite publicar.',
    en: 'This Instagram account cannot post: connect it with Facebook (Settings → Integrations, Facebook button) and allow posting.',
  },
  account: {
    es: 'Elige a qué cuenta de Facebook va esta publicación, o conecta una en Configuración → Integraciones.',
    en: 'Choose which Facebook account this post goes to, or connect one in Settings → Integrations.',
  },
  rate: {
    es: 'TikTok limita cuántas publicaciones hace una cuenta desde apps en 24 horas, y esta llegó al límite: vuelve a programarla para mañana.',
    en: 'TikTok limits how many posts an account makes from apps in 24 hours, and this one hit the limit: schedule it again for tomorrow.',
  },
  repeated: {
    es: 'Este video ya salió en esta cuenta de TikTok, y TikTok castiga los videos repetidos: elige otro video.',
    en: 'This video already went out on this TikTok account, and TikTok penalises repeated videos: choose another video.',
  },
  unconfirmed: {
    es: 'No sabemos si Facebook publicó esto: falló sin confirmarlo. Revisa la cuenta antes de volver a publicarlo.',
    en: 'We do not know if Facebook published this: it failed without confirming. Check the account before publishing it again.',
  },
};

export function notice(
  lang: Lang,
  kind: PublishFailureNotice['kind'],
  action: PublishFailureNotice['action'],
  platform: PublishFailureNotice['platform'],
  reason: string,
): PublishFailureNotice {
  return { kind, action, platform, locale: lang, reason: REASONS[reason]?.[lang] ?? reason };
}

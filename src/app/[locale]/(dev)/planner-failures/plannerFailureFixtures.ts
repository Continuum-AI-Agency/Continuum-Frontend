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
  // o7: the reasons the publish worker names since it retries only what a platform calls temporary
  // and checks each file against the platform's limits before sending it.
  unexplained: {
    es: 'TikTok rechazó esta publicación sin decir por qué (código 40002), así que no salió. Vuelve a programarla; si vuelve a pasar, contacta a soporte.',
    en: 'TikTok refused this post without saying why (code 40002), so it did not go out. Schedule it again; if it happens again, contact support.',
  },
  temporary: {
    es: 'Instagram tuvo una falla temporal y no publicó esto: lo intentamos 5 veces en 30 minutos. No se publicó nada; vuelve a programarla.',
    en: 'Instagram had a temporary failure and did not post this: we tried 5 times over 30 minutes. Nothing was posted; schedule it again.',
  },
  photoTooHeavy: {
    es: 'Facebook acepta fotos de hasta 4 MB y esta pesa 6.2 MB, así que no se envió. Exporta una versión más liviana (JPG) y vuelve a programarla.',
    en: 'Facebook takes photos up to 4 MB and this one is 6.2 MB, so it was not sent. Export a lighter version (JPG) and schedule it again.',
  },
  reelTooLong: {
    es: 'Facebook acepta Reels de 3 a 90 segundos y este video dura 2 min 5 s, así que no se envió. Recórtalo o cambia el archivo y vuelve a programarla.',
    en: 'Facebook takes Reels from 3 to 90 seconds and this video runs 2 min 5 s, so it was not sent. Trim it or change the file and schedule it again.',
  },
  stillProcessing: {
    es: 'Instagram no terminó de procesar este video a tiempo, aunque lo intentamos 5 veces. Expórtalo en MP4 (H.264) a 1080p y 30 cuadros por segundo, y vuelve a programarla.',
    en: 'Instagram did not finish processing this video in time, though we tried 5 times. Export it as MP4 (H.264) at 1080p and 30 frames per second, and schedule it again.',
  },
  frameRate: {
    es: 'TikTok acepta videos de 23 a 60 cuadros por segundo y este tiene 15, así que no se envió. Expórtalo a 30 cuadros por segundo y vuelve a programarla.',
    en: 'TikTok takes videos at 23 to 60 frames per second and this one has 15, so it was not sent. Export it at 30 frames per second and schedule it again.',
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

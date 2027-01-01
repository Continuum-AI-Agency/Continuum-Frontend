// The level an entity is at (a row's or an alert's «Meta · anuncio»), said in the page's language.
// Live sends the level as a key ('ad', 'adset', 'campaign', …). A key with no word here is left
// out, never printed raw: an internal key is not a word a person reads (QA 2026-12-31).

export type LevelLocale = 'es' | 'en' | 'pt';

type Words = Record<LevelLocale, string>;

const AD_SET: Words = { es: 'conjunto', en: 'ad set', pt: 'conjunto' };
const AD_GROUP: Words = { es: 'grupo de anuncios', en: 'ad group', pt: 'grupo de anúncios' };
const AUDIENCE: Words = { es: 'audiencia', en: 'audience', pt: 'público' };

const LEVEL_WORDS: Record<string, Words> = {
  ad: { es: 'anuncio', en: 'ad', pt: 'anúncio' },
  adset: AD_SET,
  ad_set: AD_SET,
  adgroup: AD_GROUP,
  ad_group: AD_GROUP,
  campaign: { es: 'campaña', en: 'campaign', pt: 'campanha' },
  account: { es: 'cuenta', en: 'account', pt: 'conta' },
  portfolio: { es: 'portafolio', en: 'portfolio', pt: 'portfólio' },
  post: { es: 'publicación', en: 'post', pt: 'publicação' },
  creative: { es: 'creativo', en: 'creative', pt: 'criativo' },
  competitor: { es: 'competidor', en: 'competitor', pt: 'concorrente' },
  audience: AUDIENCE,
  saved_audience: AUDIENCE,
  keyword: { es: 'palabra clave', en: 'keyword', pt: 'palavra-chave' },
  draft: { es: 'borrador', en: 'draft', pt: 'rascunho' },
  call: { es: 'llamada', en: 'call', pt: 'chamada' },
  task: { es: 'tarea', en: 'task', pt: 'tarefa' },
};

export function levelLocaleOf(locale: string | null | undefined): LevelLocale {
  const tag = locale?.toLowerCase() ?? '';
  if (tag.startsWith('es')) return 'es';
  if (tag.startsWith('pt')) return 'pt';
  return 'en';
}

export function entityLevelWord(level: string, locale: LevelLocale): string | null {
  return LEVEL_WORDS[level.toLowerCase()]?.[locale] ?? null;
}

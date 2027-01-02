export const uiLocales = ['en', 'pt-BR', 'es'] as const;
export type UiLocale = (typeof uiLocales)[number];
export const defaultLocale: UiLocale = 'en';
export const localeCookieName = 'NEXT_LOCALE';
/** Live's own language cookie from before one source (2027-01-01): the proxy folds it in and clears it. */
export const liveLocaleCookieName = 'LIVE_LOCALE';

export function isUiLocale(value: unknown): value is UiLocale {
  return (uiLocales as readonly unknown[]).includes(value);
}

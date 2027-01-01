import type { useTranslations } from 'next-intl';

const keys = {
  'Connected, but no Google Ads accounts were found.': 'm_5ee3c9a5d8',
  'Connected, but no YouTube channel is owned by this Google account. If your channel is a Brand Account, reconnect and pick it at the Google account chooser.':
    'm_8640a406f4',
  "Connected, but we could not load your YouTube channels. We'll retry on the next sync.":
    'm_42db83697a',
  'Connected, but without permission to send conversions. Reconnect Google and keep the “customer data in Google Ads” box ticked.':
    'googleConversionsCallbackNote',
  "Connected, but some Meta accounts may be missing. We'll keep trying to load them.":
    'm_efee455b09',
  'Connected, but this connection cannot publish. To publish, reconnect with Facebook, choose the Page linked to your Instagram business account, and keep every permission switched on.':
    'm_c10696156e',
  "Connected, but this LinkedIn profile isn't a Super admin or Content admin of any Company Page. Ask a Page Super admin to give it one of those roles, then reconnect.":
    'm_feb81fbe07',
  "Connected, but this LinkedIn profile's role on the Page can't post. Ask a Page Super admin to make it a Super admin or Content admin, then reconnect.":
    'm_a395a2eae4',
  'Integration connected.': 'm_2a491fc94f',
  'You cancelled the connection.': 'm_ef41547622',
  'This app is not approved for the permissions it asked for. Contact support.': 'm_099de33d79',
  'The provider did not return an authorization code.': 'm_955fd90b07',
  'Connection failed.': 'm_4b8425c313',
  'Something went wrong on our side while saving the connection. Try again, and contact support if it keeps failing.':
    'm_c6de98480a',
  'This connection attempt expired or was already used. Start the connection again.':
    'm_87852e2983',
  "We couldn't confirm which Continuum account is connecting. Sign in again, then reconnect.":
    'm_605d85d3bd',
  'The platform did not respond. Try again in a few minutes.': 'm_59028c51a7',
} as const;
/** Input is built-in callback guidance selected from stable provider codes. */
export function integrationCallbackCopy(
  source: string,
  t: ReturnType<typeof useTranslations<'settings'>>,
  values?: { v0: string },
): string {
  if (values) return t('m_d67e5e118f', values);
  return Object.hasOwn(keys, source) ? t(keys[source as keyof typeof keys]) : t('m_4b8425c313');
}

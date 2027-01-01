import { z } from 'zod';

/**
 * Google Ads offline conversions through the Data Manager API: the OAuth scope, and what the brand's
 * Google connection can do with it. Self-contained (zod only) so the Frontend vendors it byte for
 * byte.
 *
 * The scope is sensitive: a Google Cloud app that asks external users for it needs Google's OAuth
 * verification (developers.google.com/data-manager/api/devguides/concepts/oauth-verification).
 * Until that passes, the Backend does not ask for it (`requested: false`), so nobody is told to
 * reconnect for access the connect would not request.
 */
export const GOOGLE_DATA_MANAGER_SCOPE = 'https://www.googleapis.com/auth/datamanager';

/** `GET ?brandId=` — the brand's Google conversions access, for the reconnect notices. */
export const GOOGLE_CONVERSIONS_ACCESS_ROUTE = '/api/paid/conversion-stages/google-access';

/**
 * - `off`: the brand sends nothing to Google (no account chosen, no stage routed there).
 * - `not_requested`: the connect does not ask Google for Data Manager yet (verification pending).
 * - `no_connection`: an account is chosen, but none of the brand's Google connections reaches it.
 * - `reconnect`: the connection that would send lacks the scope, or Google stopped accepting it.
 * - `ready`: it holds the scope.
 * - `unknown`: Google never said which scopes it granted; the first send finds out.
 */
export const googleConversionsAccessStateSchema = z.enum([
  'off',
  'not_requested',
  'no_connection',
  'reconnect',
  'ready',
  'unknown',
]);
export type GoogleConversionsAccessState = z.infer<typeof googleConversionsAccessStateSchema>;

export const googleConversionsReconnectReasonSchema = z.enum(['scope_missing', 'login_expired']);
export type GoogleConversionsReconnectReason = z.infer<
  typeof googleConversionsReconnectReasonSchema
>;

export const googleConversionsAccessSchema = z.object({
  state: googleConversionsAccessStateSchema,
  /** The Backend asks Google for Data Manager access when someone connects Google Ads. */
  requested: z.boolean(),
  /** The Google Ads account conversions go to, when the brand chose one. */
  customerId: z.string().nullable(),
  /** Set only when `state` is `reconnect`. */
  reason: googleConversionsReconnectReasonSchema.nullable(),
  /** The Google login that sends for this brand (the most recently shared one reaching the account). */
  connection: z
    .object({
      integrationId: z.string(),
      /** The Google account's email, so the person reconnects with the same one. */
      email: z.string().nullable(),
      /** The viewer's own login: their reconnect repairs it. */
      ownedByViewer: z.boolean(),
    })
    .nullable(),
  /** Google conversions the ledger held back for the missing scope in the last 30 days. */
  heldBack: z.number().int().nonnegative(),
});
export type GoogleConversionsAccess = z.infer<typeof googleConversionsAccessSchema>;

/** The words every surface uses (Live, Settings, the bell and the email). Spanish with «tú». */
export const GOOGLE_CONVERSIONS_RECONNECT_COPY = {
  es: {
    title: 'Reconecta Google para enviar conversiones',
    body: 'Para que Google Ads aprenda qué clics terminan en cita o venta, tu conexión de Google necesita un permiso nuevo para enviar conversiones. Reconecta Google y deja marcada la casilla «datos de clientes en Google Ads».',
    cta: 'Reconectar Google',
  },
  en: {
    title: 'Reconnect Google to send conversions',
    body: 'So Google Ads can learn which clicks turn into a booking or a sale, your Google connection needs one new permission to send conversions. Reconnect Google and keep the “customer data in Google Ads” box ticked.',
    cta: 'Reconnect Google',
  },
} as const;

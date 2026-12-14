// Server-only: billing_private holds the billing ledger's internals (Stripe events, credit grants
// and spends). No browser code may see its shape, so it is not part of the root entry.
export type { Database as BillingPrivateDatabase } from './billing-private.database.types';

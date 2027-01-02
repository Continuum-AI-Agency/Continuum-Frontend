// The Marca Uno "Altas" dashboard is a client module. Which brands offer it lives in the shared
// contracts (`CLIENT_CRM_BRAND_IDS`): Marca Uno 2026, which stores the dataset, and Marcauno
// (AgenciaDemo agency), the brand the team works in; both read the one dataset. The Performance+ shell asks
// `isClientCrmBrand` before it offers the tab. Brand access itself is enforced server-side: a user
// only ever sees brands they belong to, and the module's routes refuse anyone without access to
// the brand they name.

export { isClientCrmBrand } from '@/lib/api/clientCrm.contracts';

/** Mexico City is where every Marca Uno date is cut (docs/02). */
export const CLIENT_CRM_TIME_ZONE = 'America/Mexico_City';

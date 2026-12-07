// The words the network panel says on its own, in the two languages Live ships in. Figures, the
// reading, the refusal reasons and the agency-only notice arrive from the Backend in the reader's
// language; nothing here carries a number of anyone's.

import type {
  LiveNetworkMetric,
  LiveNetworkPosition,
  LiveNetworkWindow,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type NetworkLocale = 'es' | 'en';

export function networkLocaleOf(locale: string | null | undefined): NetworkLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useNetworkLocale(): NetworkLocale {
  return networkLocaleOf(useLocale());
}

export type NetworkCopy = {
  title: string;
  description: string;
  agencyOnly: string;
  industry: string;
  industryPlaceholder: string;
  industryNone: string;
  country: string;
  countryUnknown: string;
  countryFromTimezone: string;
  window: Record<LiveNetworkWindow, string>;
  windowLabel: string;
  metric: Record<LiveNetworkMetric, string>;
  own: string;
  ownNone: string;
  band: string;
  median: string;
  group: (bucket: string) => string;
  position: Record<LiveNetworkPosition, string>;
  refused: string;
  loading: string;
  failed: string;
  retry: string;
  notEnabled: string;
  agencyOnlyRefused: string;
  saving: string;
  saveFailed: string;
  notDeployed: string;
};

const ES: NetworkCopy = {
  title: 'Benchmarks de la red',
  description:
    'Tu cifra frente a otras cuentas de tu rubro y país, en forma anónima: la mitad central (p25–p75), solo si hay al menos 5 cuentas.',
  agencyOnly: 'Solo agencia',
  industry: 'Rubro',
  industryPlaceholder: 'Elige el rubro',
  industryNone: 'Sin rubro (fuera de la red)',
  country: 'País',
  countryUnknown: 'Sin país',
  countryFromTimezone: 'por zona horaria',
  window: { d7: '7 días', d14: '14 días' },
  windowLabel: 'Ventana',
  metric: { cpa: 'Costo por resultado', ctr: 'CTR', cpm: 'CPM' },
  own: 'Tu cifra',
  ownNone: 'Sin cifra propia',
  band: 'Mitad central',
  median: 'Mediana',
  group: (bucket) => `${bucket} cuentas`,
  position: { below: 'Por debajo', within: 'Dentro', above: 'Por encima' },
  refused: 'Sin banda',
  loading: 'Leyendo la red…',
  failed: 'No pudimos leer la red.',
  retry: 'Reintentar',
  notEnabled: 'Live no está activo para esta marca.',
  agencyOnlyRefused: 'Los benchmarks de la red son solo para operadores y administradores.',
  saving: 'Guardando…',
  saveFailed: 'No pudimos guardar el rubro.',
  notDeployed: 'Los rubros de la red todavía no están activados.',
};

const EN: NetworkCopy = {
  title: 'Network benchmarks',
  description:
    'Your figure against other accounts in your industry and country, anonymously: the middle half (p25–p75), only when at least 5 accounts have it.',
  agencyOnly: 'Agency only',
  industry: 'Industry',
  industryPlaceholder: 'Pick the industry',
  industryNone: 'No industry (out of the network)',
  country: 'Country',
  countryUnknown: 'No country',
  countryFromTimezone: 'from the timezone',
  window: { d7: '7 days', d14: '14 days' },
  windowLabel: 'Window',
  metric: { cpa: 'Cost per result', ctr: 'CTR', cpm: 'CPM' },
  own: 'Your figure',
  ownNone: 'No figure of your own',
  band: 'Middle half',
  median: 'Median',
  group: (bucket) => `${bucket} accounts`,
  position: { below: 'Below', within: 'Inside', above: 'Above' },
  refused: 'No band',
  loading: 'Reading the network…',
  failed: 'We could not read the network.',
  retry: 'Retry',
  notEnabled: 'Live is not on for this brand.',
  agencyOnlyRefused: 'Network benchmarks are for operators and admins only.',
  saving: 'Saving…',
  saveFailed: 'We could not save the industry.',
  notDeployed: 'Network industries are not switched on yet.',
};

export const networkCopy: Record<NetworkLocale, NetworkCopy> = { es: ES, en: EN };

export function useNetworkCopy(): NetworkCopy {
  return networkCopy[useNetworkLocale()];
}

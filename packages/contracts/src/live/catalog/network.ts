// Continuum Live V3 — lane network (F42 Benchmarks de la red): its module catalog entries.
// Mapper: Continuum-Backend/App/live/network/mapper.ts.
//
// One entry: the band of the brand's rubro and country behind one of its own paid figures (cost
// per result, CTR or CPM; `metric` param, default cost per result), drawn as a gauge. It is a
// `context` entry on purpose: it is not a read of the brand's own account but what the agency knows
// about the market around it, and liveIsClientSafe keeps every context entry out of the client
// view, client snapshots, the presentation and the pulse, whatever the module's visibility says.
// A call's question never places it either (calls/session.ts answers only with `read` entries),
// so it cannot appear on a screen shared with the client.
//
// WITHHELD from LIVE_CATALOG (V3 privacy audit): a placed module's envelope is saved in
// public.live_modules, which every brand member reads and receives live, viewers included. Until
// legal signs off and those reads are filtered by role, the band shows only in the agency sheet's
// Network tab (GET /api/live/network/benchmarks, gated, no-store). Registering it is the diff
// network-catalog-registry.integrated.diff; live:v3:network:bench proves the client-view drop with it
// applied in memory.

import type { LiveCatalogEntry, LiveLocalized } from '../catalog';
import { LIVE_NETWORK_BENCHMARK_TYPE, LIVE_NETWORK_HTTP_PATHS } from '../network';

const t = (es: string, en: string): LiveLocalized => ({ es, en });

export const LIVE_NETWORK_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: LIVE_NETWORK_BENCHMARK_TYPE,
    product: 'performance',
    archetype: 'gauge',
    title: t('Benchmark de la red', 'Network benchmark'),
    question: t(
      '¿Cómo está mi costo por resultado, CTR o CPM frente a otras cuentas de mi rubro y país?',
      'How does my cost per result, CTR or CPM compare with other accounts in my industry and country?',
    ),
    size: 'M',
    kind: 'context',
    source: { surface: 'http', endpoint: LIVE_NETWORK_HTTP_PATHS.benchmarks },
    params: ['metric', 'platform', 'window'],
  },
];

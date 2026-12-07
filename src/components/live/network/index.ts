// Continuum Live V3 — lane network (F42 Benchmarks de la red): the agency-only panel that shows the
// brand's own paid figures with the p25–p75 band of its rubro and country behind them. The module
// itself (`network-benchmark`) draws with the shared gauge renderer.
export { networkApi, networkQueryKeys, useNetworkBenchmarks, useSetNetworkIndustry } from './api';
export { networkCopy, useNetworkCopy } from './copy';
export { BandBar, NetworkBenchmarks, type NetworkBenchmarksProps } from './NetworkBenchmarks';

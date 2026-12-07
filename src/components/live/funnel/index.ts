// Continuum Live V2 — lane X: the funnel to the sale (F37). <FunnelSalesOffer> goes under the body of
// a `funnel-to-sale` module (integrator's LiveModuleFrame diff); <OfflineSalesUpload> is the CSV
// standard, usable anywhere (the knowledge map's sales channels, the inbox).
export { offlineSalesApi, useUploadOfflineSales } from './api';
export { funnelCopy, funnelLocaleOf, useFunnelCopy } from './copy';
export { FunnelSalesOffer, FunnelToSale, salesMissing } from './FunnelToSale';
export { OfflineSalesUpload } from './OfflineSalesUpload';

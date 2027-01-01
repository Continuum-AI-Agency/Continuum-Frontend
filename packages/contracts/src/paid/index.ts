// The account_overview envelope both paid-media-metrics producers (Meta, Google) answer.
export * from './account-overview';
export * from './adNaming';
export * from './audience-groups';
// Meta Conversions API — raw conversion events, webhook sources and their field maps, delivery log.
export * from './conversions-api';
// Google Ads API v25 wire shapes: the pinned version and the GoogleAdsFailure decoder.
export * from './google-ads';
// Google Ads offline conversions through the Data Manager API: its OAuth scope, and the brand's
// access state the reconnect notices read.
export * from './google-data-manager';
// Google Ads change history (change_event) as the edge's change_history scope returns it.
export * from './google-change-history';
// The Optimizer's Google tab: the google-ads scopes the browser reads, and the G07/G11 constants.
export * from './google-tab';
export * from './hierarchy';
export * from './insight-model';
export * from './jaina-export';
export * from './kpi';
export * from './live-creative-audience';
// The Meta ad-set targeting spec as the Graph API shapes it (flexible_spec, Advantage+ flag)
// and the one-line audience summary a card reads off it.
export * from './meta-targeting';
export * from './multi-account';
// OpenAI Ads (ChatGPT Ads) — Advertiser API request/response shapes shared by the
// Backend client and the campaign canvas that drives it.
export * from './openai-ads';
// The multi-platform vocabulary: PlatformId (+ legacy aliases), EntityRef with native level,
// automation type, BudgetRef and the ISO-minor <-> platform budget unit conversions.
export * from './platform';
// The Product Catalog manager's HTTP contract (catalog rows, Meta create/sync jobs, product links).
export * from './product-catalogs';
export * from './ranking';
// The fetch-rule-action-logs edge response: the envelope and per-row validation the Dashboard
// reads action logs through.
export * from './rule-action-logs';
// The typed plan behind a paid scaffold version (evidence, expected results, optimizer
// enrollment) and the Campaign Canvas save request/response.
export * from './scaffold-plan';
// Meta ad-set targeting -> the audience axis (cold/warm, and the normalized columns
// paid_media.adset_targeting_snapshots indexes on).
export * from './targeting';
// TikTok Marketing API v1.3 response envelope ({code, message, request_id, data}).
export * from './tiktok-ads';

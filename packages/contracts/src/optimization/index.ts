// Optimizer execution is backend-owned. Only its validated wire shapes belong
// in the shared FE<->BE contract package.

export * from './account-card-html';
// The portfolio brief: the growth read and the one highest-impact thing to do today.
export * from './account-chart';
// Account-level metrics across platforms for the Optimizer Overview (MP1).
export * from './account-platform-metrics';
export * from './account-strategy';
// How the Optimizer reads one ad account: mode, result that counts, board modules and why.
export * from './accountReading';
// The platform-neutral optimizer action (set_status, set_budget, set_bid_target,
// add_negatives, budget_move) and the applier's preflight refusal.
export * from './action';
export * from './action-revert';
// One normalized row of public.continuum_action_stream, and the fold that makes a change
// and its undo read as ONE entry. Shared by every surface that narrates what we did.
export * from './action-stream';
// On-demand suggestions: a person asks inside a portfolio, per category, and the plan that
// comes back joins the SAME queue the cycle's own work lives in.
export * from './adhoc-suggestions';
// Setup advisor — what a selection will actually DO under an objective/budget/target, said
// before the portfolio is created. Shared so an agent gets the same warnings a human does.
export * from './advisor';
// GA4 as an attribution source (runReport rows, config, sync report; window ends yesterday).
export * from './attribution-ga4';
// The spreadsheet attribution source (column mapping, sync result, match report).
export * from './attribution-sheet';
export * from './audience-proposal-errors';
// Audience proposals: the daily audience analysis for F2/F3 ad sets, its approval, and
// what the worker read back from Meta after creating the new ad set.
export * from './audience-proposals';
// What the adaptive board writes in the account's language (takeaways, reading notes).
export * from './boardCopy';
// Meta currency MAJOR->MINOR scaling, shared by the FE guardrail inputs, the apply
// ledger/audit keys, and the Graph budget write. Never hardcode *100.
export * from './currency';
export * from './custom-conversion';
export * from './engine-contracts';
export * from './flash-creatives';
export * from './flash-pipeline-template';
// Will a portfolio reach its goal by its end date, at its cost ceiling? Pure, from daily rows.
export * from './goalForecast';
export * from './insight-approval';
export * from './jaina-card';
// A compiled optimizer card: the pointer to a filed document, not a citation.
export * from './jaina-hyperframe';
// Which trailing window a portfolio's read surfaces report on, and how to recommend one.
export * from './lookback';
// MCP umbrella IO contracts (optimizer_query read + optimizer_manage write).
export * from './mcp';
// Money in a sentence: the one symbol/code/digit rule for prose the Backend, the engine and a
// prompted model compose, mirroring the Frontend's formatCurrency exactly.
export * from './money';
// The neutral per-entity snapshot every platform's ingest produces.
export * from './multiplatform-snapshot';
// Shared onboarding builders (suggestion→config, create→enroll) — the parity keystone.
export * from './onboarding';
// Which flight a persisted pacing verdict was computed against, and whether it is the flight
// the portfolio row holds now — one derivation for the Optimizer's stamp and the FE's label.
export * from './pacing-plan';
export * from './platform-card';
// Platform-only signals the Google and TikTok rules read (search terms, keywords, bids, assets, creatives).
export * from './platform-signals';
export * from './portfolio-brief';
// The one normalized cross-platform metrics slice of a portfolio (ratios null, never 0).
export * from './portfolio-metrics';
export * from './purchaseWords';
// The one reporting range: presets, custom windows, and how a spec resolves to dates.
export * from './range';
// The title (entity + figure + comparison) and the typed action beside it, for every
// recommendation and account candidate — composed from figures, never from prose.
export * from './recommendation-title';
// Optimizer-service orchestration DTOs (enrollment, run requests, FE read model).
export * from './service';
export * from './stored-account-read';
// Target metric per objective + daily/monthly/period budget derivation, shared by the
// wizard, Manage, MCP and the scheduler.
export * from './targetMetric';

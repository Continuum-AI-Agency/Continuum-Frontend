# Paid Media Observability Module

## Purpose
This module turns paid media campaign management data into an observability workspace.

It is designed for high-density, multi-entity monitoring:
- Many campaigns visible at once.
- Drill-down into ad sets without leaving context.
- KPI trends over time with DCO target overlays.
- Docked audit log for automated DCO actions.

This document is the implementation handoff for future agents.

> **DCO timeline retired 2026-12-17.** The DCO timeline (`DCO_Campaigns.timeline_ad_blocks` / `timeline_accounts` / `timeline_events`, the `fetch-timeline-blocks` and `fetch-timeline-accounts` edge functions, `/api/paid-media/timeline*`, `useTimelineBlocks`, `CampaignTimelineWorkspace` and `src/components/paid-media/timeline/`) is gone: its data stopped at 2026-05-22. The workspace is `CampaignAdSetWorkspace`, fed only by live reporting data; ad sets come only from the live ad set read, and no campaign is marked DCO-managed from timeline data. Sections below that describe timeline blocks are kept as history.

## Product Vision
Treat paid media like infrastructure observability:
- Campaigns are top-level entities (like services/clusters).
- Ad sets are nested entities (like routes/pods).
- KPIs are time-series signals.
- DCO deltas define expected vs actual behavior.
- Action logs provide auditability.

### Operating Principles
- Keep existing DB contracts unchanged.
- Use DB terms directly in UI for now.
- `daily` is default resolution.
- Live reporting ingestion is the only data source (the DCO timeline blend was retired 2026-12-17).

## Module Boundaries

### Primary UI Entry
- `src/components/paid-media/dashboard/PaidMediaDashboard.tsx`

Responsibilities:
- Load campaigns from `fetch-meta-campaigns`.
- Enrich each campaign with `/api/paid-metrics` trends/comparison.
- Render unified explorer + timeline workspace.
- Dock DCO action log below and sync selected campaign.

### Core Workspace (Explorer + Timeline)
- `src/components/paid-media/dashboard/CampaignAdSetWorkspace.tsx` (replaced `CampaignTimelineWorkspace`, deleted 2026-12-17)

Responsibilities:
- Single surface for campaign list, ad set list, and time-series context.
- One expanded campaign at a time.
- KPI sort and direction controls.
- Active-only filtering for campaigns and ad sets.
- DCO-aware behavior:
  - red target overlays,
  - denominator summary (`actual / target`).
- Meta rate-limit cooldown handling.

### Docked Action Log
- `src/components/dashboard/DCOActionsWidget.tsx`
- `src/hooks/useDCOActionLogs.ts`
- `supabase/functions/fetch-rule-action-logs/index.ts`

Responsibilities:
- Full-width audit table under workspace.
- Auto-filter by selected campaign from dashboard.
- Server-side pagination, filtering, and sorting.

## Data Sources and Contracts

### 1) Timeline Blocks (DCO) — retired 2026-12-17
The hook, route and edge function below were deleted; `src/types/timeline/index.ts` keeps only `DailyMetric`.

Storage/source notes:
- Raw source table is `DCO_Campaigns.timeline_ad_blocks`.
- Edge function rebuilds block-shaped payloads (`summary`, `deltas`, `campaigns`, `events`) for client compatibility.

Core block fields:
- `block_start`, `block_end`: inclusive time window boundary for each block payload.
- `resolution`: `daily` or `hourly`.
- `summary`: aggregate KPI values for the block.
- `deltas`: currently period-over-period block deltas (for example `ctr_delta_pct`, `roas_delta_pct`, `spend_delta_pct`, `conversions_delta`).
- `campaigns[]`: nested campaign/ad set/ad timeline structure.
- `events[]`: timeline events tied to entities.

Important behavior:
- The edge function rebuilds block-level `summary`, `deltas`, and campaign `metrics_daily` from `timeline_ad_blocks`.
- The hook merges campaigns/events across returned blocks and stitches ad segments.

### 2) Live Meta Campaign/Ad Set/Ad Fetch
- `supabase/functions/fetch-meta-campaigns/index.ts`
- `supabase/functions/fetch-meta-adsets/index.ts`
- `supabase/functions/fetch-meta-ads/index.ts`

All three:
- Authenticate via bearer token.
- Resolve Meta token via RPC `get_meta_access_token`.
- Return normalized payloads for frontend consumption.

### 3) Paid Metrics Enrichment
- API proxy: `src/app/api/paid-metrics/route.ts`
- Edge dispatcher: `supabase/functions/paid-media-metrics/index.ts`
- Meta handler: `supabase/functions/paid-media-metrics/meta/handler.ts`

Provides entity-level:
- `metrics` (current aggregate),
- `comparison` (current/previous/%change),
- `trends` (time-series).

## Hybrid Model and Precedence

### What comes from DCO timeline blocks
- Block summaries shown in account context.
- DCO deltas used for target overlays and delta signaling.
- DCO-managed detection heuristic (campaign has ad sets with ads in timeline payload).

### What comes from live Meta
- Campaign/ad set/ad catalog and baseline detail.
- Per-entity trend and comparison data via `paid-media-metrics`.

### Fallback behavior
- If the live ad set fetch fails, the campaign shows the error state (no timeline fallback since 2026-12-17).
- If an asset is not DCO-managed:
  - no DCO target/delta overlay is shown,
  - baseline metrics still render from live data.

## Time and Resolution Semantics

### Defaults
- Resolution defaults to `daily`.
- Date range defaults to dashboard preset (`last_7d`, `last_14d`, `last_30d`).

### Hourly mode
- A chart view (hourly marker buckets and slice window); since 2026-12-17 it lists the same campaigns as daily.

### Block boundaries
`block_start` and `block_end` are the authoritative mapping boundaries for timeline block payloads. UI trend and summary context should be interpreted against those boundaries, not against arbitrary local buckets.

## UI Interaction Model

### Selection model
- Expanded campaign (`expandedCampaignId`): one open at a time.
- Focused campaign/ad set controls top chart context.
- Metric selection is shared context (`selectedMetric`) for top chart and expanded ad set chart.

### Filtering and sorting
- `Active only` hides non-active campaigns.
- Inside expanded campaign, `Active only` also hides non-active ad sets.
- Sort controls apply KPI ordering (`highest`/`lowest`) for campaigns and ad sets.

### Top chart behavior
- Area chart with stepped rendering (`type="stepAfter"`).
- Campaign baseline series + ad set comparison lines.
- Target overlay for DCO-supported KPIs (`spend`, `roas`, `ctr`):
  - dashed red target series,
  - red reference line,
  - denominator badge: `actual / target (ratio%)`.

### Row spark behavior
- Each KPI cell renders a mini stepped area sparkline.
- Campaign and ad set rows both support KPI click-to-focus.
- DCO target line appears in KPI spark where applicable.

### KPI radar tooltip
- Hover campaign/ad set name to open radar tooltip.
- Uses normalized delta position:
  - center = no delta,
  - outward = positive,
  - inward = negative.

## Cache and Freshness

### Meta edge cache (campaigns/adsets/ads)
- Shared helper: `supabase/functions/_shared/meta-edge-cache.ts`
- TTL: 1 hour.
- Storage table: `brand_profiles.reporting_cache`.

Cache keys:
- Campaigns: `meta-edge:campaigns:{adAccountId}:all`
- Ad sets: `meta-edge:adsets:{adAccountId}:{campaignId}`
- Ads: `meta-edge:ads:{adAccountId}:{adSetId}:{dateScopeSuffix}` (encoded in scope segment)

Response headers:
- `X-Cache: HIT` when served from cache.
- `X-Cache: MISS` when fetched live and cached.

### Metrics cache
`paid-media-metrics/meta` also caches entity trend payloads in `brand_profiles.reporting_cache` for 1 hour, keyed by provider/scope/account/range.

## Rate Limit and Resilience

### Meta user request limit
`fetch-meta-adsets` recognizes Meta rate-limit signatures (code `17`, subcode `2446079`) and returns:
- HTTP `429`,
- `Retry-After: 60`.

### Frontend cooldown
`CampaignTimelineWorkspace` (retired 2026-12-17; history):
- detects rate-limit error text,
- applies a 60s local cooldown,
- avoids repeated ad set calls during cooldown,
- surfaces user-visible retry timing.

### Anti-hang protections
Ad set loads are protected by:
- in-flight request dedupe (`inFlightAdSetLoads`),
- stale-loading timeout window (`AD_SET_LOADING_STALE_MS`),
- explicit promise timeouts around edge invoke and metrics fetch.

## Auth, Security, and Scope Checks

### Timeline edge (retired 2026-12-17)
`fetch-timeline-blocks` enforced:
- bearer token auth,
- brand membership via `brand_profiles.permissions`,
- brand/account scope consistency on `DCO_Campaigns.timeline_ad_blocks`.

### Other edge fetchers
Campaign/ad set/ad fetchers require authenticated user token and Meta token resolution by account.

## End-to-End Request Flows

### Dashboard load
1. `PaidMediaDashboard` invokes `fetch-meta-campaigns`.
2. For each campaign, `/api/paid-metrics` enriches metrics/comparison/trends.
3. Workspace derives sorting/filtering and chart overlays from live data.
4. DCO action log table loads and auto-filters by selected campaign.

### Campaign expansion
1. User expands campaign row.
2. Workspace requests ad sets via `fetch-meta-adsets`.
3. On success, each ad set optionally enriched by `/api/paid-metrics`.
4. On failure, the campaign shows the error state with Retry.

## Known Current Constraints
- DCO delta values currently applied from latest block context, not per-row per-interval historical deltas.
- `paid-media-metrics/meta` comparison values are partly placeholder logic (mock previous-period math).
- DCO action widget still uses mixed Radix + shadcn composition and can be visually simplified later.

## Maintenance Guide for Future Agents

### When adding a new KPI
1. Add to `MetricKey` and `METRICS` in `CampaignAdSetWorkspace.tsx`.
2. Update formatters/labels and trend extraction mapping.
3. Ensure chart tooltip and denominator logic handles the KPI.
4. Decide whether KPI supports DCO target overlay.

### When modifying ad set loading
1. Keep rate-limit cooldown guard.
2. Keep in-flight and stale-loading guards to prevent UI hangs.

### When changing cache policy
1. Update helper TTL in `_shared/meta-edge-cache.ts`.
2. Confirm cache key scope avoids collisions.
3. Validate `X-Cache` headers for quick diagnostics.

## Debugging Runbook

### “Failed to fetch ad sets from Meta API”
Check in order:
1. Edge logs for `fetch-meta-adsets` attempt summary and Meta error envelope.
2. If code `17`/subcode `2446079`, this is account rate limit, not schema break.
3. Confirm cooldown is active client-side; retry after `Retry-After`.

### Campaign/ad set list feels stale
1. Check `X-Cache` header (`HIT` vs `MISS`) from Meta edge fetchers.
2. Confirm 1-hour freshness window expectations.
3. Use refresh controls for immediate re-fetch (still cache-bounded unless key/range changes).

## Suggested Tests to Keep Stable
- One expanded campaign at a time in workspace.
- Active-only hides inactive ad sets when campaign is expanded.
- Rate-limit error from ad set fetch triggers cooldown messaging.
- Action log widget updates campaign filter when selection changes.

## File Index
- `src/components/paid-media/dashboard/PaidMediaDashboard.tsx`
- `src/components/paid-media/dashboard/CampaignAdSetWorkspace.tsx`
- `src/components/dashboard/DCOActionsWidget.tsx`
- `src/hooks/useDCOActionLogs.ts`
- `supabase/functions/fetch-rule-action-logs/index.ts`
- `src/app/api/paid-metrics/route.ts`
- `supabase/functions/paid-media-metrics/index.ts`
- `supabase/functions/paid-media-metrics/meta/handler.ts`
- `supabase/functions/fetch-meta-campaigns/index.ts`
- `supabase/functions/fetch-meta-adsets/index.ts`
- `supabase/functions/fetch-meta-ads/index.ts`
- `supabase/functions/_shared/meta-edge-cache.ts`
- `docs/paid-media-observability-mvp-plan.md`

## Relationship to MVP Plan
Use `docs/paid-media-observability-mvp-plan.md` for scope intent and milestone framing.
Use this document for implementation truth and module operation details.

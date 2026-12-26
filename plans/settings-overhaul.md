# Settings + app-wide UX/perf overhaul — research + plan

Repo: **Continuum-Frontend** (independent git). Work from a fresh worktree of `origin/main` 9aa8710ec. The primary checkout is 1,471 commits behind, so build nothing there. On approval, copy this plan to `Continuum-Frontend/plans/settings-overhaul.md`.

## Context
Owner asked for UI research on the app, focused on Settings, leading to a full optimization overhaul. Optimizing covers speed, structure and clarity, visual polish, and accessibility. Scope is Settings first, then app-wide.

Settings today (verified in source):
- **One server page renders 15 sections behind `?section=`.** `settings/page.tsx` is a 460-line if/else. A section switch is `router.replace`, which re-runs the whole RSC page, including `getActiveBrandContext`, behind a skeleton (`SettingsShell.tsx:39-55,98`). There is no RSC prefetch.
- **It is the heaviest route measured.** `/settings` is **1443.8 KiB gzip** (`docs/i18n-production-bundle-results.md:22`). `lazySections.tsx` exists only to work around one-route chunking. BrandBookView alone is about 2.6 MB raw.
- **Waterfalls and duplicate fetches.**
  - connections: 3 sequential awaits (`page.tsx:379-385`).
  - integrations and brand-intelligence: an extra await after their `Promise.all` (`:224`, `:281`).
  - brand-intelligence: refetches on the client what the server already sent (`BrandIntelligenceWorkspace.tsx:180`).
- **Scopes are mixed up.** Brand-scoped panels sit under Account → Connections: ChatConnections, OptimizerNotifications and ElevenLabsKey all take `activeBrandId`.
- **Duplicate and stale routes.** `/settings/drive` is a full second page with different chrome, linked from `StorageQuotaMeter.tsx:16`. `/settings/notifications` is an orphan with no inbound links.
- **Dead link.** `?section=brand` in `GroundingPopover.tsx:426,678` silently lands on General.
- **Five save models:** per-field submit, per-card Save, instant toggle, onBlur, and dialog.
- **Three permission treatments:** hidden, disabled and read-only. The role is derived from the members list by email match in `page.tsx`.
- **Page navigation is built from vertical Tabs.** Focus is not moved when the section changes. The h1 is `text-white`, which breaks light mode. The skeleton (5 rows) does not match the real page (15 sections).
- **None of the 15 sections are in the ⌘K palette**, which only lists "Settings" (`CommandPalette.tsx:226`).

App-wide (survey, `file:line` in research):
- **Page chrome drifts.**
  - Nested `<main>` in automations, watches, settings/notifications and ai-studio.
  - h1 sizes range from `text-3xl` to `text-lg`.
  - `shared/PageHeader` is used in only 9 files.
- **21 post-auth `export const instant = false` opt-outs**, each marked TODO.
- **Missing `loading.tsx`:** library, admin, scale/*, studio/video/*, dashboard/modules and others.
- **Missing route `error.tsx`:** dashboard, forge, goals, competitor-spy, integrations, admin and studio.
- **Audit F-4 accessibility gaps:** 74/319 icon buttons have no name, 24 images have no alt, and there are 9 `window.confirm` calls.
- **Bundle budgets do not cover** /dashboard, /forge or /goals.

## Research result (ui-research)

**Recommendation.**
- Rebuild Settings as real nested routes, `/settings/<section>`. A persistent server layout holds a `<nav>` of prefetched `<Link aria-current="page">`.
- Each section is its own page, with its own Suspense skeleton, error boundary, client chunk and `<title>`.
- Regroup panels by who they affect: the brand, or me.
- One save rule: forms save from the card footer and are disabled until dirty; single toggles apply at once.
- One permission rule: read-only with a stated reason; admin-only *actions* are hidden.
- Every section becomes a ⌘K command. No separate settings search.

| Finding | Who does it | How I know | For us |
|---|---|---|---|
| Every section has its own path, not a query or tab | Linear `/settings/workspace`, Vercel `/account/authentication`, Stripe `/settings/public`, Dub `/{slug}/settings/billing`, Cal.com `/settings/my-account/profile` | documented (Linear, Vercel, Stripe), read in source (Dub, Cal.com) | Do it. In the App Router, the layout persists across sibling routes, so the nav and brand context stop re-rendering. We also get per-route chunks, Link prefetch and per-section loading/error. This fixes speed and structure in one move. |
| Settings nav is `<nav>` + links + `aria-current="page"`, not tabs | Cal.com (`VerticalTabItem.tsx:72`); APG disclosure-navigation example | read in source, documented | Do it. Tabs are "layered panels" in one page. Ours are pages. Move focus to the section h1 on navigation. |
| Workspace and personal scopes are separate groups in one sidebar | Cal.com, Dub, Linear, Vercel (split areas) | read in source, documented | Keep our Brand/Account groups, but put every panel in the right one (IA below). |
| Per-card form: body, then a footer with help text on the left and Save on the right; Save disabled while `saving \|\| !dirty` | Dub `form.tsx:22-26,65-79` | read in source | Do it for every text or compound form, using RHF + Zod (project rule). Single toggles stay instant with a toast and revert on error. |
| Non-admins: split between hide (Linear, Cal.com) and disable with a reason (Dub) | Linear, Cal.com, Dub | documented, read in source | Take Dub's side. Our members need to *read* integrations, brand intelligence and billing state to do their jobs. Use one banner per card rather than per-control tooltips. Hide only admin-only actions (danger zone, invite links). |
| Danger zone is its own red-bordered card at the end; it goes neutral without permission | Dub `delete-workspace.tsx:21-53` | read in source | Do it, at the bottom of General. |

**Skip.**
- A dedicated settings search box: none of the references showed one. Our ⌘K already does fuzzy ranking (cmdk), so register sections there.
- Dub's separate `/account/settings` area with a back arrow: our account scope is small (6 sections), so it stays a second group.
- Cal.com's nested two-level nav: we have 17 leaves, so one level is enough.

**Couldn't check.**
- Linear, Vercel, Stripe and GitHub live UIs (login only), so docs only. No motion or timing values were measured on any reference.
- **Our own Settings was not rendered.** Plan mode, and no dev server. Phase 0 captures it.
- Cal.com's save model. Apple HIG on settings search.

## Target end state

### IA (17 leaves; old keys redirect)
**Brand**
| Section | Contents |
|---|---|
| Setup | Former Activation. The nav badge shows the number of steps remaining. |
| General | Identity and content language, then the Danger zone (last). |
| Members | Members, the role legend, Invitations. |
| Brand Intelligence | — |
| Knowledge | Documents and Guideline. |
| Projects | — |
| Skills | — |
| Prompts | — |
| Integrations | Provider accounts, Shared with this brand, Ad naming, and "Your own keys" (ElevenLabs, which is brand-keyed). |
| Messaging | Slack workspaces, Slack rooms, Continuum Pulse email. |
| Billing | — |

**Account**
| Section | Contents |
|---|---|
| Profile | Profile and sessions. |
| Connections | Personal OAuth and sharing. |
| Connected apps | MCP connections, plus the activity table. `activity` redirects here. |
| Notifications | Preferences, plus a "For <brand>" group: Optimizer Slack DMs and chat request delivery. Both are per user per brand. |
| Brands | — |
| Drive | — |

Redirects: `?section=x` → `/settings/x`. `brand-book` and `brand` → `brand-intelligence`. `activity` → `apps`. `activation` → `setup`. `/settings` → `/settings/general`.

### Behavior and values
- **Layout** (`settings/layout.tsx`, server): fetches `getActiveBrandContext` once and renders the nav plus the brand identity header. The section page streams inside `<Suspense>`, with a skeleton shaped like that section.
- **Nav:**
  - `<nav aria-label="Settings">` of `<Link prefetch>` items with `aria-current="page"`, active bar and `bg-muted/50`.
  - Hit area of at least 40px (styleguide).
  - Keep warm-on-intent for chunks.
  - Mobile keeps the Sheet, now holding links.
- **Focus:** on navigation, focus the section `<h1 tabIndex=-1>`. One h1 per section and h2 per card. No "Settings" h1. The page title is "<Section> · Settings | Continuum AI".
- **Card component:**
  - Replaces `SettingsSection`'s GlassPanel, which the styleguide lists as an anti-reference.
  - Flat `border-border/60 bg-card` with `--card-pad`.
  - Optional footer: help text on the left; actions on the right. "Save changes" is disabled until dirty and valid, with a spinner while saving. The success toast names the thing ("Brand name saved").
  - `variant="danger"`.
  - Read-only banner: "Only owners and admins can change this."
- **Unsaved guard:** a dirty card blocks Link navigation with a confirm dialog. This generalizes `BrandMdDirtyContext`.
- **Access:** a server `getSettingsAccess(brandContext)` returns `{role, canEdit, canManageMembers, canManageSlack, canDelete}` from `permissions`. It replaces the per-section email matching in `page.tsx:131` and others.
- **Palette:** `sections.ts` becomes the one registry: `{key, label, icon, scope, href, keywords, minRole}`. Nav, palette commands ("Settings › Members"), redirects and the link test all read it.
- **Perf targets** are hypotheses until Phase 0 measures them; numbers come only from strobe.
  - /settings/general first-load JS at most 600 KiB gzip (today 1443.8 for the route).
  - No section over 900 KiB.
  - A warm, prefetched section switch reaches its h1 at most 150 ms after click on the local stack.
  - Zero sequential server awaits inside a section.
  - Zero client refetches of server-sent data.

## Phases (ordered by dependency and risk)

**P0: Baseline (unlocks proof).**
- Agent-browser-chrome captures of every section × {owner, member} × {dark, light} × {1440, 390}, on the local stack (`local-supabase` skill).
- Strobe record of section-switch time and the bundle bench (`e2e/bundle.bench.spec.ts`).
- Evidence goes to `gs://continuum-production-477821-creative-benchmarks/settings-overhaul/<run-id>/`.

**P1: Registry + routes (unlocks everything).**
- Rewrite `shell/sections.ts` as the registry above.
- Add `settings/[section]/` pages, or one folder per section where data differs. Folders fit better: per-section loading and error. Each page owns its fetches, fixed to `Promise.all`.
- New `settings/layout.tsx` with the nav and header. Drop `instant = false` once the layout's dynamic reads sit inside Suspense.
- Redirect logic in `settings/page.tsx`, which becomes a redirect only.
- Delete:
  - the `SettingsShell` tabs
  - `lazySections.tsx` (route chunking replaces it)
  - the duplicate `settings/notifications/page.tsx`
  - the old `drive/page.tsx` chrome (drive becomes a normal section)
- Update every caller: `GroundingPopover.tsx`, `routes.ts:326,354`, `setupState.ts:62`, `BrandActivationSection.tsx:35`, `StorageQuotaMeter.tsx:16` (→ `/settings/drive#storage` stays valid), `integrations/callback/page.tsx` and the others. About 56 files link `/settings`.
- Update i18n keys in `sectionMessageKeys` and the messages.

**P2: Shared primitives.**
- `SettingsCard` with footer, danger and read-only variants.
- `useSettingsForm` (RHF + Zod + dirty + toast).
- `getSettingsAccess`.
- Unsaved-changes guard.
- Focus-on-navigate.
- Shaped skeleton per section.
- Shared `SettingsError`. The current `error.tsx` uses zinc classes; switch to tokens.

**P3: Migrate sections onto the primitives, one per change.**
- Order: General → Members → Integrations → Messaging → Notifications → the rest.
- Fix the brand-intelligence double fetch by passing server data as `initialData`.
- Load BrandBookView's diagram and math renderers on demand.
- Replace `window.confirm` with AlertDialog.
- Remove `text-white`.

**P4: ⌘K + polish.**
- Palette commands from the registry.
- Setup badge.
- Gridlines pass on nav, header and cards (`gridlines` skill).
- Density per `.impeccable.md`.
- What's New entry at ship (`whats-new` skill, once).

**P5: App-wide (after Settings ships).**
- **A1 Chrome:** every post-auth route uses `shared/PageHeader`. Remove nested `<main>`. One h1 scale. Theme-token text only.
- **A2 States:**
  - Shaped `loading.tsx` for library, admin, scale/client, scale/campaign-canvas, studio/video/* and dashboard/*.
  - Route `error.tsx` for dashboard, forge, goals, competitor-spy, integrations, admin and studio, from one shared component.
- **A3 Instant nav:** remove the 21 `instant = false` opt-outs route by route, highest-traffic first: organic, library, ai-studio, scale.
- **A4 Accessibility:**
  - Name the 74 icon buttons.
  - Add alt to the 24 images.
  - Replace the 9 `window.confirm` calls.
  - Add a ratchet test so the counts only go down.
- **A5 Bundle:** add /dashboard, /forge and /goals to `scripts/vercel-bundle-budgets.json`. Split the over-3k-line client components only where strobe shows a route-level win.

## Verification
- **Unit:** `bun run agent:test` for:
  - the registry (keys unique, every legacy key redirects)
  - `getSettingsAccess` (role matrix)
  - `useSettingsForm` (disabled until dirty, revert on error)
  - a **static link test** that scans `src/` for `/settings` hrefs and fails on any key not in the registry, which would have caught `?section=brand`
- **Types and lint:** `bun run agent:typecheck`, `bun run agent:check -- <paths>`.
- **E2E bench** (new `e2e/settings-overhaul.bench.spec.ts`, local stack, real seeded brand):
  - every section URL renders its h1
  - `aria-current` is on the right link
  - focus lands on the h1 after a click
  - legacy `?section=` URLs redirect
  - a member sees read-only banners and no danger zone, and an owner sees both
  - a dirty card blocks navigation
  - Messaging and Notifications show the moved panels
  - Retain evidence in GCS.
- **Perf:** strobe `--base origin/main --head .` on the switch bench plus the bundle bench (shared level on the devbox). Report faster, same or "cannot tell yet". Never lower a budget.
- **Visual:** compare agent-browser-chrome before/after captures in dark and light; `contrast.bench.spec.ts` stays green.

## Unresolved questions
1. Rename Activation to "Setup", and hide it from the nav once complete, or keep it as is?
2. Chat request delivery holds per-user identities but a per-brand route. Account → Notifications ("For <brand>"), as planned, or Brand → Messaging?
3. Do any outbound emails or Slack messages link `/settings?section=…`? The redirects cover them either way, but this decides whether they stay permanent. The plan says permanent.
4. One PR per phase into FE `main`, or one stacked branch? The plan assumes P1+P2 together, then P3 per section.


## Status (2026-12-17, branch `feat/settings-overhaul`, based on `beta`)

Owner decisions: Activation is renamed Setup and leaves the nav once complete; chat request delivery lives in Brand → Messaging; no link uses `/settings?section=` (only the index page still reads it, for backend return URLs and sent emails); one stacked branch merged through one PR into `beta`; icons are Rune (runeicons.com).

Done:
- Rune icons: 221 generated per-glyph modules in `src/components/icons/rune/` (`bun run icons:generate`), `sideEffects: false`, Lucide only for glyphs Rune lacks; Phosphor and Heroicons removed.
- Settings is 17 routes under one persistent layout (`settings/<section>/page.tsx`), registry in `shell/sections.ts`, `<nav>` of links with `aria-current`, focus to the section h1, per-section titles, shaped skeleton, error boundary inside the frame, Setup badge, ⌘K commands per section, `getSettingsAccess` read-only notices, legacy `?section=` redirect keeping other params, static link test (src + next.config.ts).
- Removed: `SettingsShell`, `lazySections`, `SettingsNavItem`, `BrandBookSection`, the standalone notifications page and drive chrome, the stale `/settings/integrations` config redirect.
- Bundle (Turbopack route stats, same machine, beta baseline build vs this branch): `/settings` was 2161.8 KiB raw / 649.6 KiB gzip with sections loaded after; now `/settings/general` 2050.6 / 617.1, `/settings/brand-intelligence` 2214.5 / 671.7 (editor preview renderer and Brand Book tabs load on demand), knowledge 2622.5 / 774.4, messaging 2617.5 / 767.9. All budgeted in `scripts/vercel-bundle-budgets.json`.

Open (next commits on this branch):
- Save model: RHF + Zod card footers disabled until dirty, wired to `useSettingsDirty` (the provider and guard exist; no form uses them yet).
- Knowledge/Messaging pull a large part of the `@continuum/contracts` barrel through Slack-room and document components.
- Dark-mode captures, strobe section-switch bench, `e2e/settings-overhaul.bench.spec.ts`.
- App-wide A1–A5. Root `bun.lock` sync for the icon dependency change.

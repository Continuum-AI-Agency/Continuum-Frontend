// Continuum Live — creative project tabs (owner decisions 2026-12-28).
//
// Every creative project is a Live tab with its own Canvas room. A project tab is a saved canvas
// (canvas.ts) bound to one Canvas room (`brand_profiles.canvas_rooms`) by the link table
// `public.live_canvas_projects` (migration 20261228200000_live_canvas_projects.sql). Whenever a
// creative is asked for, Jaina asks which tab (the brand's project tabs, plus "Proyecto nuevo");
// the tab picked is the one each later chat question changes, and the room it holds is the one the
// Organic engine proposes in (the Jaina turn's `context.canvasRoom`).
//
// The creative itself is the Organic engine's (Canvas V2): a `CreativeProposal` per (brand, person,
// conversation, room), decided with `run | place | schedule | publish | reject` on its exact
// `{id, revision}` (organic/creative-workspace.ts). Live never prices nor runs anything itself: the
// routes below read the project's proposal and pass decisions to the same workspace service the
// Organic studio uses, with the same access rule (brand edit access).
//
// Two approvals in Live:
//   1 "Crear"     → `run` (spends credits; the one price shown is the engine's quote, which in this
//                   engine is also the maximum: quotes run with attempts_max 1).
//   2 "Entregar"  → organic: "Programar" / "Publicar ahora" send `place`, then `schedule` /
//                   `publish` on the revision `place` answered with — one click, one approval.
//                   Campaign ("Subir a la campaña", a paused ad through Ejecutar) is not here.
// Before acting the route re-reads the proposal; on a refusal it re-reads it (re-priced when the
// price, the canvas or the drafts moved) and answers with it, so the card shows the new price.

import { z } from 'zod';
import { creativeProposalSchema } from '../organic/creative-workspace';
import { creativeWorkspaceReasonSchema } from '../organic/workspace-error';
import { liveBoardVisibilitySchema, liveCanvasSchema } from './canvas';

export const LIVE_PROJECT_HTTP_PATHS = {
  /** GET ?brandId= → LiveProjectsResponse · POST LiveCreateProjectRequest → LiveProjectResponse */
  projects: '/api/live/projects',
  /** POST LiveProjectProposalRequest → LiveProjectProposalResponse (the project's proposal, read) */
  proposal: '/api/live/projects/:id/proposal',
  /** POST LiveProjectDecideRequest → LiveProjectDecideResponse */
  decide: '/api/live/projects/:id/decide',
} as const;
export type LiveProjectHttpPathName = keyof typeof LIVE_PROJECT_HTTP_PATHS;

export function liveProjectHttpPath(name: LiveProjectHttpPathName, id?: string): string {
  const path: string = LIVE_PROJECT_HTTP_PATHS[name];
  return id === undefined ? path : path.replace(':id', encodeURIComponent(id));
}

/** What a project tab makes. One kind today; a campaign project would be another. */
export const liveProjectKindSchema = z.enum(['creative']);
export type LiveProjectKind = z.infer<typeof liveProjectKindSchema>;

/** A conversation's id (the Jaina thread, which is the Organic session). */
const sessionKey = z.string().trim().min(1).max(200);

export const liveProjectSchema = z.object({
  /** The Live tab (a saved canvas). Its id is the project's id. */
  canvasId: z.string().uuid(),
  brandId: z.string().uuid(),
  /** The tab's name (the saved canvas's name). */
  name: z.string().min(1).max(120),
  kind: liveProjectKindSchema,
  /** The project's Canvas room: where its creative is proposed, run and kept. */
  roomId: z.string().uuid(),
  createdBy: z.string().uuid().nullable(),
  createdAt: z.string(),
  /** The reader made it (stamped per reader). */
  mine: z.boolean(),
});
export type LiveProject = z.infer<typeof liveProjectSchema>;

/** GET LIVE_PROJECT_HTTP_PATHS.projects: the brand's project tabs the reader may open (archived
 *  ones left out), newest first. */
export const liveProjectsResponseSchema = z.object({ projects: z.array(liveProjectSchema) });
export type LiveProjectsResponse = z.infer<typeof liveProjectsResponseSchema>;

/** POST LIVE_PROJECT_HTTP_PATHS.projects: a new project tab by name (its room is made with it). */
export const liveCreateProjectRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    name: z.string().trim().min(1).max(120),
    /** Who sees the tab; absent, a new board's default (canvas.ts LIVE_DEFAULT_BOARD_VISIBILITY). */
    boardVisibility: liveBoardVisibilitySchema.optional(),
  })
  .strict();
export type LiveCreateProjectRequest = z.infer<typeof liveCreateProjectRequestSchema>;

/** The project and its tab (the canvas, for the tabs' list). */
export const liveProjectResponseSchema = z.object({
  project: liveProjectSchema,
  canvas: liveCanvasSchema,
});
export type LiveProjectResponse = z.infer<typeof liveProjectResponseSchema>;

/** POST LIVE_PROJECT_HTTP_PATHS.proposal: read the project's current proposal. */
export const liveProjectProposalRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    /**
     * The conversation the proposal was filed in (the `ui.creative_proposal` frame's `sessionId`).
     * Absent, or with no proposal in this project: the reader's newest conversation that filed one
     * in the project's room.
     */
    sessionId: sessionKey.optional(),
    /** Ask the engine for a fresh quote when the proposal's has expired (a read: nothing runs). */
    reprice: z.boolean().optional(),
  })
  .strict();
export type LiveProjectProposalRequest = z.infer<typeof liveProjectProposalRequestSchema>;

export const liveProjectProposalResponseSchema = z.object({
  project: liveProjectSchema,
  /** The conversation the proposal belongs to; decisions go on it. Null when there is none. */
  sessionId: sessionKey.nullable(),
  proposal: creativeProposalSchema.nullable(),
});
export type LiveProjectProposalResponse = z.infer<typeof liveProjectProposalResponseSchema>;

/**
 * What a person decides in Live. `place` is not one: "Programar" / "Publicar ahora" place the
 * finished pieces into Planner drafts and then schedule or publish them, as one approval.
 */
export const liveProjectDecisionActionSchema = z.enum(['run', 'schedule', 'publish', 'reject']);
export type LiveProjectDecisionAction = z.infer<typeof liveProjectDecisionActionSchema>;

/** POST LIVE_PROJECT_HTTP_PATHS.decide: the decision on the exact revision the person saw. */
export const liveProjectDecideRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    sessionId: sessionKey,
    decision: z
      .object({
        id: z.string().uuid(),
        revision: z.number().int().positive(),
        action: liveProjectDecisionActionSchema,
      })
      .strict(),
  })
  .strict();
export type LiveProjectDecideRequest = z.infer<typeof liveProjectDecideRequestSchema>;

/**
 * The refusals the card answers by showing the proposal again (re-priced when the price, the
 * canvas or the drafts moved): nothing ran and nothing was posted.
 */
export const LIVE_PROJECT_STALE_REASONS = [
  'proposal_changed',
  'price_changed',
  'canvas_changed',
  'drafts_changed',
  'room_changed',
] as const;

export const liveProjectDecideResponseSchema = z.object({
  project: liveProjectSchema,
  sessionId: sessionKey,
  /** `applied`: the engine took the decision (the proposal says how it went). `refused`: it did
   *  not, for `reason`, and the proposal is the one re-read after the refusal. */
  outcome: z.enum(['applied', 'refused']),
  reason: creativeWorkspaceReasonSchema.nullable(),
  proposal: creativeProposalSchema.nullable(),
});
export type LiveProjectDecideResponse = z.infer<typeof liveProjectDecideResponseSchema>;

/**
 * The Live refusal codes (LIVE_ERROR_CODES, `{ error, message }`) a project route answers with,
 * beside the workspace's own reasons: not a project tab of this brand (`canvas_not_found`), the
 * link table not migrated yet (`not_deployed`), the brand's 10 Canvas rooms taken
 * (`canvas_room_limit`), no edit access (`read_only`), a malformed id (`invalid_canvas_id`).
 */
export const LIVE_PROJECT_ERROR_CODES = [
  'canvas_not_found',
  'not_deployed',
  'canvas_room_limit',
  'read_only',
  'invalid_canvas_id',
] as const;
export type LiveProjectErrorCode = (typeof LIVE_PROJECT_ERROR_CODES)[number];

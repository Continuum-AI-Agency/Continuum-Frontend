// Continuum Live V3 — lane board: F22 Campaña como tablero.
//
// A campaign goal (the workspaces under /goals, read through goals_manage) drawn as a `board`
// module: one column per stage of the campaign — brief, pieces, approvals, launch — and one card
// per document, open request and the launch itself, each with the state it is really in.
//
// The columns follow the goal's data: a document sits in the stage its type belongs to (see
// LIVE_BOARD_ARTIFACT_STAGE) until it is ready for review, when it moves to approvals. Nothing on
// the board writes. The two moves that change something are proposals in the inbox:
//   approve a piece   a document in review dropped on the launch column  → goals_manage review accept
//   launch            the launch card                                    → goals_manage update status=active
// Both run only when a person approves the Action. Mapper, routes and executor:
// Continuum-Backend/App/live/board/. Component: Continuum-Frontend/src/components/live/board/.

import { z } from 'zod';
import { liveInboxActionSchema } from './actions';

/** The catalog type of the campaign board module (catalog/board.ts). */
export const LIVE_BOARD_TYPE = 'campaign-board';

/** The columns, left to right. Also the `key` of each column of the board. */
export const LIVE_BOARD_STAGES = ['brief', 'pieces', 'approvals', 'launch'] as const;
export const liveBoardStageSchema = z.enum(LIVE_BOARD_STAGES);
export type LiveBoardStage = z.infer<typeof liveBoardStageSchema>;

/** What a card is, in its `entity.level`. */
export const LIVE_BOARD_CARD_LEVEL = {
  /** A campaign document (goal artifact). `entity.id` is the artifact id. */
  artifact: 'goal_artifact',
  /** An open request on the goal. Never moves. */
  request: 'goal_request',
  /** The launch of the goal. `entity.id` is `launch:<goalId>`. */
  launch: 'goal_launch',
} as const;
export type LiveBoardCardLevel = (typeof LIVE_BOARD_CARD_LEVEL)[keyof typeof LIVE_BOARD_CARD_LEVEL];

/** The id of the launch card of a goal. */
export const liveBoardLaunchCardId = (goalId: string): string => `launch:${goalId}`;

/**
 * The stage each campaign document type belongs to. A document in review is in `approvals`
 * whatever its type, and a type missing here is a `pieces` card.
 */
export const LIVE_BOARD_ARTIFACT_STAGE: Readonly<Record<string, LiveBoardStage>> = {
  'campaign-charter': 'brief',
  'research-dossier': 'brief',
  'campaign-strategy': 'brief',
  'audience-strategy': 'brief',
  'offer-destination-brief': 'brief',
  'experiment-plan': 'brief',
  'trial-reels-charter': 'brief',
  'trial-hypothesis-ledger': 'brief',
  'creative-strategy': 'pieces',
  'creative-production-plan': 'pieces',
  'partnership-creator-brief': 'pieces',
  'lifecycle-journey-plan': 'pieces',
  'localization-plan': 'pieces',
  'trial-round-ledger': 'pieces',
  'media-budget-strategy': 'launch',
  'measurement-plan': 'launch',
  'compliance-register': 'launch',
  'launch-readiness': 'launch',
  'campaign-execution-package': 'launch',
  'trial-winner-report': 'launch',
};

export const LIVE_BOARD_HTTP_PATHS = {
  /** POST LiveBoardMoveRequest → LiveBoardMoveResponse. Files ONE proposed Action; writes nothing else. */
  move: '/api/live/board/move',
} as const;

export const liveBoardMoveRequestSchema = z.object({
  brandId: z.string().uuid(),
  goalId: z.string().min(1).max(240),
  /** The artifact id of a document in review, or `launch:<goalId>`. */
  cardId: z.string().min(1).max(250),
  /** The column the card was dropped on. */
  to: liveBoardStageSchema,
});
export type LiveBoardMoveRequest = z.infer<typeof liveBoardMoveRequestSchema>;

export const LIVE_BOARD_MOVE_EFFECTS = ['approve_piece', 'launch'] as const;
export const liveBoardMoveResponseSchema = z.object({
  effect: z.enum(LIVE_BOARD_MOVE_EFFECTS),
  action: liveInboxActionSchema,
});
export type LiveBoardMoveResponse = z.infer<typeof liveBoardMoveResponseSchema>;

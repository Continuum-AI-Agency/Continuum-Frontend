import { z } from 'zod';
import { elementUseIntentSchema } from '../media/element';
import {
  compositionSpecSchema,
  hyperframesEnergySchema,
  sceneSpecSchema,
} from '../streaming/hyperframes';
import { brandBookPieceKindSchema } from './brand-enforcement';
import { motionTargetSchema } from './motion-timeline';
import { shaderStackV1Schema } from './shader-stack';

export const HYPERFRAMES_AGENT_NODE_TYPE = 'hyperframesAgent' as const;
export const HYPERFRAMES_AGENT_MODEL = 'gemini-3.5-flash' as const;
export const HYPERFRAMES_AGENT_MEDIA_LIMIT = 20;
/** Creative-direction skills a single turn may carry, matching the other generator nodes. */
export const HYPERFRAMES_AGENT_SKILL_LIMIT = 3;

export const hyperframesAspectRatioSchema = z.enum(['16:9', '9:16', '1:1']);
export const hyperframesResolutionSchema = z.enum(['480p', '720p', '1080p']);

/** Cheap previews keep even dimensions at exact 16:9 rather than upscaling a render. */
export function hyperframesDimensionsFor(
  aspectRatio: z.infer<typeof hyperframesAspectRatioSchema>,
  resolution: z.infer<typeof hyperframesResolutionSchema>,
): { width: number; height: number } {
  const long = resolution === '1080p' ? 1920 : resolution === '720p' ? 1280 : 832;
  const short = resolution === '1080p' ? 1080 : resolution === '720p' ? 720 : 468;
  if (aspectRatio === '9:16') return { width: short, height: long };
  if (aspectRatio === '1:1') return { width: short, height: short };
  return { width: long, height: short };
}
export const hyperframesAgentStatusSchema = z.enum([
  'idle',
  'queued',
  'drafting',
  'reviewing',
  'rendering',
  'completed',
  'failed',
  'cancelled',
]);

export const hyperframesStoragePointerSchema = z
  .object({
    bucket: z.string().min(1),
    path: z.string().min(1),
  })
  .strict();
export type HyperframesStoragePointer = z.infer<typeof hyperframesStoragePointerSchema>;

/**
 * A pointer whose bucket starts `gs://` lives in the HyperFrames GCS bucket, not Supabase
 * storage; only the Backend (or an edge function holding the signer key) can sign it.
 */
export const GCS_POINTER_PREFIX = 'gs://';
export const isGcsPointer = (bucket: string): boolean => bucket.startsWith(GCS_POINTER_PREFIX);

export const hyperframesAgentAssetRefSchema = z
  .object({
    assetId: z.string().min(1),
    assetVersionId: z.string().min(1).optional(),
    kind: z.enum(['image', 'video', 'audio']),
    purpose: z.enum(['source', 'reference']).optional(),
    elementId: z.string().uuid().optional(),
    elementUseIntent: elementUseIntentSchema.optional(),
  })
  .strict();
export type HyperframesAgentAssetRef = z.infer<typeof hyperframesAgentAssetRefSchema>;

export const hyperframesRevisionTargetSchema = z
  .object({
    revisionId: z.string().min(1),
    sceneId: z.string().min(1),
    criterionId: z.string().min(1),
    blocker: z.string().trim().min(1).max(1_000),
  })
  .strict();
export type HyperframesRevisionTarget = z.infer<typeof hyperframesRevisionTargetSchema>;

export const hyperframesStoryAngleSchema = z.object({
  title: z.string().trim().min(1).max(100),
  premise: z.string().trim().min(1).max(400),
  viewerTakeaway: z.string().trim().min(1).max(240),
});
export const hyperframesStoryAnglesSchema = z.object({
  angles: z.array(hyperframesStoryAngleSchema).length(5),
});
export type HyperframesStoryAngle = z.infer<typeof hyperframesStoryAngleSchema>;

export const hyperframesStoryboardSceneSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9-]+$/),
  role: z.enum(['hook', 'development', 'payoff', 'cta']),
  start_seconds: z.number().min(0).max(90),
  duration_seconds: z.number().min(0.5).max(20),
  on_screen: z.string().trim().min(1).max(360),
  motion: z.string().trim().min(1).max(240),
  hold_mode: z.enum(['alive', 'still']).optional(),
  asset_id: z.string().min(1).optional(),
});
export const hyperframesStoryboardSchema = z.object({
  title: z.string().trim().min(1).max(120),
  angle: hyperframesStoryAngleSchema,
  scenes: z.array(hyperframesStoryboardSceneSchema).min(2).max(24),
});
export type HyperframesStoryboard = z.infer<typeof hyperframesStoryboardSchema>;

export const hyperframesStoryPlanRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    prompt: z.string().trim().min(1).max(20_000),
    assets: z.array(hyperframesAgentAssetRefSchema).max(HYPERFRAMES_AGENT_MEDIA_LIMIT).default([]),
    energy: hyperframesEnergySchema,
    aspectRatio: hyperframesAspectRatioSchema,
    durationSeconds: z.number().int().min(5).max(90),
    angle: hyperframesStoryAngleSchema.optional(),
  })
  .strict();
export type HyperframesStoryPlanRequest = z.infer<typeof hyperframesStoryPlanRequestSchema>;

export const hyperframesModelProvenanceSchema = z
  .object({
    draftModelId: z.string().min(1),
    repairModelIds: z.array(z.string().min(1)).max(2),
    criticModelId: z.string().min(1).nullable().optional(),
  })
  .strict();
export type HyperframesModelProvenance = z.infer<typeof hyperframesModelProvenanceSchema>;

export const hyperframesQualityBlockerSchema = z
  .object({
    sceneId: z.string().min(1).nullable(),
    criterionId: z.string().min(1),
    message: z.string().trim().min(1).max(1_000),
  })
  .strict();
export type HyperframesQualityBlocker = z.infer<typeof hyperframesQualityBlockerSchema>;

export const hyperframesRubricVerdictSchema = z
  .object({
    criterionId: z.string().min(1),
    label: z.string().min(1),
    score: z.number().min(0).max(1),
    observation: z.string().max(2_000),
  })
  .strict();

export const hyperframesQualitySummarySchema = z
  .object({
    revisionId: z.string().min(1),
    gate: z.enum(['passed', 'failed']),
    blockers: z.array(hyperframesQualityBlockerSchema).max(50),
    advisoryScore: z.number().min(0).max(1).nullable(),
    criticGating: z.literal('advisory-only'),
    rubric: z.array(hyperframesRubricVerdictSchema).max(10).default([]),
    scenes: z.array(sceneSpecSchema).max(24),
    modelProvenance: hyperframesModelProvenanceSchema,
  })
  .strict();
export type HyperframesQualitySummary = z.infer<typeof hyperframesQualitySummarySchema>;

export const hyperframesAgentNodeDataSchema = z
  .object({
    label: z.string().min(1).default('HyperFrames Agent'),
    model: z
      .union([z.literal(HYPERFRAMES_AGENT_MODEL), z.literal('gemini-3.8-flash')])
      .transform(() => HYPERFRAMES_AGENT_MODEL)
      .default(HYPERFRAMES_AGENT_MODEL),
    prompt: z.string().default(''),
    energy: hyperframesEnergySchema.default('balanced'),
    aspectRatio: hyperframesAspectRatioSchema.default('16:9'),
    durationSeconds: z.number().int().min(5).max(90).default(10),
    fps: z.union([z.literal(30), z.literal(60)]).default(30),
    resolution: hyperframesResolutionSchema.default('1080p'),
    shaderStack: shaderStackV1Schema.optional(),
    // Grounding selection persisted on the node, same as the other generators.
    // Optional rather than defaulted so parsing an existing node does not
    // silently write empty arrays into saved canvases.
    skillIds: z.array(z.string().min(1)).max(HYPERFRAMES_AGENT_SKILL_LIMIT).optional(),
    brandBookPieces: z.array(brandBookPieceKindSchema).max(8).optional(),
    status: hyperframesAgentStatusSchema.default('idle'),
    sessionId: z.string().min(1).optional(),
    activeRunId: z.string().min(1).optional(),
    revisionId: z.string().min(1).optional(),
    revisionNumber: z.number().int().positive().optional(),
    compositionStorage: hyperframesStoragePointerSchema.optional(),
    generatedVideoAssetId: z.string().min(1).optional(),
    generatedVideoStorageBucket: z.string().min(1).optional(),
    generatedVideoStoragePath: z.string().min(1).optional(),
    generatedVideoUrl: z.string().url().optional(),
    progress: z.number().min(0).max(1).optional(),
    error: z.string().optional(),
    qualitySummary: hyperframesQualitySummarySchema.optional(),
    revisionTarget: hyperframesRevisionTargetSchema.optional(),
    revisionPrompt: z.string().max(2_000).optional(),
    feedbackPrompt: z.string().max(2_000).optional(),
    storyAngles: z.array(hyperframesStoryAngleSchema).length(5).optional(),
    selectedStoryAngle: hyperframesStoryAngleSchema.optional(),
    storyboard: hyperframesStoryboardSchema.optional(),
    storyboardApproved: z.boolean().optional(),
    storyboardInputKey: z.string().optional(),
    referenceVideoAssetIds: z
      .array(z.string().min(1))
      .max(HYPERFRAMES_AGENT_MEDIA_LIMIT)
      .optional(),
    referenceImageAssetIds: z
      .array(z.string().min(1))
      .max(HYPERFRAMES_AGENT_MEDIA_LIMIT)
      .optional(),
  })
  .passthrough();
export type HyperframesAgentNodeData = z.infer<typeof hyperframesAgentNodeDataSchema>;

/**
 * A performance report film: what a caller (Jaina, through `ask_agent`) asks the
 * HyperFrames agent for. Only the WINDOW is requested; every figure on screen is read
 * from the brand's cached platform metrics and compiled, never written by a model.
 */
export const hyperframesReportRequestSchema = z
  .object({
    /** Meta ad account (`act_…`); the brand's linked account when absent. */
    adAccountId: z
      .string()
      .regex(/^act_\d+$/)
      .optional(),
    rangePreset: z.enum(['last_7d', 'last_14d', 'last_30d']).default('last_7d'),
    // 15-20s: the scene budget holds a high-energy film of 21-30s to exactly 8 scenes,
    // and 8 scenes cannot carry one transition every 3s past 20s.
    durationSeconds: z.number().int().min(15).max(20).default(20),
    aspectRatio: hyperframesAspectRatioSchema.default('16:9'),
  })
  .strict();
export type HyperframesReportRequest = z.infer<typeof hyperframesReportRequestSchema>;

/**
 * A HyperFrames film from a creative brief — what another agent asks for with `ask_agent`.
 * The call's `query` is the prompt; the agent drafts, reviews and renders it on the server.
 */
export const hyperframesBriefRequestSchema = z
  .object({
    aspectRatio: hyperframesAspectRatioSchema.default('9:16'),
    durationSeconds: z.number().int().min(5).max(30).default(15),
    energy: hyperframesEnergySchema.default('balanced'),
    skillIds: z.array(z.string().min(1)).max(HYPERFRAMES_AGENT_SKILL_LIMIT).default([]),
    /** Absent keeps ordinary films at 1080p; source-recipe previews default to 480p. */
    resolution: hyperframesResolutionSchema.optional(),
    /** Library assets the film may show, as `hf-asset://<assetId>`. */
    assets: z.array(hyperframesAgentAssetRefSchema).max(HYPERFRAMES_AGENT_MEDIA_LIMIT).default([]),
  })
  .strict();
export type HyperframesBriefRequest = z.infer<typeof hyperframesBriefRequestSchema>;

/** A spoken word, in composition seconds (speech-to-text word offsets). */
export const hyperframesSpokenWordSchema = z
  .object({
    text: z.string().trim().min(1).max(80),
    startSec: z.number().min(0).max(90),
    endSec: z.number().min(0).max(90),
  })
  .strict();
export type HyperframesSpokenWord = z.infer<typeof hyperframesSpokenWordSchema>;
/** ~3 words a second across the 90 s cap, with room. */
export const HYPERFRAMES_SPOKEN_WORD_LIMIT = 400;

export const hyperframesAgentTurnRequestSchema = z
  .object({
    sessionId: z.string().min(1).optional(),
    canvasId: z.string().min(1),
    nodeId: z.string().min(1),
    prompt: z.string().trim().min(1).max(20_000),
    assets: z.array(hyperframesAgentAssetRefSchema).max(HYPERFRAMES_AGENT_MEDIA_LIMIT).default([]),
    // Grounding selection, same shape the other generator nodes send. Without
    // these the composition agent is the only ungrounded generator in the Studio.
    skillIds: z.array(z.string().min(1)).max(HYPERFRAMES_AGENT_SKILL_LIMIT).default([]),
    // Optional, NOT `.default([])`. `resolveBrandEnforcement` reads absence as
    // DEFAULT_BRAND_BOOK_PIECES ("full") and an empty array as enforcement OFF, so
    // defaulting here would silently strip every brand hex and typeface from the one
    // generator that renders type itself. `skillIds` above may default to [] because
    // `resolveHyperframesSkillIds` reads empty as "use the default skill"; the two
    // fields look alike and mean opposite things when empty.
    brandBookPieces: z.array(brandBookPieceKindSchema).max(8).optional(),
    energy: hyperframesEnergySchema.default('balanced'),
    aspectRatio: hyperframesAspectRatioSchema.default('16:9'),
    durationSeconds: z.number().int().min(5).max(90).default(10),
    fps: z.union([z.literal(30), z.literal(60)]).default(30),
    resolution: hyperframesResolutionSchema.default('1080p'),
    shaderStack: shaderStackV1Schema.optional(),
    revisionTarget: hyperframesRevisionTargetSchema.optional(),
    /** The timeline selection a motion-only turn may change (`diffMotion` ⊆ it). */
    motionTarget: motionTargetSchema.optional(),
    approvedStoryboard: hyperframesStoryboardSchema.optional(),
    /** Set on a report film run: the film is compiled from metrics, not drafted from `prompt`. */
    report: hyperframesReportRequestSchema.optional(),
    /**
     * What a source video's speaker says, in composition seconds. The agent keys graphics,
     * captions and card states to these words with `@w<n>` tokens the server resolves.
     */
    words: z.array(hyperframesSpokenWordSchema).max(HYPERFRAMES_SPOKEN_WORD_LIMIT).optional(),
    /** A transparent overlay for footage: no background, rendered with alpha. */
    overlay: z.boolean().optional(),
    idempotencyKey: z.string().min(8).max(200).optional(),
  })
  .strict();
export type HyperframesAgentTurnRequest = z.infer<typeof hyperframesAgentTurnRequestSchema>;

export const hyperframesAgentTurnResponseSchema = z
  .object({
    sessionId: z.string().min(1),
    runId: z.string().min(1),
    status: z.enum(['queued', 'running']),
  })
  .strict();
export type HyperframesAgentTurnResponse = z.infer<typeof hyperframesAgentTurnResponseSchema>;

export const hyperframesCompositionRevisionSchema = z
  .object({
    revisionId: z.string().min(1),
    sessionId: z.string().min(1),
    runId: z.string().min(1),
    revisionNumber: z.number().int().positive(),
    parentRevisionId: z.string().min(1).nullable(),
    fingerprint: z.string().length(64),
    compositionStorage: hyperframesStoragePointerSchema,
    // A revision records WHICH model made it — a historical fact, not a validated
    // choice. Pinning it to a literal made every past revision unreadable the day
    // the agent's model changed.
    model: z.string().min(1),
    aspectRatio: hyperframesAspectRatioSchema,
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    durationSeconds: z.number().min(5).max(90),
    fps: z.union([z.literal(30), z.literal(60)]),
    sourceAssetIds: z.array(z.string().min(1)).max(HYPERFRAMES_AGENT_MEDIA_LIMIT),
    lintWarnings: z.array(z.string()),
    visualWarnings: z.array(z.string()),
    compositionSpec: compositionSpecSchema.optional(),
    qualityEvaluation: hyperframesQualitySummarySchema.optional(),
    modelProvenance: hyperframesModelProvenanceSchema.optional(),
    designFingerprint: z.string().length(64).optional(),
    createdAt: z.string(),
  })
  .strict();
export type HyperframesCompositionRevision = z.infer<typeof hyperframesCompositionRevisionSchema>;

const reviewFrameSchema = z
  .object({
    timestampSeconds: z.number().nonnegative(),
    storage: hyperframesStoragePointerSchema,
    kind: z.enum(['frame', 'motion_strip']).default('frame'),
  })
  .strict();

export const hyperframesTemporalMetricsSchema = z
  .object({
    sampleFps: z.number().int().min(5).max(30),
    adjacentFrameMad: z.array(z.number().nonnegative()).max(900),
    sceneChanges: z.number().int().nonnegative(),
    duplicateFrameCount: z.number().int().nonnegative(),
    longestFrozenSeconds: z.number().nonnegative(),
    frozenIntervals: z
      .array(
        z.object({
          startSeconds: z.number().nonnegative(),
          durationSeconds: z.number().positive(),
        }),
      )
      .max(900),
    entranceMotionSceneIds: z.array(z.string().min(1)).max(24),
  })
  .strict();
export type HyperframesTemporalMetrics = z.infer<typeof hyperframesTemporalMetricsSchema>;

export const hyperframesLayoutMetricsSchema = z
  .object({
    clippedTextIds: z.array(z.string().min(1)).max(50),
    lowContrastTextIds: z.array(z.string().min(1)).max(50),
    missingFontFamilies: z.array(z.string().min(1)).max(20),
  })
  .strict();
export type HyperframesLayoutMetrics = z.infer<typeof hyperframesLayoutMetricsSchema>;

export const hyperframesBrowserReviewRequestSchema = z
  .object({
    revisionId: z.string().min(1),
    fingerprint: z.string().length(64),
    frames: z.array(reviewFrameSchema).min(1).max(5),
    temporalMetrics: hyperframesTemporalMetricsSchema.optional(),
    layoutMetrics: hyperframesLayoutMetricsSchema.optional(),
    capabilities: z
      .object({
        avc: z.boolean(),
        aac: z.boolean(),
      })
      .strict(),
  })
  .strict();
export type HyperframesBrowserReviewRequest = z.infer<typeof hyperframesBrowserReviewRequestSchema>;

export const hyperframesAssetDecisionSchema = z
  .object({
    assetId: z.string().min(1),
    role: z.enum(['used', 'reference_only', 'not_used']),
    note: z.string().trim().min(1).max(500),
  })
  .strict();
export type HyperframesAssetDecision = z.infer<typeof hyperframesAssetDecisionSchema>;

export const hyperframesAgentFeedbackSchema = z
  .object({
    summary: z.string().trim().min(1).max(1_000),
    assetDecisions: z.array(hyperframesAssetDecisionSchema).max(HYPERFRAMES_AGENT_MEDIA_LIMIT),
  })
  .strict();
export type HyperframesAgentFeedback = z.infer<typeof hyperframesAgentFeedbackSchema>;

const revisionEventDataSchema = z.object({
  revisionId: z.string().min(1),
  revisionNumber: z.number().int().positive(),
  fingerprint: z.string().length(64),
  compositionStorage: hyperframesStoragePointerSchema,
  // Optional so durable events written before model feedback shipped still replay.
  feedback: hyperframesAgentFeedbackSchema.optional(),
  compositionSpec: compositionSpecSchema.optional(),
  qualityEvaluation: hyperframesQualitySummarySchema.optional(),
  modelProvenance: hyperframesModelProvenanceSchema.optional(),
  designFingerprint: z.string().length(64).optional(),
});

export const hyperframesAgentEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hyperframes.agent.step'),
    data: z.object({
      phase: z.enum(['drafting', 'repairing', 'finalizing']),
      message: z.string(),
      pass: z.number().int().min(0).max(2),
    }),
  }),
  z.object({
    type: z.literal('hyperframes.composition.revision'),
    data: revisionEventDataSchema,
  }),
  z.object({
    type: z.literal('hyperframes.lint.result'),
    data: z.object({
      revisionId: z.string().min(1),
      valid: z.boolean(),
      errors: z.array(z.string()),
      warnings: z.array(z.string()),
    }),
  }),
  z.object({
    type: z.literal('hyperframes.visual_review.requested'),
    data: z.object({
      revisionId: z.string().min(1),
      fingerprint: z.string().length(64),
      timestampsSeconds: z.array(z.number().nonnegative()).length(5),
      pass: z.number().int().min(0).max(2),
    }),
  }),
  z.object({
    type: z.literal('hyperframes.visual_review.completed'),
    data: z.object({
      revisionId: z.string().min(1),
      accepted: z.boolean(),
      warnings: z.array(z.string()),
      pass: z.number().int().min(0).max(2),
      // Recorded on every review, not only rejections — otherwise craft is only
      // measurable when it fails, and two runs cannot be compared. Optional so
      // events written before this field stay replayable.
      craftScore: z.number().int().min(1).max(10).optional(),
      qualitySummary: hyperframesQualitySummarySchema.optional(),
    }),
  }),
  z.object({
    type: z.literal('hyperframes.render.requested'),
    data: revisionEventDataSchema,
  }),
  z.object({
    type: z.literal('hyperframes.render.progress'),
    data: z.object({
      revisionId: z.string().min(1),
      progress: z.number().min(0).max(1),
    }),
  }),
  z.object({
    type: z.literal('hyperframes.render.completed'),
    data: z.object({
      revisionId: z.string().min(1),
      assetId: z.string().min(1),
      qualitySummary: hyperframesQualitySummarySchema.optional(),
      storage: hyperframesStoragePointerSchema,
    }),
  }),
  z.object({
    type: z.literal('response.done'),
    data: z.object({
      runId: z.string().min(1),
      sessionId: z.string().min(1),
      revisionId: z.string().min(1),
      assetId: z.string().min(1),
      qualitySummary: hyperframesQualitySummarySchema.optional(),
    }),
  }),
  z.object({
    type: z.literal('response.error'),
    data: z.object({ message: z.string().min(1) }),
  }),
  z.object({
    type: z.literal('response.cancelled'),
    data: z.object({ message: z.string().optional() }),
  }),
]);
export type HyperframesAgentEvent = z.infer<typeof hyperframesAgentEventSchema>;

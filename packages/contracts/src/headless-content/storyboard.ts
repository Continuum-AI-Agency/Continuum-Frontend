import { z } from 'zod';
import { veoVideoSeedSchema } from '../ai-studio/workflow-graph';
import { headlessAssetRefSchema } from './index';

export const storyboardModels = ['gemini-omni-flash', 'veo-3.1', 'veo-3.1-fast'] as const;

const externalId = z
  .string()
  .min(1)
  .max(128)
  .refine(
    (value) => [...value].every((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127),
    'External IDs may not contain control characters.',
  );
export const generationProvenanceSchema = z
  .object({
    model: z.string().min(1),
    prompt: z.string(),
    references: z.array(headlessAssetRefSchema),
  })
  .strict();
export const storyboardExternalIdsSchema = z
  .object({
    projectId: externalId.optional(),
    sceneId: externalId.optional(),
    shotId: externalId.optional(),
    takeId: externalId.optional(),
  })
  .strict();
export type StoryboardExternalIds = z.infer<typeof storyboardExternalIdsSchema>;

const shotSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    externalTakeId: externalId.optional(),
    durationSec: z.number().min(1).max(8).multipleOf(0.1),
    panel: headlessAssetRefSchema,
    action: z.string().trim().min(1).max(4_000),
    camera: z
      .object({
        shotSize: z.enum(['extreme_wide', 'wide', 'medium', 'close_up', 'extreme_close_up']),
        angle: z.enum(['eye_level', 'low', 'high', 'overhead', 'dutch']),
        lensMm: z.number().int().min(12).max(200).optional(),
        movement: z.enum([
          'static',
          'pan_left',
          'pan_right',
          'tilt_up',
          'tilt_down',
          'dolly_in',
          'dolly_out',
          'tracking',
          'handheld',
        ]),
      })
      .strict(),
    dialogue: z
      .array(
        z
          .object({
            speaker: z.string().trim().min(1).max(80),
            line: z.string().trim().min(1).max(240),
          })
          .strict(),
      )
      .max(3)
      .default([]),
    identities: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(80),
            portrait: headlessAssetRefSchema,
            minScore: z
              .number()
              .min(0)
              .max(1)
              .default(0.8)
              .describe(
                'Minimum Gemini face-match confidence at each sampled frame. This scale is specific to the vision judge.',
              ),
          })
          .strict(),
      )
      .max(2)
      .default([]),
    seed: veoVideoSeedSchema.optional(),
  })
  .strict();

export const storyboardSceneRequestSchema = z
  .object({
    includeProvenance: z
      .boolean()
      .optional()
      .describe('Return the accepted prompt, model and pinned inputs on each clip.'),
    title: z.string().trim().min(1).max(120),
    externalIds: storyboardExternalIdsSchema.optional(),
    model: z.enum(storyboardModels).default('gemini-omni-flash'),
    aspectRatio: z.enum(['16:9', '9:16']).default('16:9'),
    resolution: z.enum(['720p', '1080p']).default('720p'),
    budgetCapUsd: z.number().positive().max(50),
    dialogueLanguage: z
      .string()
      .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/)
      .optional(),
    shots: z.array(shotSchema).min(2).max(10),
  })
  .strict()
  .superRefine(({ shots, model }, ctx) => {
    const duration = shots.reduce((sum, shot) => sum + Math.round(shot.durationSec * 10), 0);
    if (duration < 150 || duration > 300)
      ctx.addIssue({
        code: 'custom',
        path: ['shots'],
        message: 'The edited scene must run from 15 to 30 seconds.',
      });
    if (new Set(shots.map(({ id }) => id)).size !== shots.length)
      ctx.addIssue({ code: 'custom', path: ['shots'], message: 'Each shot id must be unique.' });
    for (const [index, shot] of shots.entries()) {
      if (model === 'gemini-omni-flash' && shot.seed !== undefined)
        ctx.addIssue({
          code: 'custom',
          path: ['shots', index, 'seed'],
          message: 'Omni does not accept a seed.',
        });
      if (model !== 'gemini-omni-flash' && shot.identities.length)
        ctx.addIssue({
          code: 'custom',
          path: ['shots', index, 'identities'],
          message:
            'Veo uses the storyboard panel as its first frame. Use Omni for additional portrait references.',
        });
      const names = new Set(shot.identities.map(({ name }) => name.toLowerCase()));
      const portraits = new Set(shot.identities.map(({ portrait }) => portrait.assetId));
      if (names.size !== shot.identities.length || portraits.size !== shot.identities.length)
        ctx.addIssue({
          code: 'custom',
          path: ['shots', index, 'identities'],
          message: 'Each portrait must identify a different person.',
        });
      const words = shot.dialogue.reduce(
        (count, { line }) => count + line.trim().split(/\s+/).length,
        0,
      );
      if (words > 0 && words / 2.5 + 0.8 > shot.durationSec)
        ctx.addIssue({
          code: 'custom',
          path: ['shots', index, 'dialogue'],
          message: 'The dialogue exceeds the available shot time at 2.5 words per second.',
        });
    }
  });

export type StoryboardSceneRequest = z.output<typeof storyboardSceneRequestSchema>;
export type StoryboardSceneShot = StoryboardSceneRequest['shots'][number];

export const storyboardShotQualitySchema = z
  .object({
    status: z.enum(['passed', 'failed', 'unscored', 'not_requested']),
    speech: z
      .object({
        status: z.enum(['passed', 'failed', 'unscored']),
        heard: z.string().optional(),
      })
      .strict()
      .optional(),
    identity: z
      .object({
        method: z.literal('sampled_vision_confidence'),
        model: z.string(),
        sampleTimesSec: z.array(z.number().nonnegative()),
        people: z.array(
          z
            .object({
              name: z.string(),
              minScore: z.number(),
              lowestSampleScore: z.number().nullable(),
              lowestSampleAtSec: z.number().nullable(),
            })
            .strict(),
        ),
      })
      .strict()
      .optional(),
  })
  .strict();

export type StoryboardShotQuality = z.infer<typeof storyboardShotQualitySchema>;

export const storyboardSceneResultSchema = z
  .object({
    status: z.literal('ready'),
    externalIds: storyboardExternalIdsSchema.optional(),
    asset: headlessAssetRefSchema,
    duration_sec: z.number().positive(),
    clips: z.array(
      z
        .object({
          id: z.string(),
          externalTakeId: externalId.optional(),
          startSec: z.number().nonnegative(),
          endSec: z.number().positive(),
          durationSec: z.number().positive(),
          model: z.string(),
          seed: veoVideoSeedSchema.optional(),
          attempts: z.number().int().min(1).max(2),
          quality: storyboardShotQualitySchema,
          provenance: generationProvenanceSchema.optional(),
          asset: headlessAssetRefSchema,
        })
        .strict(),
    ),
  })
  .strict();

export type StoryboardSceneResult = z.infer<typeof storyboardSceneResultSchema>;

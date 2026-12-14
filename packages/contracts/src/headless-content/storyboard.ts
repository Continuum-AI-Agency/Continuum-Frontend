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
    performance: z.enum(['default', 'restrained']).optional(),
    dialogue: z
      .array(
        z
          .object({
            speaker: z.string().trim().min(1).max(80),
            line: z.string().trim().min(1).max(240),
            recording: z
              .object({
                audio: headlessAssetRefSchema,
                offsetMs: z.number().int().min(0).max(8000),
                durationMs: z.number().int().positive().max(8000),
              })
              .strict()
              .optional()
              .describe(
                'Editor overdub only. Supply all lines in a shot, in order. Replaces original shot audio in the editor export. No face animation.',
              ),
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
            elevenLabsVoiceId: z
              .string()
              .trim()
              .min(1)
              .max(64)
              .optional()
              .describe(
                'Require this person’s lines to use original Library recordings from this ElevenLabs BYOK voice. Editor overdub only.',
              ),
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
    portraitExport: z
      .boolean()
      .optional()
      .describe(
        'Also export the editable 16:9 cut as a centered 9:16 crop. Requires portrait references on every shot. Face bounds are checked at sampled frames.',
      ),
    editableProject: z
      .boolean()
      .optional()
      .describe(
        'Also open the pinned shots as an editable timeline with shot-level script captions and queue an MP4 export. Poll video_editor.export_status with editor.projectId and editor.jobId.',
      ),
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
  .superRefine(({ shots, model, editableProject, portraitExport, aspectRatio }, ctx) => {
    if (
      portraitExport &&
      (!editableProject || aspectRatio !== '16:9' || shots.some((s) => !s.identities.length))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['portraitExport'],
        message: 'Use an editable 16:9 scene with portrait identities in every shot.',
      });
    }
    const duration = shots.reduce((sum, shot) => sum + Math.round(shot.durationSec * 10), 0);
    if (duration < 150 || duration > 300)
      ctx.addIssue({
        code: 'custom',
        path: ['shots'],
        message: 'The edited scene must run from 15 to 30 seconds.',
      });
    if (new Set(shots.map(({ id }) => id)).size !== shots.length)
      ctx.addIssue({ code: 'custom', path: ['shots'], message: 'Each shot id must be unique.' });
    const speakers = new Map<string, string>();
    const voices = new Map<string, string>();
    for (const [index, shot] of shots.entries()) {
      for (const [i, identity] of shot.identities.entries()) {
        const voice = identity.elevenLabsVoiceId;
        if (!voice) continue;
        const name = identity.name.toLowerCase();
        if (
          !editableProject ||
          (voices.has(name) ? voices.get(name) !== voice : [...voices.values()].includes(voice))
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['shots', index, 'identities', i, 'elevenLabsVoiceId'],
            message:
              'Voice binding requires an editable project and a distinct, stable voice per person.',
          });
        }
        voices.set(name, voice);
      }
    }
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
      if (shot.dialogue.some((turn) => turn.recording || voices.has(turn.speaker.toLowerCase()))) {
        let end = 0;
        for (const [turn, { recording, speaker }] of shot.dialogue.entries()) {
          if (
            !editableProject ||
            !recording ||
            recording.offsetMs < end ||
            recording.offsetMs + recording.durationMs > Math.round(shot.durationSec * 1000)
          ) {
            ctx.addIssue({
              code: 'custom',
              path: ['shots', index, 'dialogue', turn, 'recording'],
              message:
                'Overdubs require editableProject and ordered, non-overlapping recordings for every line within the shot.',
            });
            break;
          }
          const { sha256, versionId } = recording.audio;
          const name = speaker.toLowerCase();
          for (const key of [sha256, versionId.toLowerCase()]) {
            if (speakers.has(key) && speakers.get(key) !== name) {
              ctx.addIssue({
                code: 'custom',
                path: ['shots', index, 'dialogue', turn, 'recording', 'audio'],
                message: 'One recording cannot represent multiple speakers.',
              });
              break;
            }
            speakers.set(key, name);
          }
          end = recording.offsetMs + recording.durationMs;
        }
      }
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
    portraitCrop: z
      .object({
        status: z.enum(['passed', 'failed', 'unscored']),
        left: z.number().nullable(),
        right: z.number().nullable(),
      })
      .strict()
      .optional(),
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
    editor: z
      .object({
        projectId: z.string().uuid(),
        revision: z.number().int().nonnegative(),
        fingerprint: z.string().min(1),
        jobId: z.string().min(1),
        state: z.enum(['queued', 'running', 'completed', 'failed']),
        editorPath: z.string().min(1),
        portrait: z
          .union([
            z
              .object({
                jobId: z.string().min(1),
                state: z.enum(['queued', 'running', 'completed', 'failed']),
              })
              .strict(),
            z.object({ state: z.literal('submission_failed') }).strict(),
          ])
          .optional(),
        overdubbedShotIds: z.array(z.string()).optional(),
      })
      .strict()
      .optional(),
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

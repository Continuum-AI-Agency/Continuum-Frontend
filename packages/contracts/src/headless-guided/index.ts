import { z } from 'zod';
import { cutLayoutSchema, cutPacingSchema } from '../headless-content/cutEdit';
import { headlessGrammarSchema, headlessVariationAxisSchema } from '../headless-content/index';
import { reelTemplateIdSchema } from '../reels/templates';

/**
 * How an agent (Jaina, the Organic agent) GUIDES the product's headless director instead of
 * authoring every shot: ids and choices only. Every fact the director writes from (the offer,
 * the hook, prices, the persona's numbers, an Element's spec) comes from the product's own data;
 * the agent picks which of them, how many, and in what language.
 *
 * Model-facing, so FLAT: no unions (Gemini answers a union with `{}`) and no numeric enums (one
 * poisons the whole declaration). The deliverable comes first and the one free-text field last.
 */

/** Per format, per call. ponytail: bounds the tool's wall-clock (one director run per item);
 *  raise it with a fire-and-forget hand-off when an agent needs more in one call. */
export const HEADLESS_GUIDED_MAX_PER_FORMAT = 2;

const ids = (what: string) =>
  z.array(z.string().uuid()).max(4).optional().describe(`${what} Ids from view=guidance only.`);

export const headlessGuidanceSchema = z
  .object({
    reels: z
      .number()
      .int()
      .min(0)
      .max(HEADLESS_GUIDED_MAX_PER_FORMAT)
      .describe('How many vertical reels to make.'),
    stills: z
      .number()
      .int()
      .min(0)
      .max(HEADLESS_GUIDED_MAX_PER_FORMAT)
      .describe('How many still sets (a static or a small carousel) to make.'),
    language: z
      .string()
      .regex(/^[a-z]{2}$/)
      .describe('ISO 639-1 code every spoken and written word is in: "es", "en".'),
    portfolioId: z
      .string()
      .uuid()
      .optional()
      .describe('Paid: the Optimizer portfolio whose audience and winning ads ground the work.'),
    recommendationId: z
      .string()
      .uuid()
      .optional()
      .describe("Paid: an Optimizer recommendation; the work sells that recommendation's offer."),
    persona: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .optional()
      .describe('Who the creative speaks to: a persona id listed by view=guidance.'),
    gender: z
      .enum(['female', 'male'])
      .optional()
      .describe(
        'Casting constraint: the gender everyone cast shares (the approved actresses → female). Personas are derived within it.',
      ),
    angleIds: z
      .array(z.string().trim().min(1).max(200))
      .max(4)
      .optional()
      .describe('The winning angles to sell on: angle ids listed by view=guidance.'),
    characterElementIds: ids(
      'The identity lock: approved people the director casts from, and only from; each reel is one of them, the same person in every shot.',
    ),
    sceneElementIds: ids('Approved places to shoot in.'),
    productElementIds: ids(
      'The product lock: approved products every reel and still shows, the same product in every shot it appears in.',
    ),
    referenceAssetIds: z
      .array(
        z
          .object({
            assetId: z.string().uuid(),
            role: z.enum(['product', 'scene', 'style', 'pose']),
          })
          .strict(),
      )
      .max(2)
      .optional()
      .describe(
        'Library image assets to use as visual references; role says what each image controls.',
      ),
    unsplashPhotos: z
      .array(
        z
          .object({
            photoId: z.string().trim().min(1).max(100),
            role: z.enum(['scene', 'style', 'pose']),
          })
          .strict(),
      )
      .max(2)
      .optional()
      .describe(
        'Optional Unsplash photo ids selected from unsplash_search; source photos guide the scene, style or pose only.',
      ),
    grammar: headlessGrammarSchema
      .optional()
      .describe(
        "Every reel's story shape: a concept id from view=guidance concepts (offer-direct, the default, is the offer in the hook). With vary=grammar, the concept to move the base to.",
      ),
    baseRecommendationId: z
      .string()
      .uuid()
      .optional()
      .describe(
        "Paid: double down on this winning recommendation's creative, changing one thing (vary). Give at most one base.",
      ),
    baseRunId: z
      .string()
      .uuid()
      .optional()
      .describe('An accepted headless output to double down on: its run id, with baseOutputId.'),
    baseOutputId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('The accepted output id inside baseRunId.'),
    vary: headlessVariationAxisSchema
      .optional()
      .describe(
        "The ONE thing each variant changes against its base (hook, face, location, grammar or effect). The base is baseRecommendationId, baseRunId+baseOutputId, or else the one winning angle in angleIds. With a base and no vary, the ad's own numbers pick it.",
      ),
    effectId: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(40)
      .optional()
      .describe(
        "An effect over the footage, never the type (view=guidance effects, or the brand's approved styles). With vary=effect and a base, the effect to re-style the base's own takes in, at no generation cost.",
      ),
    templateId: reelTemplateIdSchema
      .optional()
      .describe(
        "The reel's type and motion template (view=guidance templates); absent, the director picks.",
      ),
    stillLayout: z
      .string()
      .max(40)
      .optional()
      .describe("A still's layout family (view=guidance layouts); absent, the director picks."),
    pacing: z
      .enum(['none', ...cutPacingSchema.options])
      .optional()
      .describe(
        "Locks the reel's edit (view=guidance edits). none: spoken beats only. steady, build, stutter or drop-hit: a fast-cut montage of silent action shots cut on the beat of a music bed between the spoken hook and the spoken CTA; build runs 1 s cuts down to 0.05 s into the drop. Absent, the director picks.",
      ),
    layout: cutLayoutSchema
      .optional()
      .describe(
        'Locks how the montage draws its cuts (view=guidance edits). cut: each fills the frame. collage: each snaps in as a tile in its own section of one canvas and stays, the photo-wall open of an event recap. collage with no pacing locks build. Absent, cut.',
      ),
    conceptVariantId: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(40)
      .optional()
      .describe(
        "A brand's approved concept variant (view=guidance); its base concept is the grammar.",
      ),
    motionOverlay: z
      .boolean()
      .optional()
      .describe(
        'Locks an editable motion overlay: the reel\'s CTA, type cards, burst words and display words are drawn as motion a later spoken change ("stagger the CTA") re-composes at no cost. Absent, the type is burned in.',
      ),
    referenceUrl: z
      .url()
      .max(500)
      .optional()
      .describe(
        'A reference reel (an Instagram reel or a video link): its tempo, its average shot length and a few of its frames guide the edit and the shots. Its footage, people, audio and text are never used.',
      ),
    music: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .optional()
      .describe(
        "What a montage reel's music bed sounds like: genre, instruments, energy. Its tempo is the reference's when one is given.",
      ),
    cta: z
      .string()
      .trim()
      .min(1)
      .max(24)
      .optional()
      .describe(
        'The closing call to action in the brief\'s own words, at most 24 characters (e.g. "Shop the jacket"). Absent, it comes from the brand\'s winning copy.',
      ),
    withoutCta: z
      .boolean()
      .optional()
      .describe('true: the reel ends with no call to action (it wins over cta).'),
    storyboard: z
      .array(
        z
          .object({
            place: z
              .string()
              .trim()
              .min(1)
              .max(200)
              .describe(
                'Where, written to be seen: the light, the time of day, the weather, the scale ("a salt flat at blue hour under a vast sky").',
              ),
            action: z.string().trim().min(1).max(200).describe('What the shot shows happening.'),
            camera: z
              .string()
              .trim()
              .max(120)
              .optional()
              .describe('The framing and move ("drone push over the ridge", "waist-up orbit").'),
          })
          .strict(),
      )
      .min(2)
      .max(24)
      .optional()
      .describe(
        "Your own shot list for a montage concept (lookbook): one shot per entry, in order, at most 8 distinct places. Absent, the director writes it (a reference reel's keyframes, shot for shot, when there is one); with a reference reel, the reel keeps only its tempo.",
      ),
    reviewStoryboard: z
      .boolean()
      .optional()
      .describe(
        'true: stop at the storyboard. Each reel is directed and only its opening stills are made (512px for a lookbook), returned as a contact sheet and a shot list with a storyboardId; no video. Reels only.',
      ),
    storyboardId: z
      .string()
      .regex(/^[a-f0-9]{16}$/)
      .optional()
      .describe(
        'Make a reviewed storyboard exactly as it was shown, on its own stills: every other field is ignored. Change it instead by calling again with reviewStoryboard and an edited storyboard.',
      ),
    direction: z
      .string()
      .trim()
      .max(400)
      .optional()
      .describe(
        'Optional steer on emphasis or tone, at most 400 characters. Never copy, a claim, a price or an offer: those come from the data.',
      ),
  })
  .strict();
export type HeadlessGuidance = z.infer<typeof headlessGuidanceSchema>;

/** The Organic agent guides from its own organic data; it has no Optimizer portfolio. */
export const organicHeadlessGuidanceSchema = headlessGuidanceSchema.omit({
  portfolioId: true,
  recommendationId: true,
  baseRecommendationId: true,
});

import { z } from 'zod';
import { mediaAssetSchema } from '../media/asset';
import { fontLicenceScopeSchema } from '../media/fonts';
import {
  templateRevisionPinSchema,
  templateRevisionRefSchema,
} from '../media/template-revision-pin';
import { apiRenderFitReportSchema, pixelBoxSchema, slotPlacementSchema } from './api-render-fit';
import { apiRenderJudgeSchema } from './api-render-judge';
import { microOutputTimingSchema } from './delivery-timing';
import { forgeImportMappingSchema } from './forge-render-imports';
import { renderTraceSegmentSchema, renderTraceSummarySchema } from './render-trace';

export const API_RENDER_TEMPLATES_ROUTE = '/api/ai-studio/renders/templates';
export const API_RENDER_PREFLIGHT_ROUTE = '/api/ai-studio/renders/preflight';
export const API_RENDER_JOBS_ROUTE = '/api/ai-studio/renders/jobs';
/** Opt-in for audit fields that older strict job clients cannot read. */
export const API_RENDER_FONT_OVERRIDE_PROFILE = 'render-font-override-v1';
export const API_RENDER_ADVISORIES_PROFILE = 'render-advisories-v1';
/** Each job output's `outputId`. Implies the advisories fields; strict clients without it get neither key. */
export const API_RENDER_OUTPUT_IDENTITY_PROFILE = 'render-output-identity-v1';
/** Partial batches: per-record status and blocks, and readiness that counts blocked rows. */
export const API_RENDER_ADVISORIES_V2_PROFILE = 'render-advisories-v2';
/** The response profiles, lowest first: each one includes everything below it. */
export const API_RENDER_PROFILES = [
  'legacy',
  'font-override-v1',
  'advisories-v1',
  'advisories-v2',
] as const;
export type ApiRenderProfile = (typeof API_RENDER_PROFILES)[number];
/** Which profile an Accept header asks for — the highest it names; none, or garbage, is legacy. */
export function renderProfileOf(accept: string | undefined): ApiRenderProfile {
  if (accept?.includes(API_RENDER_ADVISORIES_V2_PROFILE)) return 'advisories-v2';
  if (accept?.includes(API_RENDER_ADVISORIES_PROFILE)) return 'advisories-v1';
  if (accept?.includes(API_RENDER_FONT_OVERRIDE_PROFILE)) return 'font-override-v1';
  return 'legacy';
}
/** Whether a client on `profile` reads what `floor` added: v2 reads v1's fields, v1 font-override's. */
export const renderProfileIncludes = (profile: ApiRenderProfile, floor: ApiRenderProfile) =>
  API_RENDER_PROFILES.indexOf(profile) >= API_RENDER_PROFILES.indexOf(floor);
export const API_RENDER_MASTER_DOWNLOADS_ROUTE = '/api/ai-studio/renders/master-downloads';
export const apiRenderMasterDownloadRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    outputId: z.string().min(1),
    format: z.enum(['mov', 'mxf']),
    remaster: z.boolean().optional(),
  })
  .strict()
  .refine((request) => request.remaster !== true || request.format === 'mxf', {
    message: 'Remaster is available for MXF only',
    path: ['remaster'],
  });
export type ApiRenderMasterDownloadRequest = z.infer<typeof apiRenderMasterDownloadRequestSchema>;
export const apiRenderMasterDownloadResponseSchema = z.object({ path: z.string().startsWith('/') });
export type ApiRenderMasterDownloadResponse = z.infer<typeof apiRenderMasterDownloadResponseSchema>;
export const apiRenderMasterDownloadStatusSchema = z.object({
  status: z.enum(['processing', 'ready', 'failed']),
});
export const apiRenderFieldOrderSchema = z.enum(['progressive', 'tt', 'bb', 'tb', 'bt', 'unknown']);
/** Measured file facts; null means the probe could not establish that fact. */
export const apiRenderFileSpecsSchema = z.object({
  outputId: z.string().min(1),
  status: z.enum(['measured', 'unavailable']),
  video: z
    .object({
      codec: z.string().nullable(),
      profile: z.string().nullable(),
      frameRate: z.number().positive().nullable(),
      frameRateRational: z.string().nullable(),
      bitDepth: z.number().int().positive().nullable(),
      fieldOrder: apiRenderFieldOrderSchema.nullable().optional(),
    })
    .nullable(),
  audioStreams: z
    .array(
      z.object({
        index: z.number().int().nonnegative(),
        codec: z.string().nullable(),
        channels: z.number().int().positive().nullable(),
        sampleRate: z.number().int().positive().nullable(),
        bitDepth: z.number().int().positive().nullable(),
      }),
    )
    .nullable(),
  probedAt: z.string().datetime().nullable(),
});
export type ApiRenderFileSpecs = z.infer<typeof apiRenderFileSpecsSchema>;

export const apiRenderFileSpecsRoute = (jobId: string, outputId: string) =>
  `${API_RENDER_JOBS_ROUTE}/${encodeURIComponent(jobId)}/outputs/${encodeURIComponent(outputId)}/specs`;

export const API_RENDER_INPUT_SETS_ROUTE = '/api/ai-studio/renders/input-sets';
export const API_RENDER_BATCH_PREFLIGHT_ROUTE = '/api/ai-studio/renders/batch-preflight';
export const API_RENDER_BATCHES_ROUTE = '/api/ai-studio/renders/batches';
export const API_RENDER_ENVIRONMENTS_ROUTE = '/api/ai-studio/renders/environments';
export const API_RENDER_DESTINATIONS_ROUTE = '/api/ai-studio/renders/destinations';
export const API_RENDER_SLACK_CHANNELS_ROUTE = '/api/ai-studio/renders/destinations/slack-channels';

/** One room, by id — the path a retire addresses. */
export const apiRenderDestinationRoute = (destinationId: string) =>
  `${API_RENDER_DESTINATIONS_ROUTE}/${destinationId}`;

/** Mints a share link for one batch. Signed-in brand members only. */
export const apiRenderBatchShareRoute = (batchId: string) =>
  `${API_RENDER_BATCHES_ROUTE}/${batchId}/share`;

/**
 * Mints a zip link for a whole render set: each row's newest finished render plus a manifest, so
 * a batch that retried failed rows folds into the one it retried. Signed-in brand members only.
 */
export const apiRenderSetZipShareRoute = (renderSetId: string) =>
  `/api/ai-studio/renders/sets/${renderSetId}/zip-share`;

export const API_RENDER_SHARED_ROUTE = '/api/ai-studio/renders/shared';

/**
 * The public zip of one batch. The token is the only credential; the file name rides in the
 * path so the link reads as what it downloads. The token is a query value, not a path segment:
 * the router refuses path params over 100 characters and a signed token is about twice that.
 */
export const apiRenderSharedZipPath = (token: string, fileName: string) =>
  `${API_RENDER_SHARED_ROUTE}/${encodeURIComponent(fileName)}?token=${encodeURIComponent(token)}`;

/**
 * A caller-facing variable name. Physical `f_<hash>` renderer field names are private
 * and must never cross this boundary in either direction.
 */
export const apiRenderVariableKeySchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/)
  .refine((key) => !/^f_[a-z0-9]+$/i.test(key), {
    message: 'Physical renderer field names are private',
  });

/**
 * The one variable key both sides agree on without negotiating it. A template that
 * declares it is asking for the BRAND's mark, so Continuum fills it and the caller
 * may not.
 *
 * Reserved rather than merely defaulted: a caller-supplied value would render some
 * other brand's logo under this brand's binding, and silently overriding one would
 * render something the caller never asked for. Refuse — the same discipline as
 * `brand_id` vs `delivery.brand_id`, which agree or fail rather than taking a
 * precedence rule.
 *
 * The handshake is the template field's TITLE: template-forge names it so that
 * `publicVariableKey()` normalises to exactly this string.
 */
export const WATERMARK_LOGO_VARIABLE_KEY = 'watermark_logo';

/**
 * The product-centric role vocabulary, byte-identical to RENDER_REGISTRY_CONTRACT.md §7 and to
 * the fleet's own two copies (`nocobase-plugin-template-forge/src/server/slotRoles.ts`,
 * `render-request-contract/src/productRecord.js`). A role is what a slot MEANS, independent of
 * what the designer called the layer — it is what lets one brand's product record fill any
 * template without either side knowing the other's field names.
 *
 * Copied rather than imported because the authority lives in another repo on the fleet. A
 * closed enum on this side is the point: a role the fleet invents and this build does not know
 * should fail loudly here, not render as an unlabelled group.
 */
export const apiRenderSlotRoleSchema = z.enum([
  'sku',
  'external_id',
  'name',
  'description',
  'quantity',
  'price',
  'currency',
  'old_price',
  'discount_percent',
  'promo_start',
  'promo_end',
  'promo_dates',
  'product_image',
  'brand_logo',
  'background_image',
  'background_color',
  'legal_text',
  'color_primary',
  'color_secondary',
  'color_accent',
  'color_text',
  'cta_text',
  'landing_url',
]);
export type ApiRenderSlotRole = z.infer<typeof apiRenderSlotRoleSchema>;

export const apiRenderVariableKindSchema = z.enum([
  'text',
  'number',
  'boolean',
  'image',
  'video',
  'enum',
  // A colour is its own kind, not a string that happens to look like one.
  //
  // The forge has always emitted it — `KIND_BY_AE_TYPE` maps AE's `color` aeType straight to
  // `color`, and the render contract types it `^#?[0-9A-Fa-f]{6}$` — but this enum had no member
  // for it, so every `color_primary` / `background_color` slot arrived as `text` and rendered as
  // a free-text input. A person then types `magenta` into it, which is one of the six pre-render
  // row guards (`invalid_color`) and a real 2026-09-05 live failure.
  'color',
]);
export type ApiRenderVariableKind = z.infer<typeof apiRenderVariableKindSchema>;

/**
 * A durable Library coordinate for a media variable.
 *
 * `versionId` is OPTIONAL because a caller frequently holds an asset id without the
 * exact version: a node stamped by a producer that only carried the asset id, a
 * Library asset whose `head_version_id` was never materialized, or a slot filled
 * straight from the Library picker. Refusing those made the canvas say "needs a
 * Library asset" about an asset that was already in the Library.
 *
 * Omitting it is not a loosening of the version pin. Preflight resolves the head
 * version server-side and freezes the exact `{assetId, versionId}` into the signed
 * confirmation, so a render is still reproducible against one immutable version —
 * the same way the reserved `watermark_logo` pin has always been resolved.
 */
export const pinnedRenderAssetSchema = z
  .object({
    assetId: z.string().uuid(),
    versionId: z.string().uuid().optional(),
  })
  .strict();
export type PinnedRenderAsset = z.infer<typeof pinnedRenderAssetSchema>;

/**
 * The read side of a pin, and of every other value a caller reads and later SENDS BACK (a row's
 * overrides, its encode block, its delivery): unknown keys are kept rather than dropped, so a
 * value from a newer server survives a save untouched instead of losing what this build cannot
 * name. The request schemas stay strict, so the save itself still refuses what it cannot honour.
 */
export const pinnedRenderAssetResponseSchema = pinnedRenderAssetSchema.passthrough();

export const apiRenderVariableSchema = z.object({
  key: apiRenderVariableKeySchema,
  label: z.string().min(1),
  kind: apiRenderVariableKindSchema,
  required: z.boolean(),
  multiple: z.boolean().default(false),
  accept: z.array(z.string().min(1)).default([]),
  options: z.array(z.string()).default([]),
  description: z.string().nullable().default(null),
  // The server fills this one: do not send it, and do not render an input for it.
  // Distinct from `required`, which says a value must reach the renderer — a
  // reserved variable is both required AND caller-forbidden, so a client that keys
  // off `required` alone will either refuse to render or offer the wrong control.
  // Defaulted so a server too old to emit it stays contract-valid.
  reserved: z.boolean().default(false),

  // --- Template Forge facts -------------------------------------------------
  //
  // Every field below is OPTIONAL and DEFAULTED, and none of them enter `contractHash`. The
  // hash is built from a separate list in the backend's adapter, so a server that starts
  // emitting these does not 409 a single saved input set or in-flight confirmation. That is
  // deliberate: they describe a variable, they do not change what it accepts.
  //
  // They are absent entirely on the legacy-reflection arm, which knows a field's type and
  // nothing about what it means.

  /** What this slot MEANS. Null when nobody has assigned a role. */
  role: apiRenderSlotRoleSchema.nullable().default(null),
  /** Who said so. `declared` is the operator's contract, `human` outranks `agent`. */
  roleSource: z.enum(['declared', 'agent', 'human']).nullable().default(null),
  /**
   * The designer's own composed length in the tightest comp — NOT a limit After Effects
   * enforces. It is the only honest budget available without a render, and the number a
   * field can show a live count against.
   */
  charBudget: z.number().int().nonnegative().nullable().default(null),
  /** Which delivery comps carry this slot. One slot in seven ratios is one slot. */
  comps: z.array(z.string()).default([]),
  /** Exact parsed AEP slot behind this field, or null when the parse did not expose one. */
  sourceSlotKey: z.string().nullable().default(null),
  /** Layer identity is stronger than the legacy name fallback. */
  sourceMatch: z.enum(['layer_id', 'name']).nullable().default(null),
  /** The designer's own value, when the parse read one. Useful as a placeholder. */
  sample: z.string().nullable().default(null),
  /** Where this slot lands, so a picked asset can be placed before a render is spent. */
  placement: slotPlacementSchema.nullable().default(null),
  /**
   * A video slot's clip, in the clip's own seconds: the template plays `fromSec..toSec` of
   * whatever is picked (across every ratio), and shows it for `playsSec` at most. A render
   * keeps the layer's timing and swaps only the clip, so a clip shorter than `toSec` runs out
   * and the layer is empty for the rest. Null when unparsed, not a video, or time-remapped.
   */
  clip: z
    .object({ fromSec: z.number(), toSec: z.number(), playsSec: z.number() })
    .nullable()
    .default(null),
  /**
   * Whether a form asks for this field. False: the template carries it but it is switched off
   * (a design import publishes every layer and switches on only text and smart objects), and a
   * render that does not supply it uses `fallback` — what the file itself says.
   */
  exposed: z.boolean().default(true),
  /** The value a switched-off field renders with: the authored copy, the layer's own picture
   * URL, the file's own visibility. Null when the field is on, or nothing was authored. */
  fallback: z.union([z.string(), z.number(), z.boolean()]).nullable().default(null),
  /**
   * The brand's own default (Template → Variables → Default): what a render uses when a row
   * leaves the field empty. Null when none was saved.
   */
  defaultValue: z
    .union([z.string(), z.number(), z.boolean(), pinnedRenderAssetResponseSchema])
    .nullable()
    .default(null),
  /**
   * A linked field: its value is another field's — whole (`line` null: a fill and its outline
   * copy), or one line of it (a two-line headline set on two layers). Never asked for
   * (`exposed` is false); the server fills it from `key` on every render and preview.
   */
  derivedFrom: z
    .object({ key: apiRenderVariableKeySchema, line: z.number().int().min(2).nullable() })
    .nullable()
    .default(null),
});
export type ApiRenderVariable = z.infer<typeof apiRenderVariableSchema>;

/**
 * A linked-field problem. `overridable` marks the one a person may render through on purpose —
 * a split headline with the wrong number of lines (`acceptLinkedLineMismatch`). A link the
 * template itself gets wrong is never overridable.
 */
export type LinkedValueProblem = { key: string; message: string; overridable?: true };

/**
 * Fill every linked field from its source, exactly as the render will: a line split first (the
 * source keeps line 1, each linked line field its own), then whole-value copies of what each
 * source now shows. A source that must split into N lines and does not is a problem naming the
 * fields — never a guessed split, a dropped word, or a line silently left empty.
 *
 * `lenientLineCount` is the explicit override of that one problem: extra lines join onto the
 * last layer (with a space — a layer is one line), and lines the text does not have render empty.
 */
export function expandLinkedValues<V>(
  variables: ReadonlyArray<Pick<ApiRenderVariable, 'key' | 'label' | 'derivedFrom'>>,
  values: Readonly<Record<string, V>>,
  options: { lenientLineCount?: boolean } = {},
): { values: Record<string, V | string>; problems: LinkedValueProblem[] } {
  const expanded: Record<string, V | string> = { ...values };
  const problems: LinkedValueProblem[] = [];
  const byKey = new Map(variables.map((variable) => [variable.key, variable]));
  const linesBySource = new Map<string, Array<{ key: string; label: string; line: number }>>();
  const copies: Array<{ key: string; from: string }> = [];
  for (const variable of variables) {
    const from = variable.derivedFrom;
    if (!from) continue;
    const source = byKey.get(from.key);
    if (!source || source.derivedFrom || from.key === variable.key) {
      problems.push({
        key: variable.key,
        message: `${variable.label} is linked to a field that cannot fill it.`,
      });
    } else if (from.line === null) {
      copies.push({ key: variable.key, from: from.key });
    } else {
      const lines = linesBySource.get(from.key) ?? [];
      lines.push({ key: variable.key, label: variable.label, line: from.line });
      linesBySource.set(from.key, lines);
    }
  }
  for (const [sourceKey, fields] of linesBySource) {
    const sourceLabel = byKey.get(sourceKey)?.label ?? sourceKey;
    const ordered = [...fields].sort((a, b) => a.line - b.line);
    if (ordered.some((field, index) => field.line !== index + 2)) {
      problems.push({
        key: sourceKey,
        message: `${sourceLabel}'s linked lines must run 2, 3, … with none repeated or skipped.`,
      });
      continue;
    }
    const text = values[sourceKey];
    if (typeof text !== 'string') continue;
    const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
    const wanted = ordered.length + 1;
    if (lines.length !== wanted && !options.lenientLineCount) {
      problems.push({
        key: sourceKey,
        message:
          `${sourceLabel} needs ${wanted} lines — one for itself and one each for ` +
          `${ordered.map((field) => field.label).join(', ')} — and has ${lines.length}.`,
        overridable: true,
      });
      continue;
    }
    if (lines.length > wanted)
      lines.splice(wanted - 1, Infinity, lines.slice(wanted - 1).join(' '));
    while (lines.length < wanted) lines.push('');
    expanded[sourceKey] = lines[0];
    for (const field of ordered) expanded[field.key] = lines[field.line - 1];
  }
  for (const copy of copies) {
    if (expanded[copy.from] !== undefined) expanded[copy.key] = expanded[copy.from];
  }
  return { values: expanded, problems };
}

/**
 * What a render fills each field with, in order: the row's own value; else the brand's saved
 * default; else — `fallback` on, for a field no form asks for — what the file itself says; then
 * every linked field from its source. The one resolution render, preview and the grid share, so a
 * default or a link can never show one thing and render another.
 */
export function effectiveRenderValues(
  variables: ReadonlyArray<
    Pick<
      ApiRenderVariable,
      'key' | 'label' | 'derivedFrom' | 'defaultValue' | 'exposed' | 'fallback'
    >
  >,
  values: Readonly<Record<string, ApiRenderInputValue>>,
  options: { fallback: boolean; lenientLineCount?: boolean } = { fallback: false },
): {
  values: Record<string, ApiRenderInputValue>;
  problems: LinkedValueProblem[];
} {
  const filled: Record<string, ApiRenderInputValue> = { ...values };
  for (const variable of variables) {
    if (filled[variable.key] !== undefined) continue;
    if (variable.defaultValue !== null && variable.defaultValue !== undefined)
      filled[variable.key] = variable.defaultValue;
    else if (options.fallback && variable.exposed === false && variable.fallback !== null)
      filled[variable.key] = variable.fallback;
  }
  return expandLinkedValues(variables, filled, { lenientLineCount: options.lenientLineCount });
}

/**
 * How a video slot's clip requirement reads — the one wording every surface uses.
 *
 * `toSec` is a REQUIREMENT, not a duration: a clip shorter than it runs out before the layer
 * does. Shown bare it reads as "this is 12 seconds long", which is how the template editor came
 * to display a worse number than the render grid it feeds. The `\u2265` is what makes it a demand.
 *
 * Lives beside `clip` rather than beside `clipOfSlot`, so the field and its wording are mirrored
 * into the Frontend's vendored contracts copy together and cannot deploy out of step.
 *
 * `chip` is sized for a 3.5rem column; `detail` is the sentence for its title.
 */
export function clipRequirement(
  clip: ApiRenderVariable['clip'] | undefined,
): { chip: string; detail: string } | null {
  if (!clip) return null;
  const sec = (value: number) => `${value.toFixed(1)}s`;
  return {
    chip: `\u2265${sec(clip.toSec)}`,
    detail:
      `Plays ${sec(clip.fromSec)}\u2013${sec(clip.toSec)} of the clip, on screen up to ` +
      `${sec(clip.playsSec)}. A shorter clip runs out and leaves the layer empty.`,
  };
}

export const apiRenderTemplateSummarySchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  /**
   * Which of the brand's bindings this template lives in — HALF OF ITS IDENTITY.
   *
   * Template keys are per sub-app, not global: `Continuum_app` 133 is StarCraft's promo and
   * `Parsed_app` 133 is another client's product template. A merged list that keyed on `key`
   * alone would collapse them into one row, and whichever won would render the other brand's
   * comp. So every read that follows a template — contract, preflight, job — carries the pair,
   * and no request ever needs a person to name a workspace.
   */
  bindingId: z.string().uuid(),
  /** The binding's sub-app. A label for operators; never a thing a person picks. */
  environment: z.string().min(1),
  contractVersion: z.string().min(1),
  contractHash: z.string().min(1),
  contractSource: z.enum(['template_forge', 'legacy_reflection']),
  outputKinds: z.array(z.enum(['image', 'video'])).min(1),
  variableCount: z.number().int().nonnegative(),
  previewUrl: z.string().url().nullable(),
  updatedAt: z.string().nullable(),

  // --- Template Forge facts, all optional and none of them hashed -------------
  /** Ratio labels the source ships, e.g. ['1:1','4:5','9:16']. Empty on the legacy arm. */
  ratios: z.array(z.string()).default([]),
  /** The Library asset this template was promoted from, when the join resolves. */
  sourceAssetId: z.string().uuid().nullable().default(null),
  /**
   * How many faces this template needs that the brand does NOT hold. Null means nobody has
   * checked — which is a different thing from zero, and a card that showed them the same
   * would report an unread template as ready.
   */
  fontsMissing: z.number().int().nonnegative().nullable().default(null),
  /**
   * How many of this template's parsed slots actually met a public variable.
   *
   * The join is by slug, so a designer renaming a layer does not break loudly — the variable
   * arrives with `role: null` and `charBudget: null` and renders a naked field that looks
   * exactly like a template with nothing to say about it. Counting the join is what turns that
   * silence into a number a bench can fail on, and `unmatched` names the slots that were
   * parsed and then dropped on the floor.
   *
   * Null means the enrichment never ran (legacy reflection, or no parse), which is not the
   * same as a template whose every slot matched.
   */
  slotJoin: z
    .object({
      slots: z.number().int().nonnegative(),
      matched: z.number().int().nonnegative(),
      /** Parsed slots that met no variable. */
      unmatched: z.array(z.string()).default([]),
      /**
       * Public variables that met no slot — the OTHER direction, and the one that was missing.
       *
       * Counting only slots reads a perfect 7/7 while variables arrive naked, which is exactly
       * the silence this field was added to break: `color_porcentaje`, `key_color` and the
       * duplicate spellings `ref_descripcion` / `ref_sizes` render as fields with no role, no
       * budget and no sample, and nothing noticed because the join was measured one way.
       */
      unmatchedVariables: z.array(z.string()).default([]),
    })
    .nullable()
    .default(null),
  /**
   * What a person calls this template: the Library asset's title, else a prettified build name
   * (`templateDisplayName`). Null from a server too old to resolve one — fall back to `name`.
   */
  displayName: z.string().nullable().default(null),
  /**
   * How long this template's delivery comps run, and at what rate. A `durationSec` of one frame
   * is a template that delivers STILLS — every template 133 render is a jpeg, and nothing in the
   * Renders tab says so, because a one-frame comp and a fifteen-second one draw the same boxes.
   *
   * Null when nothing has been parsed, which is not the same as a still.
   */
  motion: z
    .object({
      durationSec: z.number().nonnegative(),
      frameRate: z.number().positive().max(240),
    })
    .nullable()
    .default(null),
  /**
   * Listed under its own identity while the fleet could not describe it (a timeout, a 5xx): its
   * contract fields are placeholders, and a preflight is refused until a later read fills them.
   * Absent on every template the fleet described.
   */
  unavailable: z.literal(true).optional(),
});
export type ApiRenderTemplateSummary = z.infer<typeof apiRenderTemplateSummarySchema>;

/**
 * What tells two templates apart once a brand's bindings are merged into one list.
 *
 * A template key is a NocoBase row id, unique only WITHIN a sub-app: `Continuum_app` 133 is one
 * client's promo and `Parsed_app` 133 is another's product card. Anything that identifies a
 * template by key alone silently picks one of them — a Backend de-dupe would drop a real row, and
 * a React key would make the renderer drop the second child without a word, so the person sees
 * one template where they hold two and renders the wrong tenant's comp.
 *
 * One function so the Backend's de-dupe and the Frontend's picker cannot drift on the spelling.
 */
export function templateRefOf(template: { bindingId: string; key: string }): string {
  return `${template.bindingId}:${template.key}`;
}

/**
 * One frame is a still; anything longer is motion. THE rule — `motionLabel`, the gallery's
 * Animated filter, `outputKindsOf` and the encode guard all defer to it, so a template cannot be
 * a video in one place and a still in another.
 */
export function isMotion(durationSec: number, frameRate: number): boolean {
  return Math.round(durationSec * frameRate) > 1;
}

/** `1 frame` for a still, `6.0s · 30 fps` for a video. The pane's whole motion vocabulary. */
export function motionLabel(motion: ApiRenderTemplateSummary['motion']): string | null {
  if (!motion) return null;
  return !isMotion(motion.durationSec, motion.frameRate)
    ? 'Still · 1 frame'
    : `${motion.durationSec.toFixed(1)}s · ${Math.round(motion.frameRate)} fps`;
}

/** A face the template needs, against what the brand actually holds. */
export const apiRenderTemplateFontSchema = z.object({
  family: z.string().min(1),
  layers: z.number().int().nonnegative(),
  held: z.boolean(),
  /** Whose licence the held face is under — the brand's own upload, or a house/vendor face. */
  scope: fontLicenceScopeSchema.optional(),
  /**
   * Present only when a person accepted a face we hold in place of one we do not.
   *
   * It validates the render contract, so it has to admit the same two fields
   * `templateFontStatusSchema` can now produce: without them a read drops the swap and the
   * template reports a face it does not render in.
   */
  via: z.enum(['direct', 'substitute', 'package']).optional(),
  issue: z
    .enum(['ambiguous_package', 'package_inventory_pending', 'exact_face_required'])
    .optional(),
  substitutedBy: z
    .object({
      fontId: z.string().uuid(),
      family: z.string().min(1),
      weight: z.number().optional(),
    })
    .optional(),
});
export type ApiRenderTemplateFont = z.infer<typeof apiRenderTemplateFontSchema>;

// --- Output settings (frame rate, audio, video quality) ---------------------------------------
//
// One shape for the template default, a per-output override and a per-render override. Every
// field is optional; an unset field keeps the fleet's own default. The render fleet re-sanitizes
// by whitelist, so these bounds are an early, readable refusal — not the last line.
// Container rules (pcm and prores are MOV only, crf is MP4 only) need the output's container,
// which this schema does not know; the forge validator and the fleet apply them.

const rationalFps = /^(\d+)\/(\d+)$/;
export const encodeFpsSchema = z.union([
  z.literal('comp'),
  z.string().refine(
    (value) => {
      const match = rationalFps.exec(value);
      if (!match) return false;
      const rate = Number(match[1]) / Number(match[2]);
      return Number(match[2]) > 0 && rate > 0 && rate <= 120;
    },
    { message: 'A frame rate is "comp", "N/D", or a number in (0, 120]' },
  ),
  z.number().gt(0).lte(120),
]);

export const encodeSettingsSchema = z
  .object({
    fps: encodeFpsSchema.optional(),
    audio: z
      .object({
        enabled: z.boolean().optional(),
        layout: z.enum(['stereo', 'broadcast-4x-aes3']).optional(),
        codec: z.enum(['aac', 'pcm_s16le', 'pcm_s24le']).optional(),
        bitrate: z
          .string()
          .regex(/^\d+k$/)
          .refine(
            (value) => Number.parseInt(value, 10) >= 32 && Number.parseInt(value, 10) <= 512,
            {
              message: 'Bitrate is 32k to 512k',
            },
          )
          .optional(),
        sampleRate: z.union([z.literal(44100), z.literal(48000)]).optional(),
        channels: z.number().int().min(1).max(8).optional(),
      })
      .strict()
      .optional(),
    video: z
      .object({
        crf: z.number().int().min(10).max(40).optional(),
        pixFmt: z
          .enum(['yuv420p', 'yuv422p', 'yuv444p', 'yuva444p12le', 'yuv422p10le', 'yuv444p10le'])
          .optional(),
        proresProfile: z.enum(['4444', '4444xq', 'hq', 'standard', 'lt', 'proxy']).optional(),
        mxfProfile: z.enum(['dnxhr-hq', 'xdcam-hd422-1080i5994']).optional(),
      })
      .strict()
      .optional(),
    /**
     * Which files a VIDEO output is delivered as. Unset keeps the one file the template's own
     * encoder makes; `true` adds a container, `false` drops one. The fleet renders the comp once
     * and encodes each requested file from that one intermediate, so a second file is an encode,
     * not a second render. Stills ignore this — the forge validator refuses it on a still comp.
     */
    files: z
      .object({
        mp4: z.boolean().optional(),
        mov: z.boolean().optional(),
        mxf: z.boolean().optional(),
        webm: z.boolean().optional(),
        gif: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type EncodeSettings = z.infer<typeof encodeSettingsSchema>;

/** The template-level block the forge stores: a default plus overrides keyed by COMP NAME. */
export const encodeBlockSchema = z
  .object({
    default: encodeSettingsSchema.optional(),
    outputs: z.record(z.string().min(1), encodeSettingsSchema).optional(),
  })
  .strict();
export type EncodeBlock = z.infer<typeof encodeBlockSchema>;

/**
 * The same block keyed by PUBLIC output id — what a caller reads and sends. Comp names stay
 * server-side beside the physical gate fields; the backend re-keys at the boundary.
 */
export const apiRenderEncodeOverrideSchema = encodeBlockSchema;
export type ApiRenderEncodeOverride = EncodeBlock;

/** Read side of the settings and the block: unknown keys kept at every level (see the pin's). */
const { audio, video, files } = encodeSettingsSchema.shape;
export const encodeSettingsResponseSchema = encodeSettingsSchema
  .extend({
    audio: audio.unwrap().passthrough().optional(),
    video: video.unwrap().passthrough().optional(),
    files: files.unwrap().passthrough().optional(),
  })
  .passthrough();
export const encodeBlockResponseSchema = z
  .object({
    default: encodeSettingsResponseSchema.optional(),
    outputs: z.record(z.string().min(1), encodeSettingsResponseSchema).optional(),
  })
  .passthrough();

/** Every settable leaf, as a dotted path. The one list the merge, the UI and a clear agree on. */
export const ENCODE_SETTING_KEYS = [
  'fps',
  'audio.enabled',
  'audio.layout',
  'audio.codec',
  'audio.bitrate',
  'audio.sampleRate',
  'audio.channels',
  'video.crf',
  'video.pixFmt',
  'video.proresProfile',
  'video.mxfProfile',
  'files.mp4',
  'files.mov',
  'files.mxf',
  'files.webm',
  'files.gif',
] as const;
export type EncodeSettingKey = (typeof ENCODE_SETTING_KEYS)[number];
export type FlatEncodeSettings = Partial<Record<EncodeSettingKey, string | number | boolean>>;

export function flattenEncodeSettings(
  settings: EncodeSettings | null | undefined,
): FlatEncodeSettings {
  const flat: FlatEncodeSettings = {};
  for (const key of ENCODE_SETTING_KEYS) {
    const [group, leaf] = key.split('.') as [string, string | undefined];
    const node = (settings as Record<string, unknown> | null | undefined)?.[group];
    const value = leaf === undefined ? node : (node as Record<string, unknown> | undefined)?.[leaf];
    if (value !== undefined) flat[key] = value as string | number | boolean;
  }
  return flat;
}

/** `undefined` when nothing is set, so an empty result is omitted rather than sent as `{}`. */
export function unflattenEncodeSettings(flat: FlatEncodeSettings): EncodeSettings | undefined {
  const settings: Record<string, unknown> = {};
  for (const key of ENCODE_SETTING_KEYS) {
    if (flat[key] === undefined) continue;
    const [group, leaf] = key.split('.') as [string, string | undefined];
    if (leaf === undefined) settings[group] = flat[key];
    else settings[group] = { ...(settings[group] as object | undefined), [leaf]: flat[key] };
  }
  return Object.keys(settings).length ? (settings as EncodeSettings) : undefined;
}

/** Later layers win per leaf — `audio` and `video` merge key by key, never wholesale. */
export const mergeEncodeSettings = (
  ...layers: Array<EncodeSettings | null | undefined>
): EncodeSettings | undefined =>
  unflattenEncodeSettings(Object.assign({}, ...layers.map(flattenEncodeSettings)));

/** Drops empty scopes so "nothing set" has exactly one spelling: `undefined`. */
export function compactEncodeBlock(block: EncodeBlock | undefined): EncodeBlock | undefined {
  if (!block) return undefined;
  const byDefault = mergeEncodeSettings(block.default);
  const outputs = Object.fromEntries(
    Object.entries(block.outputs ?? {}).flatMap(([id, settings]) => {
      const merged = mergeEncodeSettings(settings);
      return merged ? [[id, merged]] : [];
    }),
  );
  const compact: EncodeBlock = {
    ...(byDefault ? { default: byDefault } : {}),
    ...(Object.keys(outputs).length ? { outputs } : {}),
  };
  return Object.keys(compact).length ? compact : undefined;
}

/** `MP4 Video (RGB)` → `mp4`. Only video containers take settings; stills are null. */
export function encodeContainerOf(mediaType: string | null | undefined): 'mp4' | 'mov' | null {
  const container = mediaType?.trim().split(/\s+/)[0]?.toLowerCase();
  return container === 'mp4' || container === 'mov' ? container : null;
}

/**
 * Every file a video output can be delivered as, in the order they are listed. MXF is DNxHR HQ
 * (OP1a, 48 kHz PCM), WebM is VP9 + Opus, GIF is the fleet's 12 fps, 480 px palette loop.
 */
export const ENCODE_FILE_CONTAINERS = ['mp4', 'mov', 'mxf', 'webm', 'gif'] as const;
export type EncodeFileContainer = (typeof ENCODE_FILE_CONTAINERS)[number];

/** The display name of each container — the one spelling every surface and bench must use. */
export const FILE_LABEL: Record<EncodeFileContainer, string> = {
  mp4: 'MP4',
  mov: 'MOV',
  mxf: 'MXF',
  webm: 'WebM',
  gif: 'GIF',
};

/**
 * Named delivery styles: one pick sets which files a render makes. A style is only a file set —
 * it rides the wire as ordinary `files` — so the per-file toggles stay the way to a custom mix.
 * Every style keeps the MP4: it is what the preview plays, what the Library shows, and what Meta
 * takes. Edit master leaves the ProRes profile alone, so an overlay template keeps its alpha.
 */
export const ENCODE_STYLES = [
  {
    id: 'web',
    label: 'Web',
    description: 'MP4 (H.264). Plays everywhere; what Meta takes.',
    files: ['mp4'],
  },
  {
    id: 'broadcast',
    label: 'Broadcast',
    description: 'MP4 plus MXF. Choose the MXF video profile and audio layout for delivery.',
    files: ['mp4', 'mxf'],
  },
  {
    id: 'edit-master',
    label: 'Edit master',
    description: 'MOV (ProRes) plus the MP4.',
    files: ['mp4', 'mov'],
  },
  {
    id: 'open-web',
    label: 'Open web',
    description: 'WebM (VP9 + Opus) plus the MP4.',
    files: ['mp4', 'webm'],
  },
  {
    id: 'social-loop',
    label: 'Social loop',
    description: 'Animated GIF (480 px, 12 fps) plus the MP4.',
    files: ['mp4', 'gif'],
  },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  description: string;
  files: readonly EncodeFileContainer[];
}>;
export type EncodeStyle = (typeof ENCODE_STYLES)[number];

/** A style's files with every container named, so it replaces a mix instead of adding to it. */
export function encodeStyleFiles(style: EncodeStyle): NonNullable<EncodeSettings['files']> {
  const on: readonly EncodeFileContainer[] = style.files;
  return Object.fromEntries(ENCODE_FILE_CONTAINERS.map((file) => [file, on.includes(file)]));
}

/**
 * Masters — MOV (ProRes) and MXF (DNxHR) — stay in the render fleet's bucket and are read from
 * there, never copied into Supabase Storage: a 25 s master is hundreds of MB. Every other file also
 * gets a Library copy, so it shows in the Library and in render → ad lineage.
 */
export const RENDER_BUCKET_ONLY_FILES = ['mov', 'mxf'] as const;

export function isBucketOnlyRenderFile(fileName: string): boolean {
  const dot = fileName.lastIndexOf('.');
  const extension = dot > 0 ? fileName.slice(dot + 1).toLowerCase() : '';
  return (RENDER_BUCKET_ONLY_FILES as readonly string[]).includes(extension);
}

/** The style that makes exactly these files, or null for a custom mix. */
export function encodeStyleOf(files: readonly EncodeFileContainer[]): EncodeStyle | null {
  const wanted = new Set(files);
  return (
    ENCODE_STYLES.find(
      (style) =>
        style.files.length === wanted.size &&
        style.files.every((file: EncodeFileContainer) => wanted.has(file)),
    ) ?? null
  );
}

/**
 * The files a video output produces: the template's own container unless `files` turns it off,
 * plus every container `files` turns on. Empty means the settings ask for no file at all, which
 * the backend refuses. A still (`container` null) always produces its one image.
 */
export function encodeFilesOf(
  settings: EncodeSettings | null | undefined,
  container: 'mp4' | 'mov' | null,
): EncodeFileContainer[] {
  if (!container) return [];
  const wanted: Partial<Record<EncodeFileContainer, boolean>> = {
    [container]: true,
    ...settings?.files,
  };
  return ENCODE_FILE_CONTAINERS.filter((file) => wanted[file] === true);
}

/** `30000/1001` → `29.97 fps`; `comp` → `Comp rate`. */
function fpsLabel(fps: EncodeSettings['fps']): string | null {
  if (fps === undefined) return null;
  if (fps === 'comp') return 'Comp rate';
  const [numerator, denominator] = String(fps).split('/').map(Number);
  const rate = denominator ? (numerator ?? 0) / denominator : Number(fps);
  return `${Number(rate.toFixed(3))} fps`;
}

/**
 * One line a person reads for an output's settings: `25 fps · MP4 + MXF`. Null for a still, or
 * for a video output that keeps every template default — say "Template default" at the call site.
 */
export function describeEncodeSettings(
  settings: EncodeSettings | null | undefined,
  container: 'mp4' | 'mov' | null,
): string | null {
  if (!container) return null;
  const files = encodeFilesOf(settings, container);
  const changedFiles = settings?.files !== undefined;
  const parts = [
    fpsLabel(settings?.fps),
    changedFiles ? files.map((file) => FILE_LABEL[file]).join(' + ') || 'No file' : null,
    files.includes('mxf') ? describeMxfAudio(settings) : null,
    files.includes('mxf') ? describeMxfVideo(settings) : null,
  ].filter((part): part is string => part !== null);
  return parts.length ? parts.join(' · ') : null;
}

/** MXF fixes PCM depth and rate; numeric channel counts belong to the other files. */
export function describeMxfAudio(settings: EncodeSettings | null | undefined): string {
  if (settings?.audio?.enabled === false) return 'No audio';
  const tracks =
    settings?.audio?.layout === 'stereo' ? '1 stereo track' : '4 mono tracks (L/R/L/R)';
  return `${tracks} · 48 kHz · 24-bit PCM`;
}

export function describeMxfVideo(settings: EncodeSettings | null | undefined): string {
  return settings?.video?.mxfProfile === 'xdcam-hd422-1080i5994'
    ? 'XDCAM HD422 · 1080i59.94 · 50 Mb/s'
    : 'DNxHR HQ · Progressive';
}

/** Comp rates XDCAM 1080i59.94 carries: 29.97 doubles into fields, 59.94/60 split into them. */
export const XDCAM_1080I5994_RATES = [30000 / 1001, 60000 / 1001, 60] as const;

/**
 * Why an MXF profile cannot carry a comp's frame rate, or null when it can. One rule for the
 * Backend preflight and every renderer: a rate the profile cannot carry is refused before the
 * render, never discovered inside it.
 */
export function mxfProfileRateRefusal(
  profile: string | null | undefined,
  rate: number | null | undefined,
): string | null {
  if (profile !== 'xdcam-hd422-1080i5994') return null;
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
    return 'has no recorded frame rate, so it cannot be checked for XDCAM 1080i59.94. Re-parse the template or choose DNxHR.';
  }
  if (XDCAM_1080I5994_RATES.some((carried) => Math.abs(carried - rate) < 0.01)) return null;
  return `is ${Math.round(rate * 1000) / 1000} fps; XDCAM 1080i59.94 takes 29.97, 59.94 or 60 fps. Choose DNxHR or change the composition's frame rate.`;
}

/** A delivery comp and every measured slot box in it — enough to DRAW the layout. */
export const apiRenderTemplateLayoutSchema = z.object({
  comp: z.object({
    name: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  }),
  boxes: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      box: pixelBoxSchema,
      role: apiRenderSlotRoleSchema.nullable().default(null),
      kind: apiRenderVariableKindSchema.nullable().default(null),
    }),
  ),
});
export type ApiRenderTemplateLayout = z.infer<typeof apiRenderTemplateLayoutSchema>;

export const apiRenderTemplateContractSchema = z.object({
  template: apiRenderTemplateSummarySchema,
  variables: z.array(apiRenderVariableSchema),

  /**
   * Which faces this template needs and whether the brand holds them.
   *
   * Empty means nobody could check — the template has no parsed source — and that is not the
   * same as "no fonts needed". A template missing a face still renders: it finishes and hands
   * back a frame with the text in a fallback, which looks exactly like success.
   */
  fonts: z.array(apiRenderTemplateFontSchema).default([]),
  /**
   * The delivery comp and every measured row in it, so a caller can DRAW the layout and place
   * a picked asset in it before spending a render. Null when the template has no parsed source.
   */
  layout: apiRenderTemplateLayoutSchema.nullable().default(null),
  /**
   * Present only for a web component (`web:<assetId>`): what the preview iframe loads and how
   * each render column maps back to the node property it overrides.
   */
  web: z
    .object({
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      durationSec: z.number().positive(),
      fps: z.number().int().positive(),
      previewUrl: z.url(),
      variables: z.array(z.object({ key: z.string(), nodeId: z.string(), property: z.string() })),
    })
    .optional(),
  /** Live publish audit from the worker pointer and the displayed contract. Null means unchecked. */
  publishCheck: z
    .object({
      state: z.enum(['pass', 'warn', 'fail']),
      issues: z.array(z.string()),
      workerAttachmentId: z.number().int().positive().nullable(),
      media: z.array(
        z.object({
          key: z.string(),
          label: z.string(),
          comp: z.string().nullable(),
          box: pixelBoxSchema.nullable(),
          source: z.tuple([z.number().int().positive(), z.number().int().positive()]).nullable(),
          rigged: z.boolean(),
        }),
      ),
    })
    .nullable()
    .optional(),
  /**
   * Where the LIVE template and its stored contract disagree, straight from the forge. A
   * template whose fields moved under its contract is one whose renders quietly stop matching
   * what a caller filled in, so it is reported rather than reconciled here.
   *
   * THREE states, because two of them were being collapsed into one:
   *   `null` — nobody checked. Nothing asks the forge today; this is the honest answer.
   *   `[]`   — checked, and the live template matches its stored contract.
   *   `[…]`  — checked, and these fields moved.
   *
   * It defaulted to `[]` and was hardcoded to `[]` at its only producer, so an unchecked
   * template was indistinguishable from a verified-clean one. That is the same shape as the
   * incident this whole surface exists to prevent: 54 files shipped with wrong QR codes while
   * every guard was green, because a guard that never ran looks exactly like one that passed.
   */
  divergence: z.array(z.string()).nullable().default(null),
  outputs: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        ratio: z.string().nullable(),
        /** The encoder container, e.g. `MP4 Video (RGB)`. Absent on an older forge. */
        mediaType: z.string().nullable().optional(),
        /** The comp's own rate — what "Match comp" resolves to. */
        frameRate: z.number().positive().nullable().optional(),
        /** Effective settings for this output (defaults ⊕ stored). Null for stills. */
        encode: encodeSettingsResponseSchema.nullable().optional(),
        /**
         * This output's own comp and boxes. The same slot is a different rectangle in 1:1 than
         * in 9:16, so a per-format preview needs the layout of the format it draws.
         */
        layout: apiRenderTemplateLayoutSchema.nullable().optional(),
        /**
         * The comp this output renders, sized — what a file comes back named for and the frame
         * a preview draws. Null when neither the forge nor the parse can name it.
         */
        comp: apiRenderTemplateLayoutSchema.shape.comp.nullable().optional(),
      }),
    )
    .default([]),
  /**
   * The template's stored output settings, keyed by public output id, and what it inherits
   * per container: the fleet defaults with the brand's own binding defaults on top. Absent when
   * the forge is too old to publish them.
   */
  encode: z
    .object({
      stored: encodeBlockResponseSchema.nullable(),
      defaults: z.object({ mp4: encodeSettingsResponseSchema, mov: encodeSettingsResponseSchema }),
      /**
       * The stored block's version (opaque). Send it back as `expectedVersion` on
       * `PUT /templates/:templateKey/encode` to be refused 409 `encode_changed` instead of
       * overwriting someone's save. Absent on a forge too old to keep one.
       */
      version: z.string().optional(),
    })
    .optional(),
});
export type ApiRenderTemplateContract = z.infer<typeof apiRenderTemplateContractSchema>;

/**
 * Whether the render fleet will honour this brand's workspace at all.
 *
 * Independent of having a binding: a brand can be correctly bound and still be
 * unable to render, because the workspace allowlist lives on the render fleet
 * (the FlowStream `CONTINUUM_RENDER_APPS` variable), not in Supabase.
 * `env_plane_undeployed` is the state that most needs surfacing — the fleet does
 * not reject the request, it renders it against the shared workspace's
 * templates instead, which looks like success.
 */
export const apiRenderWorkspaceStatusSchema = z.object({
  workspace: z.string(),
  renderEligible: z.boolean(),
  state: z.enum(['eligible', 'not_allowlisted', 'env_plane_undeployed', 'unknown']),
  detail: z.string(),
});
export type ApiRenderWorkspaceStatus = z.infer<typeof apiRenderWorkspaceStatusSchema>;

/**
 * One environment this brand can render into.
 *
 * A brand may hold several enabled bindings — `media.render_workspace_bindings` has always
 * modelled that — and until now exactly one of them, the default, was reachable and none of
 * them were visible. `status` is the same eligibility verdict the template list already
 * carried, per environment, because "which workspace am I in" and "will the fleet honour it"
 * are the same question asked twice.
 */
export const apiRenderEnvironmentSchema = z.object({
  bindingId: z.string().uuid(),
  workspace: z.string().min(1),
  environmentKey: z.string(),
  clientKey: z.string(),
  isDefault: z.boolean(),
  status: apiRenderWorkspaceStatusSchema,
});
export type ApiRenderEnvironment = z.infer<typeof apiRenderEnvironmentSchema>;

export const apiRenderEnvironmentListResponseSchema = z.object({
  items: z.array(apiRenderEnvironmentSchema),
});
export type ApiRenderEnvironmentListResponse = z.infer<
  typeof apiRenderEnvironmentListResponseSchema
>;

export const apiRenderTemplateListResponseSchema = z.object({
  items: z.array(apiRenderTemplateSummarySchema),
  nextCursor: z.string().nullable(),
  // Optional so an older server stays contract-valid against a newer client.
  workspace: apiRenderWorkspaceStatusSchema.optional(),
});
export type ApiRenderTemplateListResponse = z.infer<typeof apiRenderTemplateListResponseSchema>;

/**
 * How many pins one `multiple` media variable may carry. Named rather than inlined
 * because the canvas enforces the same number as a handle connection limit — two
 * copies of it would let the graph accept an edge the wire contract then refuses.
 */
export const API_RENDER_MEDIA_LIST_MAX = 20;

export const apiRenderInputValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  pinnedRenderAssetSchema,
  z.array(pinnedRenderAssetSchema).min(1).max(API_RENDER_MEDIA_LIST_MAX),
]);
export type ApiRenderInputValue = z.infer<typeof apiRenderInputValueSchema>;

/** A new ad in an ad set. `action` defaults so a pre-union `{adAccountId, campaignId, adsetId}` still parses. */
export const apiRenderDeliveryCreateTargetSchema = z
  .object({
    action: z.literal('create').default('create'),
    adAccountId: z.string().min(1),
    /** The ad account's name, resolved server-side; ids alone never reach a person. */
    adAccountName: z.string().min(1).optional(),
    campaignId: z.string().min(1),
    campaignName: z.string().min(1).optional(),
    adsetId: z.string().min(1),
    adsetName: z.string().min(1).optional(),
    adStatus: z.literal('PAUSED').default('PAUSED'),
  })
  .strict();

/**
 * Swap the creative on an existing ad. The delivery plugin replaces with exactly ONE file, so a
 * record carrying this must name exactly one output (`replaceNeedsOneOutput`).
 * `expectedCreativeId` is the creative the person saw when they picked the ad — a stale pick is
 * refused rather than overwriting someone else's swap.
 */
export const apiRenderDeliveryReplaceTargetSchema = z
  .object({
    action: z.literal('replace'),
    adAccountId: z.string().min(1),
    /** The ad account's name, resolved server-side; ids alone never reach a person. */
    adAccountName: z.string().min(1).optional(),
    campaignId: z.string().min(1),
    campaignName: z.string().min(1).optional(),
    adsetId: z.string().min(1),
    adsetName: z.string().min(1).optional(),
    adId: z.string().min(1),
    adName: z.string().min(1).optional(),
    adStatus: z.enum(['PAUSED', 'ACTIVE']).optional(),
    expectedCreativeId: z.string().min(1).optional(),
  })
  .strict();

// A plain union, not a discriminated one: the create arm's `action` is defaulted, and a
// discriminated union refuses an input with no discriminator — which is every pre-union payload.
export const apiRenderDeliveryTargetSchema = z.union([
  apiRenderDeliveryCreateTargetSchema,
  apiRenderDeliveryReplaceTargetSchema,
]);
export type ApiRenderDeliveryTarget = z.infer<typeof apiRenderDeliveryTargetSchema>;
/** Read side: unknown keys kept (see the pin's). */
export const apiRenderDeliveryTargetResponseSchema = z.union([
  apiRenderDeliveryCreateTargetSchema.passthrough(),
  apiRenderDeliveryReplaceTargetSchema.passthrough(),
]);

const REPLACE_NEEDS_ONE_OUTPUT =
  'A replace delivery swaps one creative, so it needs exactly one outputId';

/** replace ⇒ exactly one output. Shared by the single and batch preflight requests. */
function replaceNeedsOneOutput(
  delivery: ApiRenderDeliveryTarget | undefined,
  outputIds: string[] | undefined,
): boolean {
  return delivery?.action !== 'replace' || outputIds?.length === 1;
}

export const apiRenderVariableMapSchema = z.record(
  apiRenderVariableKeySchema,
  apiRenderInputValueSchema,
);
export type ApiRenderVariableMap = z.infer<typeof apiRenderVariableMapSchema>;
/** Read side: a pin keeps the keys this build does not know (see the pin's). */
export const apiRenderVariableMapResponseSchema = z.record(
  apiRenderVariableKeySchema,
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    pinnedRenderAssetResponseSchema,
    z.array(pinnedRenderAssetResponseSchema).min(1).max(API_RENDER_MEDIA_LIST_MAX),
  ]),
);

/**
 * Variables come from exactly one place: supplied inline, or read from a saved input
 * set. Accepting both and picking one would mean silently rendering something the
 * caller did not ask for — the same reason `brand_id` and `delivery.brand_id` must
 * agree rather than take a precedence rule.
 */
const oneVariableSource = (value: { variables?: unknown; inputSetId?: unknown }) =>
  (value.variables === undefined) !== (value.inputSetId === undefined);
const oneVariableSourceMessage = {
  message: 'Supply either variables or inputSetId, never both and never neither',
};

/**
 * Which environment to render into.
 *
 * Optional, and omitting it keeps today's behaviour exactly: the brand's enabled DEFAULT
 * binding. Naming one is how a brand with several enabled workspaces picks. It is not a
 * loosening — the binding is still resolved server-side against this brand, frozen into the
 * signed confirmation, and re-checked at confirm time by `assertBindingUnchanged`.
 */
const bindingIdField = z.string().uuid().optional();

/**
 * The chat destinations (Slack rooms, WhatsApp groups) a Meta-bound render is shown in for
 * approval. Required, in effect, whenever a Meta target is set: preflight refuses a target with
 * none. Signed into the confirmation with the package id, so a room swapped after review is a
 * different request.
 */
const approvalDestinationIdsField = z.array(z.string().uuid()).max(20).optional();

/**
 * A Final render: the fleet is told `test: false`. Omitted or false is a Proof (`test: true`),
 * which is every render before this field existed. Only a brand owner or admin may ask for a
 * Final — the backend refuses anyone else — and it is signed into the confirmation, so a proof
 * reviewed as a proof cannot be confirmed as a final.
 */
const finalField = z.boolean().optional();

/**
 * Which renderer to try. Omitted or `after_effects` is the fleet, which is every render before
 * this field existed. `experimental` asks for the owned renderer on Cloud Run (engine `micro`):
 * it renders only what it can reproduce and refuses everything else by name, and a refused job
 * goes to the fleet with that refusal recorded on it (`engineFallback`), so asking never costs a
 * delivery. Signed into the confirmation like `final`.
 */
/**
 * Finishing on delivery: what the cloud does to a template render's own output once it exists,
 * in this order — a LUT grade, loudness normalisation, then a caption sidecar. At least one
 * section. Signed into the confirmation token like `slack`, frozen on each job, and recorded per
 * step on the job's `finish` (`apiRenderFinishRecordSchema`). The bounds are Continuum Render's
 * own media-ops bounds (`loudness`, `lut`), so a block this accepts is one Render runs.
 */
export const RENDER_FINISH_SIDECARS = ['srt', 'vtt', 'ttml'] as const;
export const renderFinishLoudnessSchema = z
  .object({
    /** Integrated loudness, LUFS. */
    targetLufs: z.number().min(-30).max(-8).default(-14),
    /** True-peak ceiling, dBTP. */
    truePeakDb: z.number().min(-3).max(0).default(-1),
  })
  .strict();
export const renderFinishLutSchema = z
  .object({
    /** A `.cube` in this brand's Library; its head version is graded with. */
    lutAssetId: z.string().uuid().optional(),
    /** An https `.cube`. Exactly one of the two. */
    lutUrl: z
      .string()
      .url()
      .refine((url) => url.startsWith('https://'), 'lutUrl must be an https URL')
      .optional(),
    /** Mixed with the ungraded picture below 1. */
    strength: z.number().min(0).max(1).default(1),
  })
  .strict()
  .refine((lut) => (lut.lutAssetId === undefined) !== (lut.lutUrl === undefined), {
    message: 'Give exactly one of lutAssetId and lutUrl',
    path: ['lutAssetId'],
  });
export const renderFinishCaptionsSchema = z
  .object({
    /** A caption file written beside each finished video, from what its audio says. */
    sidecar: z.enum(RENDER_FINISH_SIDECARS).optional(),
    /**
     * Captions drawn into the picture. Not available for template renders yet: the job records
     * the step as skipped with its reason, and the rest of the finish still runs.
     */
    burnIn: z.boolean().optional(),
  })
  .strict()
  .refine((captions) => captions.sidecar !== undefined || captions.burnIn === true, {
    message: 'captions needs a sidecar format, burnIn: true, or both',
  });
export const renderFinishSchema = z
  .object({
    loudness: renderFinishLoudnessSchema.optional(),
    lut: renderFinishLutSchema.optional(),
    captions: renderFinishCaptionsSchema.optional(),
  })
  .strict()
  .refine(
    (finish) =>
      finish.loudness !== undefined || finish.lut !== undefined || finish.captions !== undefined,
    { message: 'finish names loudness, lut or captions (or is left out)' },
  );
export type RenderFinish = z.infer<typeof renderFinishSchema>;

export const RENDER_FINISH_STEPS = ['lut', 'loudness', 'captions'] as const;
export type RenderFinishStepName = (typeof RENDER_FINISH_STEPS)[number];

export const RENDERERS = ['after_effects', 'experimental'] as const;
export type Renderer = (typeof RENDERERS)[number];
const rendererField = z.enum(RENDERERS).optional();
/** Explicit experimental renders may fail closed instead of handing unsupported work to AE. */
export const microFallbackPolicySchema = z.enum(['after_effects', 'fail']);

export const apiRenderPreflightRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    requestId: z.string().uuid().optional(),
    bindingId: bindingIdField,
    templateKey: z.string().min(1),
    contractHash: z.string().min(1),
    variables: apiRenderVariableMapSchema.optional(),
    inputSetId: z.string().uuid().optional(),
    // Optional on purpose. A render that goes to the brand's own media library and
    // nowhere else is the common case; requiring a delivery block forced every caller
    // to name a live Meta campaign and ad set — and made preflight validate them
    // against the Graph API — just to produce a file.
    delivery: apiRenderDeliveryTargetSchema.optional(),
    label: z.string().trim().min(1).max(200).optional(),
    renderSetId: z.string().uuid().optional(),
    renderSetRowId: z.string().uuid().optional(),
    expectedRenderSetRevision: z.number().int().nonnegative().optional(),
    rootRowId: z.string().uuid().optional(),
    parentRowId: z.string().uuid().nullable().optional(),
    outputIds: z.array(z.string().min(1)).min(1).optional(),
    /**
     * Render THIS named head instead of whatever the template's live pointer resolves to.
     *
     * Without it the pin is decided entirely server-side at preflight — which is right as a
     * default, and is why the variants panel could list heads but never render one. Choosing a
     * variant necessarily means OVERRIDING the live pointer, so it is an explicit field rather
     * than an inference, and an unknown ref is refused rather than quietly falling back: a
     * render that silently ignores the head someone picked is the failure this exists to stop.
     */
    templateRef: z.string().min(1).optional(),
    templateRevision: templateRevisionRefSchema.optional(),
    /** Per-render output settings, keyed by public output id. Pinned into the signed trigger. */
    encode: apiRenderEncodeOverrideSchema.optional(),
    /**
     * Accept that the worker may render in faces other than the template's — missing,
     * unverifiable or not installed. Recorded on the job.
     *
     * The font gate exists because on 2026-09-15 an 18-variation batch rendered ~12 GiB of
     * masters in faces a worker picked for itself, and nothing said so. It stays on by default
     * and this does not weaken it: the caller has to ask, per render, and the run records that
     * it was asked — so "we rendered in the wrong typeface" stops being a thing anyone has to
     * reconstruct from a worker's log.
     *
     * What the output will actually contain is whatever After Effects resolves the missing
     * family to, which is a substitution nobody chose. Use the template's Fonts check to pick
     * the face deliberately; use this when a file now beats a file in the right typeface.
     */
    acceptMissingFonts: z.boolean().optional(),
    /**
     * Render a split headline whose line count does not match its layers: extra lines join onto
     * the last layer, missing ones render empty. Without it the render is refused by name
     * (`render_linked_value`). Same shape and scope as `acceptMissingFonts`: asked per render,
     * signed into the confirmation token, recorded on the run.
     */
    acceptLinkedLineMismatch: z.boolean().optional(),
    /**
     * Render a colour outside the brand palette. Without it `BRAND_COLOR_OUTSIDE_PALETTE` blocks;
     * with it the finding is kept as a warning. Recorded on the run like the font override.
     */
    acceptOffPaletteColor: z.boolean().optional(),
    approvalDestinationIds: approvalDestinationIdsField,
    final: finalField,
    renderer: rendererField,
    microFallbackPolicy: microFallbackPolicySchema.optional(),
    /** Cloud finishing on delivery, after the render's own output exists. Signed into the token. */
    finish: renderFinishSchema.optional(),
  })
  .strict()
  .refine((value) => !value.microFallbackPolicy || value.renderer === 'experimental', {
    message: 'microFallbackPolicy requires renderer=experimental',
    path: ['microFallbackPolicy'],
  })
  .refine(oneVariableSource, oneVariableSourceMessage)
  .refine((value) => replaceNeedsOneOutput(value.delivery, value.outputIds), {
    message: REPLACE_NEEDS_ONE_OUTPUT,
    path: ['outputIds'],
  });
export type ApiRenderPreflightRequest = z.infer<typeof apiRenderPreflightRequestSchema>;

export const apiRenderInputSetSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  templateKey: z.string().min(1),
  contractHash: z.string().min(1),
  name: z.string().min(1),
  variables: apiRenderVariableMapResponseSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ApiRenderInputSet = z.infer<typeof apiRenderInputSetSchema>;

export const apiRenderInputSetListResponseSchema = z.object({
  items: z.array(apiRenderInputSetSchema),
  nextCursor: z.string().nullable(),
});
export type ApiRenderInputSetListResponse = z.infer<typeof apiRenderInputSetListResponseSchema>;

export const apiRenderCreateInputSetRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    templateKey: z.string().min(1),
    contractHash: z.string().min(1),
    name: z.string().trim().min(1).max(200),
    variables: apiRenderVariableMapSchema,
  })
  .strict();
export type ApiRenderCreateInputSetRequest = z.infer<typeof apiRenderCreateInputSetRequestSchema>;

export const apiRenderUpdateInputSetRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    name: z.string().trim().min(1).max(200).optional(),
    variables: apiRenderVariableMapSchema.optional(),
  })
  .strict()
  .refine((value) => value.name !== undefined || value.variables !== undefined, {
    message: 'Update at least one of name or variables',
  });
export type ApiRenderUpdateInputSetRequest = z.infer<typeof apiRenderUpdateInputSetRequestSchema>;

export const apiRenderBatchRecordSchema = z
  .object({
    label: z.string().trim().min(1).max(200).optional(),
    variables: apiRenderVariableMapSchema.optional(),
    inputSetId: z.string().uuid().optional(),
    renderSetId: z.string().uuid().optional(),
    renderSetRowId: z.string().uuid().optional(),
    expectedRenderSetRevision: z.number().int().nonnegative().optional(),
    rootRowId: z.string().uuid().optional(),
    parentRowId: z.string().uuid().nullable().optional(),
    outputIds: z.array(z.string().min(1)).min(1).optional(),
    encode: apiRenderEncodeOverrideSchema.optional(),
    /** This record's own delivery. Wins over the batch-level `delivery`; never merged with it. */
    delivery: apiRenderDeliveryTargetSchema.optional(),
  })
  .strict()
  .refine(oneVariableSource, oneVariableSourceMessage);
export type ApiRenderBatchRecord = z.infer<typeof apiRenderBatchRecordSchema>;

export const apiRenderBatchPreflightRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    bindingId: bindingIdField,
    templateKey: z.string().min(1),
    contractHash: z.string().min(1),
    delivery: apiRenderDeliveryTargetSchema.optional(),
    /**
     * Render this named head rather than the template's live pointer. Batch-level, not per
     * record: it names which VERSION of the template every record is rendered from, and two
     * records of one batch rendering different versions of the design is not a thing anyone
     * asked for — while a batch silently split across two versions is very much a thing that
     * would be found by a client.
     */
    templateRef: z.string().min(1).optional(),
    templateRevision: templateRevisionRefSchema.optional(),
    records: z.array(apiRenderBatchRecordSchema).min(1).max(50),
    /**
     * Post each finished render to this brand Slack destination. Here, not on createBatch, so the
     * confirmation token covers it: a destination swapped after review is a different request.
     */
    slack: z.object({ destinationId: z.string().uuid() }).strict().optional(),
    /**
     * Accept, for every record, that the worker may render in faces other than the template's —
     * missing, unverifiable or not installed. Recorded on each job.
     *
     * Batch-level and not per record for the same reason `templateRef` is: every record renders
     * from one design, so "accept the missing faces" is one decision about that design, and a
     * batch half-refused on fonts is a batch nobody can reason about.
     */
    acceptMissingFonts: z.boolean().optional(),
    /**
     * Render a split headline whose line count does not match its layers: extra lines join onto
     * the last layer, missing ones render empty. Without it the render is refused by name
     * (`render_linked_value`). Same shape and scope as `acceptMissingFonts`: asked per render,
     * signed into the confirmation token, recorded on the run.
     */
    acceptLinkedLineMismatch: z.boolean().optional(),
    /**
     * Render a colour outside the brand palette. Without it `BRAND_COLOR_OUTSIDE_PALETTE` blocks;
     * with it the finding is kept as a warning. Recorded on the run like the font override.
     */
    acceptOffPaletteColor: z.boolean().optional(),
    approvalDestinationIds: approvalDestinationIdsField,
    final: finalField,
    renderer: rendererField,
    microFallbackPolicy: microFallbackPolicySchema.optional(),
    /**
     * Cloud finishing for every record (LUT, then loudness, then a caption sidecar), after each
     * render's own output exists. Batch-level, like `slack`, so the confirmation token covers it.
     */
    finish: renderFinishSchema.optional(),
  })
  .strict()
  .refine((value) => !value.microFallbackPolicy || value.renderer === 'experimental', {
    message: 'microFallbackPolicy requires renderer=experimental',
    path: ['microFallbackPolicy'],
  })
  .superRefine((value, ctx) => {
    value.records.forEach((record, index) => {
      if (!replaceNeedsOneOutput(record.delivery ?? value.delivery, record.outputIds)) {
        ctx.addIssue({
          code: 'custom',
          message: REPLACE_NEEDS_ONE_OUTPUT,
          path: ['records', index, 'outputIds'],
        });
      }
    });
  });
export type ApiRenderBatchPreflightRequest = z.infer<typeof apiRenderBatchPreflightRequestSchema>;

export const apiRenderCreateJobRequestSchema = z
  .object({
    confirmationToken: z.string().min(1),
  })
  .strict();
export type ApiRenderCreateJobRequest = z.infer<typeof apiRenderCreateJobRequestSchema>;

/**
 * One format a job delivers, frozen on the job at preflight: the contract's outputs, else the
 * parse's delivery comps. The set a finished file is matched against once, by name, to stamp its
 * `outputId` — never re-read from a template that may have moved while the render was queued.
 */
export const apiRenderJobFormatSchema = z.object({
  id: z.string().min(1),
  ratio: z.string().nullable(),
  label: z.string().optional(),
  comp: apiRenderTemplateLayoutSchema.shape.comp.nullable().optional(),
  mediaType: z.string().nullable().optional(),
});
export type ApiRenderJobFormat = z.infer<typeof apiRenderJobFormatSchema>;

export const apiRenderOutputSchema = z.object({
  /** This FILE, a hash of its URL. One output can deliver several files (MP4 + MXF). */
  id: z.string().min(1),
  /**
   * The contract output this file is — the id a caller sent in `outputIds` and keys `encode` by.
   * Stamped once, when the render reports the file. Null: the name matched no format or several, so
   * the file is unclassified and never re-guessed. Absent: a job written before stamping, which a
   * reader matches by name (`formatOfOutput`). Sent only to a client that asks for
   * `API_RENDER_OUTPUT_IDENTITY_PROFILE`.
   */
  outputId: z.string().min(1).nullable().optional(),
  kind: z.enum(['image', 'video']),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  url: z.string().url(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  // The library asset this output was saved as. Null while the ingest is still in
  // flight, or if it failed — a render is not held back by its library copy.
  // Together the pair is a `pinnedRenderAsset`, so an output can be fed straight
  // back in as the input to the next render.
  assetId: z.string().uuid().nullable().default(null),
  versionId: z.string().uuid().nullable().default(null),
  // A video output's poster still (the Library's `poster` rendition), signed per read and
  // never stored. Lists draw this instead of the video: a <video> per row fetched every render
  // to paint a 36 px tile. Absent until the poster exists, and on image outputs.
  posterUrl: z.string().url().optional(),
  // The low-res rungs a screen loads before the full file, signed per read like the poster.
  // `thumbnailUrl` is the 480p of the same kind (a video's `proxy_480`, an image's `thumbnail`)
  // for cards and grids; `previewUrl` is a video's 720p `preview_video`, what a player starts
  // on before it upgrades to `libraryUrl`. Each is absent until its rendition is ready.
  thumbnailUrl: z.string().url().optional(),
  previewUrl: z.string().url().optional(),
  // The Library copy of this exact version, signed per read and never stored: storage behind a
  // CDN, so it plays and downloads far faster than `url` (the fleet's bucket, one far region).
  // Download-disposed — a <video> ignores that, an <a> saves it. Absent until the copy exists;
  // `url` stays the fleet's address because other screens match outputs by it.
  libraryUrl: z.string().url().optional(),
  // An Experimental Renderer output's delivery timing: the planned timeline, this file's
  // measurements from a full decode, and the job's check. Absent on After Effects outputs.
  timing: microOutputTimingSchema.optional(),
});
export type ApiRenderOutput = z.infer<typeof apiRenderOutputSchema>;

export const apiRenderDeliveryReceiptSchema = z.object({
  status: z.enum(['pending', 'published', 'error', 'dropped']),
  adId: z.string().nullable(),
  creativeId: z.string().nullable(),
  reason: z.string().nullable(),
  publishedAt: z.string().nullable(),
});

export const apiRenderSlackDeliverySchema = z.object({
  destinationId: z.string().uuid(),
  channelName: z.string(),
  status: z.enum(['pending', 'posted', 'error', 'skipped']),
  permalink: z.string().url().nullish(),
  reason: z.string().nullish(),
  postedAt: z.string().nullish(),
});
export type ApiRenderSlackDelivery = z.infer<typeof apiRenderSlackDeliverySchema>;

export const apiRenderJobApprovalSchema = z.object({
  status: z.string().min(1),
  decidedAt: z.string().nullish(),
});
export type ApiRenderJobApproval = z.infer<typeof apiRenderJobApprovalSchema>;

export const apiRenderWarningSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  variableKey: z.string().min(1).optional(),
});
export type ApiRenderWarning = z.infer<typeof apiRenderWarningSchema>;

/**
 * What finishing did to one job: what was asked, and each step's outcome per finished file, in
 * the order they ran (lut, loudness, captions). Read side, so unknown keys are kept.
 *
 * `pending` holds the job: until finishing settles the job reads `rendering` (progress 99), never
 * `finished`. `applied` — nothing failed (a step with nothing to do is `skipped`); `partial` —
 * some steps applied and some failed; `failed` — none applied. On `partial` and `failed` the
 * render's own file is intact: `outputs[].url` is always the render's original, and the
 * Library copy (`assetId`, `libraryUrl`) is the finished file when any step applied.
 */
export const apiRenderFinishStepSchema = z
  .object({
    step: z.enum(RENDER_FINISH_STEPS),
    state: z.enum(['applied', 'skipped', 'failed']),
    reason: z.string().optional(),
    /** The output file (`outputs[].id`) this step finished. */
    outputId: z.string().optional(),
    /** What the step measured: loudness `{integratedLufs, truePeakDb, lra, outputLufs}`. */
    measured: z.record(z.string(), z.unknown()).optional(),
    /** The file the step wrote: the graded or normalised video, or the caption sidecar. */
    fileUrl: z.string().url().optional(),
  })
  .passthrough();
export type ApiRenderFinishStep = z.infer<typeof apiRenderFinishStepSchema>;

export const apiRenderFinishRecordSchema = z
  .object({
    requested: z.record(z.string(), z.unknown()),
    state: z.enum(['pending', 'applied', 'partial', 'failed']),
    steps: z.array(apiRenderFinishStepSchema),
    /** Per finished file: the render's original and what finishing delivered in its place. */
    outputs: z
      .array(
        z
          .object({
            outputId: z.string(),
            originalUrl: z.string(),
            finishedUrl: z.string().nullable(),
          })
          .passthrough(),
      )
      .optional(),
    settledAt: z.string().nullable().optional(),
  })
  .passthrough();
export type ApiRenderFinishRecord = z.infer<typeof apiRenderFinishRecordSchema>;

export const apiRenderJobSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  templateKey: z.string().min(1),
  /** The binding the job rendered in: a key is a number per workspace. Absent on a web job. */
  bindingId: z.string().uuid().optional(),
  templateRevision: templateRevisionPinSchema.nullable().optional(),
  templateName: z.string().min(1),
  contractHash: z.string().min(1),
  taskUid: z.string().nullable(),
  status: z.enum(['submitting', 'queued', 'rendering', 'finished', 'failed']),
  /** Null until the fleet has measured render progress. */
  progressPct: z.number().int().min(0).max(100).nullable().default(null),
  // True = a Proof (submitted `test: true`), false = a Final. Recorded per job since Finals
  // exist. Defaulted because a job from before the column is one that was only ever a proof.
  // It is what was REQUESTED: the fleet's watermark switch is off upstream, so today a proof
  // and a final are the same pixels.
  test: z.boolean().default(true),
  /**
   * Which engine rendered (or is rendering) the job: `fleet` (After Effects), `paint` (the PSD
   * still painter) or `micro` (the Experimental Renderer on Cloud Run).
   */
  engine: z.enum(['fleet', 'paint', 'micro', 'web']).default('fleet'),
  /**
   * Why the Experimental Renderer handed this job to After Effects — the refusal it named
   * (`text:raster:arithmetic-underived`, `binding:color`, ...). Null when it was never asked,
   * or when it rendered the job itself.
   */
  engineFallback: z.string().nullable().default(null),
  outputs: z.array(apiRenderOutputSchema),
  delivery: z.array(apiRenderDeliveryReceiptSchema),
  error: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** When the fleet reported the render finished. `updatedAt` moves on every later write. */
  finishedAt: z.string().nullable().optional(),
  /** When the job left the Backend for its engine (Pub/Sub publish, fleet trigger). */
  dispatchedAt: z.string().nullable().optional(),
  /** When an engine started work on it (lease claimed, farm picked it up, paint began). */
  startedAt: z.string().nullable().optional(),
  /** Where the wall time went (render-trace v1). Null for jobs from before tracing. */
  trace: renderTraceSummarySchema.nullable().optional(),
  label: z.string().nullable().default(null),
  /** The Render click this job came from. Every job of one createBatch shares it. */
  batchId: z.string().uuid().nullable().default(null),
  /** Who asked for it, as their brand membership email. Null when they are no longer a member. */
  createdByEmail: z.string().nullable().default(null),
  renderRequestId: z.string().uuid().nullable().default(null),
  renderSetId: z.string().uuid().nullable().default(null),
  renderSetRowId: z.string().uuid().nullable().default(null),
  rootRowId: z.string().uuid().nullable().default(null),
  parentRowId: z.string().uuid().nullable().default(null),
  renderSetName: z.string().nullable().default(null),
  labelPath: z.array(z.string()).default([]),
  renderSetRevision: z.number().int().nonnegative().nullable().default(null),
  templateSource: z
    .object({
      assetId: z.string().uuid(),
      versionId: z.string().uuid(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/i),
      /** The source revision's number (`media.asset_versions.version_number`): "Rev 2". */
      versionNumber: z.number().int().positive().nullable().default(null),
    })
    .nullable()
    .default(null),
  /**
   * Which VARIANT of the template this render is of — the Template Forge store commit, and the
   * named head it carried (`<templateKey>/9:16/base`). `templateSource.sha256` says which BYTES
   * rendered; this says which sibling version of the design those bytes are.
   *
   * Null is UNCHECKED, never clean: a template an operator granted has no store commit by
   * construction, and a forge that could not be reached must not be reported as a clean pin.
   */
  templateVariant: z
    .object({
      commitSha: z.string().min(1),
      ref: z.string().min(1).nullable().default(null),
    })
    .nullable()
    .default(null),
  /**
   * The public variables this job was submitted with, reserved autofills included — what the
   * finished frame actually shows. Lets a preview tell which values changed since this render.
   * Null for a job whose input was not recorded.
   */
  renderInput: apiRenderVariableMapResponseSchema.nullable().default(null),
  /** Explicit per-render consent to let the worker substitute missing fonts. */
  acceptMissingFonts: z.boolean().optional(),
  /** Explicit per-render consent to render a split headline whose line count did not match. */
  acceptLinkedLineMismatch: z.boolean().optional(),
  /** Explicit per-render consent to render a colour outside the brand palette. */
  acceptOffPaletteColor: z.boolean().optional(),
  /** Server-evaluated advisories frozen at review and recorded during submission. */
  warnings: z.array(apiRenderWarningSchema).optional(),

  /** Which environment this job was prepared against — the binding frozen into its token. */
  environment: z.string().nullable().default(null),
  /**
   * The deterministic placement check, computed at preflight and frozen here.
   *
   * Frozen rather than recomputed because it is what decides whether the finished frame goes
   * to the judge, and that decision must not depend on a template or an asset changing while
   * the render was in the queue.
   */
  fit: apiRenderFitReportSchema.nullable().default(null),
  /**
   * The judge's verdict on the finished frame, when the fit check escalated it. Null means
   * either the frame has not finished or nothing needed judging — `fit.escalate` says which.
   */
  judge: apiRenderJudgeSchema.nullable().default(null),
  /** Where this job was asked to deliver, with the names resolved at preflight. Null = Library only. */
  deliveryTarget: apiRenderDeliveryTargetResponseSchema.nullable().default(null),
  /** The Slack post for this job. Null when no destination was chosen. */
  slackDelivery: apiRenderSlackDeliverySchema.nullable().default(null),
  /** The Meta approval this job's delivery is parked on (`render_approvals`). Null when none. */
  approval: apiRenderJobApprovalSchema.nullable().default(null),
  /** Cloud finishing asked for at preflight and what it did. Absent when none was asked. */
  finish: apiRenderFinishRecordSchema.optional(),
});
export type ApiRenderJob = z.infer<typeof apiRenderJobSchema>;

export const apiRenderJobListQuerySchema = z
  .object({
    brandId: z.string().uuid(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().min(1).max(500).optional(),
    renderSetId: z.string().uuid().optional(),
    renderSetRowId: z.string().uuid().optional(),
    templateKey: z.string().min(1).optional(),
    /** With `templateKey`, that workspace's template only: a key is a number per workspace. */
    bindingId: z.string().uuid().optional(),
    status: apiRenderJobSchema.shape.status.optional(),
    batchId: z.string().uuid().optional(),
    /** Jobs pinned to this template variant (`templateRevision.variantId`), any revision of it. */
    variantId: z.string().uuid().optional(),
  })
  .strict();
export type ApiRenderJobListQuery = z.infer<typeof apiRenderJobListQuerySchema>;

export const apiRenderJobListResponseSchema = z.object({
  items: z.array(apiRenderJobSchema),
  nextCursor: z.string().nullable(),
});
export type ApiRenderJobListResponse = z.infer<typeof apiRenderJobListResponseSchema>;

export const apiRenderCallbackSchema = z
  .object({
    event: z.enum(['render.finished', 'render.error']),
    taskUID: z.string().min(1),
    render_status: z.enum(['finished', 'error']),
    request_id: z.string().nullable().optional(),
    assets: z.array(z.record(z.string(), z.unknown())).default([]),
    timestamp: z.number().int(),
    /** The farm's own stages for this job (render-trace v1), mapped from nexrender's job.timings. */
    trace: renderTraceSegmentSchema.optional(),
  })
  .passthrough();
export type ApiRenderCallback = z.infer<typeof apiRenderCallbackSchema>;

export const resolvedRenderTargetSchema = z.object({
  adAccountId: z.string().min(1),
  campaignId: z.string().min(1),
  campaignName: z.string().min(1),
  adsetId: z.string().min(1),
  adsetName: z.string().min(1),
  adStatus: z.literal('PAUSED'),
});

/**
 * The approval package a confirm will open, echoed at preflight. `warning` is not a refusal: a
 * destination with no active approver yet can still receive the package, and someone there
 * requests access from its header — but nobody can approve until they are activated.
 */
export const apiRenderApprovalSummarySchema = z.object({
  packageId: z.string().uuid(),
  destinations: z.array(
    z.object({
      id: z.string().uuid(),
      platform: z.enum(['slack', 'whatsapp']),
      name: z.string(),
      activeApprovers: z.number().int().nonnegative(),
    }),
  ),
  warning: z.string().nullable(),
});
export type ApiRenderApprovalSummary = z.infer<typeof apiRenderApprovalSummarySchema>;

export const apiRenderGuardrailFindingSchema = z.object({
  // Open on read: a code this build does not know still shows, by its message. Today's
  // codes are BRAND_COLOR_OUTSIDE_PALETTE, BRAND_PALETTE_UNKNOWN, TEMPLATE_FONT_MISSING
  // and FONT_INVENTORY_UNKNOWN. A severity it does not know reads as "Not checked".
  code: z.string().min(1),
  severity: z.enum(['block', 'warn', 'unknown']).catch('unknown'),
  message: z.string().min(1),
  variableKey: z.string().min(1).optional(),
});
export type ApiRenderGuardrailFinding = z.infer<typeof apiRenderGuardrailFindingSchema>;

export const apiRenderPreflightResponseSchema = z.object({
  confirmationToken: z.string().min(1),
  confirmationHash: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.string(),
  template: apiRenderTemplateSummarySchema,
  target: resolvedRenderTargetSchema.nullable(),
  inputKeys: z.array(z.string()),
  renderInput: apiRenderVariableMapResponseSchema.optional(),
  effects: z.literal('none'),
  // Mirrors the `test` flag frozen into the signed trigger — see apiRenderJobSchema.
  test: z.boolean().default(true),
  // The exact brand-logo pin frozen into the signed confirmation, when this
  // template declares `watermark_logo`. Echoed so the UI and a bench can SEE what
  // was locked rather than infer it from `inputKeys` — a key name proves a slot was
  // filled, not which asset filled it. Null when the template has no such slot.
  watermarkLogo: pinnedRenderAssetResponseSchema.nullable().default(null),
  /**
   * The server's own placement check over the pinned assets. Echoed so the canvas shows the
   * verdict that was actually frozen rather than the one the browser computed while typing —
   * they agree in the ordinary case, and when they do not the server's is the one that ran.
   */
  fit: apiRenderFitReportSchema.nullable().default(null),
  guardrails: z.array(apiRenderGuardrailFindingSchema).default([]),
  /** Null when nothing in this render goes to Meta, so nothing parks for approval. */
  approval: apiRenderApprovalSummarySchema.nullable().default(null),
  /**
   * Who draws this row, as signed into the confirmation: `paint` is a flat design the Backend
   * draws in the same call, `micro` the Experimental Renderer, `fleet` After Effects. Echoed so
   * a caller that must not spend a fleet render (an organic draft wearing a template) can refuse
   * before confirming. Defaulted: a server too old to say is the fleet.
   */
  engine: z.enum(['fleet', 'paint', 'micro', 'web']).default('fleet'),
});
export type ApiRenderPreflightResponse = z.infer<typeof apiRenderPreflightResponseSchema>;

export const apiRenderReadinessFindingSchema = z.object({
  code: z.string().min(1),
  severity: z.enum(['block', 'warn', 'unknown']).catch('unknown'),
  message: z.string().min(1),
  variableKey: z.string().min(1).optional(),
  rowIndexes: z.array(z.number().int().nonnegative()).min(1),
});

export const apiRenderBatchReadinessSchema = z.object({
  state: z.enum(['INCOMPLETE', 'BLOCKED', 'READY']),
  totalRows: z.number().int().nonnegative(),
  readyRows: z.number().int().nonnegative(),
  blockedRows: z.number().int().nonnegative(),
  unknownRows: z.number().int().nonnegative(),
  findings: z.array(apiRenderReadinessFindingSchema),
});
export type ApiRenderBatchReadiness = z.infer<typeof apiRenderBatchReadinessSchema>;

export const apiRenderBatchPreflightResponseSchema = z.object({
  batchId: z.string().uuid(),
  /** Every record's render — under render-advisories-v2, the ready records' only. */
  confirmationToken: z.string().min(1),
  confirmationHash: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.string(),
  template: apiRenderTemplateSummarySchema,
  target: resolvedRenderTargetSchema.nullable(),
  records: z.array(
    z.object({
      label: z.string(),
      inputKeys: z.array(z.string()),
      engine: z.enum(['fleet', 'paint', 'micro', 'web']).default('fleet'),
      // render-advisories-v2 only — absent from every other profile. The batch renders its ready
      // records: the confirmation token covers those alone, so a blocked or unchecked record
      // carries no token of its own. `blocks` is what refuses a blocked record. A status this
      // build does not know reads as not checked.
      rowIndex: z.number().int().nonnegative().optional(),
      status: z.enum(['ready', 'blocked', 'not_checked']).catch('not_checked').optional(),
      blocks: z.array(apiRenderGuardrailFindingSchema).optional(),
    }),
  ),
  readiness: apiRenderBatchReadinessSchema.default({
    state: 'READY',
    totalRows: 0,
    readyRows: 0,
    blockedRows: 0,
    unknownRows: 0,
    findings: [],
  }),
  effects: z.literal('none'),
  /** One package for the whole batch. Null when no record goes to Meta. */
  approval: apiRenderApprovalSummarySchema.nullable().default(null),
});
export type ApiRenderBatchPreflightResponse = z.infer<typeof apiRenderBatchPreflightResponseSchema>;

export const apiRenderBatchSchema = z.object({
  batchId: z.string().uuid(),
  jobs: z.array(apiRenderJobSchema),
});
export type ApiRenderBatch = z.infer<typeof apiRenderBatchSchema>;

export const apiRenderBatchShareRequestSchema = z.object({ brandId: z.string().uuid() }).strict();
export type ApiRenderBatchShareRequest = z.infer<typeof apiRenderBatchShareRequestSchema>;

/** `path` is on the Backend's origin; a caller prefixes its API base URL. */
export const apiRenderBatchShareResponseSchema = z.object({
  path: z.string().startsWith(`${API_RENDER_SHARED_ROUTE}/`),
  expiresAt: z.string(),
});
export type ApiRenderBatchShareResponse = z.infer<typeof apiRenderBatchShareResponseSchema>;

// --- AI fill ---------------------------------------------------------------------------------
//
// Rows for the render-requests grid, proposed by a model from a brief. Only scalar variables
// (text, number, boolean, enum, colour) are ever proposed: a media slot is a Library pin the
// model cannot mint, and a reserved slot is the server's. Every proposed row still goes through
// the same client validation and server preflight as a typed one — this is a draft, not a render.

export const API_RENDER_SUGGEST_ROWS_ROUTE = '/api/ai-studio/renders/suggest-rows';
export const API_RENDER_DRAFT_SOURCES_STATUS_ROUTE = '/api/ai-studio/renders/draft-sources/status';
export const API_RENDER_DRAFT_DOCUMENTS_MAX = 40;
export const API_RENDER_DRAFT_MEDIA_MAX = 40;
export const apiRenderDraftSourcesStatusRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    documentIds: z.array(z.string().uuid()).min(1).max(API_RENDER_DRAFT_DOCUMENTS_MAX),
  })
  .strict();
export type ApiRenderDraftSourcesStatusRequest = z.infer<
  typeof apiRenderDraftSourcesStatusRequestSchema
>;
export const apiRenderDraftSourcesStatusResponseSchema = z.object({
  status: z.enum(['processing', 'ready', 'error']),
});
export type ApiRenderDraftSourcesStatusResponse = z.infer<
  typeof apiRenderDraftSourcesStatusResponseSchema
>;

/**
 * What the AI button sees of the open grid — its rows, the selection, every sheet attached
 * (located in the browser, notes and colour legend included) and the set's own rules — so it can
 * change rows, not only add them. Present means "edit this grid"; absent is the draft-new-rows ask.
 */
export const API_RENDER_ASSIST_ROWS_MAX = 50;
export const API_RENDER_ASSIST_TABLES_MAX = 8;
export const API_RENDER_ASSIST_TABLE_ROWS_MAX = 200;
export const apiRenderAssistTableSchema = z
  .object({
    name: z.string().max(200),
    headers: z.array(z.string().max(200)).max(100),
    rows: z
      .array(z.record(z.string().max(200), z.string().max(500)))
      .max(API_RENDER_ASSIST_TABLE_ROWS_MAX),
    notes: z.array(z.string().max(300)).max(40).default([]),
    legend: z.record(z.string().max(100), z.string().max(7)).default({}),
  })
  .strict();
export type ApiRenderAssistTable = z.infer<typeof apiRenderAssistTableSchema>;
export const apiRenderAssistGridSchema = z
  .object({
    rows: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            parentId: z.string().uuid().nullable(),
            label: z.string().max(200),
            outputIds: z.array(z.string().min(1)).max(20),
            /** Effective values, inheritance resolved — what the row renders. */
            values: apiRenderVariableMapSchema,
          })
          .strict(),
      )
      .max(API_RENDER_ASSIST_ROWS_MAX),
    selection: z.array(z.string().uuid()).max(API_RENDER_ASSIST_ROWS_MAX).default([]),
    tables: z.array(apiRenderAssistTableSchema).max(API_RENDER_ASSIST_TABLES_MAX).default([]),
    /** The set's description — where a team writes its rules ("red box on the higher odd"). */
    setDescription: z.string().max(4000).nullable().default(null),
    /** Map the attached sheet's columns instead of changing rows. */
    mapColumns: z.boolean().default(false),
  })
  .strict();
export type ApiRenderAssistGrid = z.infer<typeof apiRenderAssistGridSchema>;

const assistRowIds = z.array(z.string().uuid()).min(1).max(API_RENDER_ASSIST_ROWS_MAX);
const assistScalar = z.union([z.string().max(2000), z.number(), z.boolean()]);
/**
 * One change the AI button asks the grid to make, already checked against the contract. The grid
 * applies a whole answer as ONE undo step; nothing here renders.
 */
export const apiRenderAssistOpSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('set'),
    rowIds: assistRowIds,
    key: apiRenderVariableKeySchema,
    value: assistScalar,
  }),
  z.object({
    op: z.literal('add_rows'),
    rows: z
      .array(
        z.object({
          /** Names this new row for a later row's parentRef. */
          ref: z.string().min(1).max(40),
          /** An existing row id or an earlier new row's ref; null for a new root. */
          parentRef: z.string().min(1).max(40).nullable(),
          label: z.string().min(1).max(200),
          overrides: apiRenderVariableMapResponseSchema,
          outputIds: z.array(z.string().min(1)).max(20).default([]),
        }),
      )
      .min(1)
      .max(API_RENDER_ASSIST_ROWS_MAX),
  }),
  z.object({ op: z.literal('delete_rows'), rowIds: assistRowIds }),
  z.object({
    op: z.literal('set_outputs'),
    rowIds: assistRowIds,
    outputIds: z.array(z.string().min(1)).min(1).max(20),
  }),
  z.object({
    op: z.literal('rename'),
    rowId: z.string().uuid(),
    label: z.string().min(1).max(200),
  }),
  z.object({ op: z.literal('select'), rowIds: assistRowIds }),
  z.object({
    op: z.literal('map'),
    mapping: forgeImportMappingSchema.pick({
      columns: true,
      label: true,
      outputs: true,
      decimals: true,
      kits: true,
    }),
  }),
]);
export type ApiRenderAssistOp = z.infer<typeof apiRenderAssistOpSchema>;

export const API_RENDER_SUGGEST_ROWS_MAX = 20;
/** Variations drafted under each new row. Rows and their variations together stay within the max. */
export const API_RENDER_SUGGEST_FORKS_MAX = 4;

export const apiRenderSuggestRowsRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    bindingId: bindingIdField,
    templateKey: z.string().min(1),
    contractHash: z.string().min(1),
    prompt: z.string().trim().max(2000),
    count: z.number().int().min(1).max(API_RENDER_SUGGEST_ROWS_MAX).default(5),
    /** Count is a ceiling; the model chooses the useful rows and variations. */
    autoCount: z.boolean().default(false),
    documentIds: z.array(z.string().uuid()).max(API_RENDER_DRAFT_DOCUMENTS_MAX).default([]),
    mediaAssetIds: z.array(z.string().uuid()).max(API_RENDER_DRAFT_MEDIA_MAX).default([]),
    /** Variations drafted under each new row, each changing one or two of its values. */
    forksPerRow: z.number().int().min(0).max(API_RENDER_SUGGEST_FORKS_MAX).default(0),
    /**
     * The saved set these rows will join. The server reads it itself (brand-scoped) so the draft
     * sees the set's name, description and existing rows — and does not repeat them.
     */
    renderSetId: z.string().uuid().optional(),
    /** Values to keep across every proposed row — a product already chosen, a fixed price. */
    seed: apiRenderVariableMapSchema.optional(),
    /** Only these may change — "vary only the headline". Absent means every proposable one. */
    varyKeys: z.array(apiRenderVariableKeySchema).min(1).optional(),
    /** Draft variations OF this row: the new rows are its children and say only what they change. */
    parent: z
      .object({
        id: z.string().uuid(),
        label: z.string().min(1).max(200),
        values: apiRenderVariableMapSchema,
      })
      .strict()
      .optional(),
    grid: apiRenderAssistGridSchema.optional(),
  })
  .strict()
  .refine(
    (request) =>
      request.prompt.length > 0 ||
      request.documentIds.length + request.mediaAssetIds.length > 0 ||
      (request.grid?.tables.length ?? 0) > 0,
    {
      message: 'A brief or uploaded file is required',
      path: ['prompt'],
    },
  )
  .refine((request) => request.count * (1 + request.forksPerRow) <= API_RENDER_SUGGEST_ROWS_MAX, {
    message: `Rows and their variations together are at most ${API_RENDER_SUGGEST_ROWS_MAX}`,
    path: ['forksPerRow'],
  })
  .refine((request) => !request.parent || request.forksPerRow === 0, {
    message: 'Variations of a row are drafted one level at a time',
    path: ['forksPerRow'],
  });
export type ApiRenderSuggestRowsRequest = z.infer<typeof apiRenderSuggestRowsRequestSchema>;

/**
 * The written rules every drafted row is checked against before the draft is answered. A rule is
 * something a reader can verify from the row's own text, never taste: Laya (the self-hosted
 * decision model) has none, and was measured to have none.
 *
 *   names_offer     the copy names the product the row's picture or locked data shows
 *   fits_role       each value is the same kind of text as its slot's designer sample
 *   brand_language  the copy is written in the brand's language
 *
 * The brand's avoid_themes are NOT a gate rule here: measured, Laya's "this states the theme"
 * flags were right at most 2 times in 3 at any bar and flooded plain product copy. That check
 * belongs to the brand compliance verifier.
 */
export const API_RENDER_ROW_GATE_RULES = ['names_offer', 'fits_role', 'brand_language'] as const;
export const apiRenderRowGateRuleSchema = z.enum(API_RENDER_ROW_GATE_RULES);
export type ApiRenderRowGateRule = z.infer<typeof apiRenderRowGateRuleSchema>;

export const apiRenderRowGateCheckSchema = z.object({
  rule: apiRenderRowGateRuleSchema,
  /** The variable key (fits_role); null for a row-wide rule. */
  subject: z.string().nullable(),
  /**
   * P(the rule holds). Null when code decided it (a number where the sample is a price, the
   * language of the copy's own words).
   */
  probability: z.number().min(0).max(1).nullable(),
  verdict: z.enum(['pass', 'fail', 'unsure']),
});
export type ApiRenderRowGateCheck = z.infer<typeof apiRenderRowGateCheckSchema>;

export const apiRenderRowGateSchema = z.object({
  /**
   * passed: every check passed. flagged: a rule failed, still, after one rewrite. unsure: nothing
   * failed but something could not be decided. unavailable: the checker did not answer — the row
   * is NOT checked, and must never be read as passed.
   */
  status: z.enum(['passed', 'flagged', 'unsure', 'unavailable']),
  /** The row failed a rule and was rewritten once with that rule named. */
  regenerated: z.boolean(),
  checks: z.array(apiRenderRowGateCheckSchema),
  /** Why the checker could not judge this row; null otherwise. */
  reason: z.string().nullable(),
});
export type ApiRenderRowGate = z.infer<typeof apiRenderRowGateSchema>;

const documentEvidenceSchema = z
  .object({
    kind: z.literal('document'),
    documentId: z.string().uuid(),
    name: z.string().min(1),
    excerpt: z.string().min(1).max(500),
    sheet: z.string().min(1).optional(),
  })
  .strict();
const mediaEvidenceSchema = z
  .object({ kind: z.literal('media'), assetId: z.string().uuid() })
  .strict();
export const forgeRowEvidenceSchema = z.discriminatedUnion('kind', [
  documentEvidenceSchema,
  mediaEvidenceSchema,
]);
export type ForgeRowEvidence = z.infer<typeof forgeRowEvidenceSchema>;
export const forgeRowEvidenceMapSchema = z.record(
  apiRenderVariableKeySchema,
  forgeRowEvidenceSchema,
);
/** Read side: rides a render-set row that is saved back, so unknown keys are kept (see the pin's). */
export const forgeRowEvidenceMapResponseSchema = z.record(
  apiRenderVariableKeySchema,
  z.discriminatedUnion('kind', [
    documentEvidenceSchema.passthrough(),
    mediaEvidenceSchema.passthrough(),
  ]),
);

export const apiRenderSuggestRowsResponseSchema = z.object({
  /**
   * Rows as a render set stores them: ids minted by the server, variations pointing at their row
   * (or at the request's `parent`), `overrides` only what each one sets. No formats: a new root
   * renders every format, a variation inherits its parent's.
   */
  rows: z.array(
    z.object({
      id: z.string().uuid(),
      parentId: z.string().uuid().nullable(),
      label: z.string().min(1).max(200),
      overrides: apiRenderVariableMapResponseSchema,
      evidence: forgeRowEvidenceMapResponseSchema.optional(),
      /** Absent only from a server older than the gate. */
      gate: apiRenderRowGateSchema.optional(),
    }),
  ),
  /** The Library assets the rows picked, so a grid can show them without looking each one up. */
  assets: z.array(mediaAssetSchema).default([]),
  /** What the model proposed that was dropped, and why — surfaced, never silent. */
  dropped: z.array(z.string()).default([]),
  /** What nothing could fill: a picture slot with no Library match, a required value left blank. */
  unfilled: z.array(z.string()).default([]),
  /** A source was too large to read in full, or has no matching template slot. */
  sourceWarnings: z.array(z.string()).default([]),
  /** Answering a `grid`: the changes to apply, in order. Absent on a draft. */
  ops: z.array(apiRenderAssistOpSchema).optional(),
  /** One or two sentences on what changed, said to the person. */
  reply: z.string().max(2000).optional(),
  /** Every rule the answer inferred rather than read ("red box on the higher odd"). */
  assumptions: z.array(z.string().max(500)).max(20).optional(),
  /** What was asked and could not be done, by name ("Card A is not in this CSV"). */
  cannot: z.array(z.string().max(500)).max(20).optional(),
});
export type ApiRenderSuggestRowsResponse = z.infer<typeof apiRenderSuggestRowsResponseSchema>;

// --- Delivery destinations ---------------------------------------------------------------------
//
// Where a render can go besides the Library. Slack destinations are the brand's own
// `chat_destinations` rows; the channel list is scoped to the Slack workspaces connected to the
// brand, each with its own token, never a global bot token — that would show one tenant another
// tenant's channels.

export const apiRenderDeliveryDestinationSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(['client', 'ops', 'alerts', 'dm']),
  channelId: z.string().min(1),
  channelName: z.string(),
  // Optional only because the Frontend deploys first; the Backend always sends it — a brand
  // can bind several workspaces.
  workspaceName: z.string().nullable().optional(),
  // Who can decide in this room today, so a Settings hub asks once instead of three times.
  // Optional for the same reason as `workspaceName`: the Frontend ships before the Backend
  // that fills them.
  activeApprovers: z.number().int().nonnegative().optional(),
  requestedApprovers: z.number().int().nonnegative().optional(),
});
export type ApiRenderDeliveryDestination = z.infer<typeof apiRenderDeliveryDestinationSchema>;

export const apiRenderDeliveryDestinationsResponseSchema = z.object({
  slack: z.object({
    state: z.enum(['ready', 'not_installed', 'not_connected']),
    workspaceName: z.string().nullable(),
    destinations: z.array(apiRenderDeliveryDestinationSchema),
  }),
  meta: z.object({
    connected: z.boolean(),
    /** The brand's assigned account — what the ad picker opens on. */
    adAccountId: z.string().nullable(),
    adAccountName: z.string().nullable(),
    /** Every Meta account linked to the brand, the assigned one included; any can be picked. */
    adAccounts: z
      .array(z.object({ id: z.string().min(1), name: z.string().nullable() }))
      .default([]),
  }),
});
export type ApiRenderDeliveryDestinationsResponse = z.infer<
  typeof apiRenderDeliveryDestinationsResponseSchema
>;

export const apiRenderSlackChannelSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  isPrivate: z.boolean(),
  isMember: z.boolean(),
  workspaceName: z.string().nullable().optional(),
});
export type ApiRenderSlackChannel = z.infer<typeof apiRenderSlackChannelSchema>;

export const apiRenderSlackChannelListResponseSchema = z.object({
  workspaceName: z.string().nullable(),
  channels: z.array(apiRenderSlackChannelSchema),
});
export type ApiRenderSlackChannelListResponse = z.infer<
  typeof apiRenderSlackChannelListResponseSchema
>;

export const apiRenderCreateDeliveryDestinationRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    // No `dm`: a dm row is addressed by `connection_id`, and the `chat_destinations_addressed`
    // CHECK refuses one without it — so an added `dm` room could never be posted to.
    role: z.enum(['ops', 'client', 'alerts']),
    channelId: z.string().min(1),
  })
  .strict();
export type ApiRenderCreateDeliveryDestinationRequest = z.infer<
  typeof apiRenderCreateDeliveryDestinationRequestSchema
>;

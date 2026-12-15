import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';

import { hexColorSchema } from './_shared';
import {
  BRAND_BIBLE_SECTIONS,
  type BrandDna,
  brandDnaBannedWords,
  renderBrandBibleMarkdown,
  toBrandDna,
} from './brand-dna';
import type { BrandReportResult } from './brand-report';
import { emojiUsageSchema } from './brand-voice';
import type { BrandPalette, BrandTypography } from './website-summary';

// The brand.md token primitive — the machine-readable head of brand.md (YAML
// front matter). It is a SUPERSET brand primitive: visual tokens (colors,
// typography, logo, imagery) ground media generation; voice/personality/audience
// ground copy. Every creative consumer reads THIS instead of re-deriving brand
// identity from scattered columns. The markdown body below the front matter is the
// existing tiered Brand Book (renderBrandBibleMarkdown). The tokens are the
// normative values; the prose body provides human-readable context.

const canonicalHex = (value: unknown): unknown =>
  typeof value === 'string' ? `#${value.trim().replace(/^#+/, '').toLowerCase()}` : value;

export const brandColorRoleEnum = z.enum(['primary', 'secondary', 'accent', 'background', 'text']);
export type BrandColorRole = z.infer<typeof brandColorRoleEnum>;

// VISUAL token. `value` is canonicalized to lowercase `#rrggbb` so a mis-cased
// scraped hex and a hand-typed one compare equal downstream.
export const brandColorTokenSchema = z.object({
  value: z.preprocess(canonicalHex, hexColorSchema),
  role: brandColorRoleEnum.optional(),
  name: z.string().min(1).max(120).optional(),
});
export type BrandColorToken = z.infer<typeof brandColorTokenSchema>;

export const brandFontRoleEnum = z.enum(['display', 'body']);

// VISUAL token — fonts for text rendered ON creatives (not website chrome).
export const brandFontTokenSchema = z.object({
  family: z.string().min(1).max(240),
  role: brandFontRoleEnum.optional(),
  note: z.string().min(1).max(240).optional(),
});
export type BrandFontToken = z.infer<typeof brandFontTokenSchema>;

export const brandLogoTreatmentEnum = z.enum(['palette-only', 'logo']);

// VISUAL token. `treatment_default` mirrors decideBrandTreatment's "align with
// brand vision, not always slap the logo" default.
export const brandLogoTokenSchema = z.object({
  storage_path: z.string().min(1).nullable().default(null),
  treatment_default: brandLogoTreatmentEnum.default('palette-only'),
});
export type BrandLogoToken = z.infer<typeof brandLogoTokenSchema>;

// COPY + media tone token.
export const brandVoiceTokenSchema = z.object({
  tone: z.string().min(1).max(420).optional(),
  style: z.string().min(1).max(900).optional(),
  emoji_usage: emojiUsageSchema.optional(),
  power_verbs: z.array(z.string().min(1).max(60)).max(22).default([]),
  banned_words: z.array(z.string().min(1).max(90)).max(30).default([]),
});
export type BrandVoiceToken = z.infer<typeof brandVoiceTokenSchema>;

export const brandPersonalityTokenSchema = z.object({
  archetype: z.string().min(1).max(120).optional(),
  traits: z.array(z.string().min(1).max(60)).max(12).default([]),
  descriptors: z.array(z.string().min(1).max(90)).max(12).default([]),
});
export type BrandPersonalityToken = z.infer<typeof brandPersonalityTokenSchema>;

// VISUAL token — creative-direction anchors. LLM-authored, filled asynchronously
// (left null by the deterministic extraction; populated by the deep prose pass).
export const brandImageryTokenSchema = z.object({
  creative_direction: z.array(z.string().min(1).max(300)).max(12).default([]),
  mood: z.array(z.string().min(1).max(90)).max(12).default([]),
  avoid: z.array(z.string().min(1).max(300)).max(12).default([]),
});
export type BrandImageryToken = z.infer<typeof brandImageryTokenSchema>;

export const brandAudienceTokenSchema = z.object({
  primary_summary: z.string().min(1).max(900).optional(),
  anchors: z.array(z.string().min(1).max(180)).max(12).default([]),
});
export type BrandAudienceToken = z.infer<typeof brandAudienceTokenSchema>;

// Durable per-brand defaults for headless image and slide generation.
export const brandGenerationPreferencesSchema = z.object({
  number_slides: z.boolean().default(false),
  avoid_colors: z.array(z.preprocess(canonicalHex, hexColorSchema)).max(24).default([]),
  additional_guidance: z.string().max(1200).optional(),
});
export type BrandGenerationPreferences = z.infer<typeof brandGenerationPreferencesSchema>;

// Strips unknown keys (does not reject), matching the DESIGN.md spec's
// "accept unknown content, don't error" stance — a user-added custom key is
// dropped rather than failing the whole document.
export const brandMdTokensSchema = z.object({
  schema_version: z.literal(1).default(1),
  brand_name: z.string().min(1).max(240),
  colors: z.array(brandColorTokenSchema).max(24).default([]),
  typography: z.array(brandFontTokenSchema).max(12).default([]),
  logo: brandLogoTokenSchema.nullable().default(null),
  voice: brandVoiceTokenSchema.nullable().default(null),
  personality: brandPersonalityTokenSchema.nullable().default(null),
  imagery: brandImageryTokenSchema.nullable().default(null),
  audience: brandAudienceTokenSchema.nullable().default(null),
  generation: brandGenerationPreferencesSchema.nullable().optional(),
});
export type BrandMdTokens = z.infer<typeof brandMdTokensSchema>;

export interface ParsedBrandMd {
  // Null when there is no front matter or it fails to parse/validate — callers
  // then treat the whole document as prose body (never an exception).
  tokens: BrandMdTokens | null;
  body: string;
  raw: string;
}

// Matches a leading `---\n … \n---\n` fence at the very top of the document.
const FRONT_MATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;

export function parseBrandMd(input: string): ParsedBrandMd {
  const match = FRONT_MATTER_RE.exec(input);
  if (!match) return { tokens: null, body: input, raw: input };
  try {
    const parsed = brandMdTokensSchema.safeParse(parseYaml(match[1]));
    if (!parsed.success) return { tokens: null, body: input, raw: input };
    return { tokens: parsed.data, body: input.slice(match[0].length), raw: input };
  } catch {
    return { tokens: null, body: input, raw: input };
  }
}

// Shared FE↔BE edit boundary. Prose-only documents remain valid, but once a
// front-matter fence is present it must preserve a usable structured token set.
// This prevents an invalid manual edit from silently nulling the Brand Book
// fields that generation and settings cards consume.
export const brandMdSaveRequestSchema = z
  .object({
    brand_md: z.string().min(1).max(200_000),
    // The brand_md_version the edit started from; the save is refused if the doc moved since.
    expected_updated_at: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.brand_md.trimStart().startsWith('---') && !parseBrandMd(value.brand_md).tokens) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['brand_md'],
        message: 'brand.md front matter is invalid',
      });
    }
  });
export type BrandMdSaveRequest = z.infer<typeof brandMdSaveRequestSchema>;

// What the Brand Brain writes ONLY as prose in the body: whole sections (positioning,
// pillars, promise) and three `Prefix: a; b` lines of the Voice section, read back with the
// registry's own headings and the prefixes its Voice renderer writes. Null = not in the body.
export type BrandMdBodyFacts = {
  sections: Record<'positioning' | 'brand_pillars' | 'promise', string[] | null>;
  dos: string[] | null;
  donts: string[] | null;
  avoid_themes: string[] | null;
};

/**
 * The Brand Brain's prose facts, read out of a brand.md body. Null when the body carries
 * none of the Brand Book's headings — it is the user's own prose then, not a Brand Book.
 */
export function readBrandMdBody(body: string): BrandMdBodyFacts | null {
  const lines = body.split('\n').map((line) => line.trimEnd());
  if (!BRAND_BIBLE_SECTIONS.some((section) => lines.includes(section.title))) return null;
  const section = (id: string): string[] | null => {
    const title = BRAND_BIBLE_SECTIONS.find((candidate) => candidate.id === id)?.title;
    const start = title ? lines.indexOf(title) : -1;
    if (start === -1) return null;
    const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
    return lines
      .slice(start + 1, end === -1 ? undefined : end)
      .map((line) => line.trim())
      .filter(Boolean);
  };
  const voice = section('voice') ?? [];
  // A brand book edited in Spanish or Portuguese keeps its own labels ("No hacer:"); reading
  // only the English ones dropped those rules from the brand profile.
  const list = (...prefixes: string[]) => {
    for (const line of voice) {
      const prefix = prefixes.find((candidate) => line.startsWith(candidate));
      if (prefix)
        return line
          .slice(prefix.length)
          .split(';')
          .map((item) => item.trim())
          .filter(Boolean);
    }
    return null;
  };
  return {
    sections: {
      positioning: section('positioning'),
      brand_pillars: section('brand_pillars'),
      promise: section('promise'),
    },
    dos: list('Do: ', 'Hacer: ', 'Fazer: ', 'Faça: '),
    donts: list("Don't: ", 'No hacer: ', 'Não fazer: ', 'Não faça: '),
    avoid_themes: list('Avoid themes: ', 'Temas a evitar: '),
  };
}

function omitEmpty<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) continue;
    if (typeof value === 'string' && value.length === 0) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key] = value;
  }
  return out as Partial<T>;
}

// Build the plain object emitted as YAML — populated fields only, in a fixed key
// order so serialization is deterministic (idempotent round-trips).
function tokensToPlain(tokens: BrandMdTokens): Record<string, unknown> {
  const out: Record<string, unknown> = {
    schema_version: tokens.schema_version,
    brand_name: tokens.brand_name,
  };
  if (tokens.colors.length > 0)
    out.colors = tokens.colors.map((c) =>
      omitEmpty({ value: c.value, role: c.role, name: c.name }),
    );
  if (tokens.typography.length > 0)
    out.typography = tokens.typography.map((f) =>
      omitEmpty({ family: f.family, role: f.role, note: f.note }),
    );
  if (tokens.logo) {
    const logo = omitEmpty({
      storage_path: tokens.logo.storage_path,
      treatment_default: tokens.logo.treatment_default,
    });
    if (Object.keys(logo).length > 0) out.logo = logo;
  }
  if (tokens.voice) {
    const voice = omitEmpty({
      tone: tokens.voice.tone,
      style: tokens.voice.style,
      emoji_usage: tokens.voice.emoji_usage,
      power_verbs: tokens.voice.power_verbs,
      banned_words: tokens.voice.banned_words,
    });
    if (Object.keys(voice).length > 0) out.voice = voice;
  }
  if (tokens.personality) {
    const personality = omitEmpty({
      archetype: tokens.personality.archetype,
      traits: tokens.personality.traits,
      descriptors: tokens.personality.descriptors,
    });
    if (Object.keys(personality).length > 0) out.personality = personality;
  }
  if (tokens.imagery) {
    const imagery = omitEmpty({
      creative_direction: tokens.imagery.creative_direction,
      mood: tokens.imagery.mood,
      avoid: tokens.imagery.avoid,
    });
    if (Object.keys(imagery).length > 0) out.imagery = imagery;
  }
  if (tokens.audience) {
    const audience = omitEmpty({
      primary_summary: tokens.audience.primary_summary,
      anchors: tokens.audience.anchors,
    });
    if (Object.keys(audience).length > 0) out.audience = audience;
  }
  if (tokens.generation) {
    const generation = omitEmpty({
      number_slides: tokens.generation.number_slides,
      avoid_colors: tokens.generation.avoid_colors,
      additional_guidance: tokens.generation.additional_guidance,
    });
    if (Object.keys(generation).length > 0) out.generation = generation;
  }
  return out;
}

export function serializeBrandMd(args: { tokens: BrandMdTokens; body: string }): string {
  const frontMatter = stringifyYaml(tokensToPlain(args.tokens), { lineWidth: 0 });
  return `---\n${frontMatter}---\n${args.body}`;
}

// brand.md = token front matter + the existing tiered Brand Book body. The body
// defaults to renderBrandBibleMarkdown(result); callers pass bodyOverride to
// preserve a user-edited body across regeneration.
export function assembleBrandMd(args: {
  tokens: BrandMdTokens;
  result: BrandReportResult;
  bodyOverride?: string;
}): string {
  return serializeBrandMd({
    tokens: args.tokens,
    body: args.bodyOverride ?? renderBrandBibleMarkdown(args.result),
  });
}

const COLOR_ROLES = brandColorRoleEnum.options;

/**
 * The brand's colours as role-tagged tokens, from a palette or a bare kit list.
 *
 * Exported because the burn-in's ink chain (design-system/typeResolution.ts) reads the
 * SAME shapes from the kit and the scrape. A second copy of this mapping is how "the kit
 * says navy" and "the piece is navy" stop meaning the same thing.
 */
export function extractBrandColorTokens(
  palette: BrandPalette | null | undefined,
  kitColors: readonly string[],
): Array<{ value: string; role: BrandColorRole }> {
  const fromPalette = COLOR_ROLES.flatMap((role) => {
    const value = palette?.[role];
    return typeof value === 'string' && value.trim().length > 0 ? [{ value, role }] : [];
  });
  if (fromPalette.length > 0) return fromPalette;
  return kitColors
    .filter((value) => typeof value === 'string' && value.trim().length > 0)
    .slice(0, COLOR_ROLES.length)
    .map((value, index) => ({ value, role: COLOR_ROLES[index] }));
}

/** `primary -> display`, `secondary -> body`. The one place that mapping is written. */
export function extractBrandFontTokens(
  typography: BrandTypography | null | undefined,
): Array<{ family: string; role: 'display' | 'body' }> {
  const out: Array<{ family: string; role: 'display' | 'body' }> = [];
  if (typography?.primary) out.push({ family: typography.primary, role: 'display' });
  if (typography?.secondary) out.push({ family: typography.secondary, role: 'body' });
  return out;
}

/**
 * The DNA's voice as a brand.md voice token — the shape every `<brand_book>` renderer takes.
 * Generation reads voice through this (never through `brand_tokens.voice` on its own), so
 * the voice line in a prompt and the list `checkBrandVoice` enforces are the same list.
 */
export function brandVoiceTokenFromDna(dna: BrandDna): BrandVoiceToken | null {
  const tone = dna.voice?.tone ?? undefined;
  const style = dna.voice?.voice_style ?? undefined;
  const emoji_usage =
    dna.guidelines?.formatting?.emoji_usage ?? dna.voice?.emoji_usage ?? undefined;
  const power_verbs = dna.voice?.power_verbs ?? [];
  const banned_words = brandDnaBannedWords(dna);
  if (!tone && !style && !emoji_usage && power_verbs.length === 0 && banned_words.length === 0)
    return null;
  return brandVoiceTokenSchema.parse({ tone, style, emoji_usage, power_verbs, banned_words });
}

function extractPersonality(dna: BrandDna): z.input<typeof brandPersonalityTokenSchema> | null {
  const personality = dna.strategy?.personality;
  if (!personality) return null;
  return {
    archetype: personality.archetype ?? undefined,
    traits: personality.traits ?? [],
    descriptors: personality.descriptors ?? [],
  };
}

function extractAudience(dna: BrandDna): z.input<typeof brandAudienceTokenSchema> | null {
  const primary_summary = dna.audience?.summary ?? undefined;
  const anchors = dna.brand_pillars ?? [];
  if (!primary_summary && anchors.length === 0) return null;
  return { primary_summary, anchors };
}

// Deterministic projection of the report into tokens — NEVER invents values
// (no hex/typography is produced that the report/kit didn't carry). `imagery`
// is left null for the asynchronous LLM prose pass to fill.
export function extractBrandTokens(
  result: BrandReportResult,
  kit?: { colors?: string[]; logoPath?: string | null },
): BrandMdTokens {
  const dna = toBrandDna(result);
  const logoPath = kit?.logoPath ?? null;
  return brandMdTokensSchema.parse({
    schema_version: 1,
    brand_name: dna.brand_name,
    colors: extractBrandColorTokens(dna.palette, kit?.colors ?? []),
    typography: extractBrandFontTokens(dna.typography),
    logo: logoPath ? { storage_path: logoPath, treatment_default: 'palette-only' } : null,
    voice: brandVoiceTokenFromDna(dna),
    personality: extractPersonality(dna),
    imagery: null,
    audience: extractAudience(dna),
  });
}

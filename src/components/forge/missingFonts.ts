import type { ApiRenderTemplateFont, TemplateFontStatus } from '@continuum/contracts';

// A render the Backend refused because the render engine lacks a face (cq B61), read as the faces
// it names. The refusal is `render_fonts_missing` with `missingFonts` ("A, B") on its body; an
// older path refuses `render_brand_guardrail_blocked` with one `TEMPLATE_FONT_MISSING` finding per
// face. Either way a screen names the faces and offers the two ways past them — upload them, or
// accept rendering with a replacement (`acceptMissingFonts`) — without parsing the sentence.

const GUARDRAIL_FACE = /^(.+?) is required by the template\b/;

type RefusalLike = {
  code?: string | null;
  message?: string;
  payload?: Record<string, unknown> | null;
};

const asRefusal = (error: unknown): RefusalLike | null =>
  error && typeof error === 'object' ? (error as RefusalLike) : null;

const namesOf = (value: unknown): string[] => {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return [
    ...new Set(
      list.flatMap((name) => (typeof name === 'string' && name.trim() ? [name.trim()] : [])),
    ),
  ];
};

/**
 * The faces a refused render names, or null when the refusal is not about faces. An empty list
 * means it is about faces but named none (an old server): the caller falls back to the faces the
 * template's contract says are not held.
 */
export function missingFontsOfRefusal(error: unknown): string[] | null {
  const refusal = asRefusal(error);
  if (!refusal) return null;
  const payload = refusal.payload ?? {};
  const code = refusal.code ?? (typeof payload.error === 'string' ? payload.error : undefined);
  if (code === 'render_fonts_missing' || refusal.message === 'render_fonts_missing')
    return namesOf(payload.missingFonts);
  if (code !== 'render_brand_guardrail_blocked' || !Array.isArray(payload.guardrails)) return null;
  const blocking = payload.guardrails.filter(
    (finding): finding is { code: string; severity?: string; message?: string } =>
      Boolean(finding) &&
      typeof finding === 'object' &&
      typeof (finding as { code?: unknown }).code === 'string' &&
      ((finding as { severity?: unknown }).severity ?? 'block') === 'block',
  );
  if (!blocking.length || !blocking.every((finding) => finding.code === 'TEMPLATE_FONT_MISSING'))
    return null;
  return namesOf(
    blocking.flatMap((finding) => GUARDRAIL_FACE.exec(finding.message ?? '')?.[1] ?? []),
  );
}

/** The faces a template's contract or font check says nobody holds, sorted and once each. */
export function unheldFonts(
  fonts: ReadonlyArray<Pick<ApiRenderTemplateFont | TemplateFontStatus, 'family' | 'held'>>,
): string[] {
  return [...new Set(fonts.filter((font) => !font.held).map((font) => font.family))].sort();
}

/** What a person reads about one face in the Fonts check: missing, held, or held as another. */
export type FontFaceState = 'missing' | 'held' | 'substituted' | 'packaged';

export function fontFaceState(font: Pick<TemplateFontStatus, 'held' | 'via'>): FontFaceState {
  if (!font.held) return 'missing';
  if (font.via === 'substitute') return 'substituted';
  if (font.via === 'package') return 'packaged';
  return 'held';
}

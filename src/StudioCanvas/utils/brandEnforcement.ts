// Canvas-side helpers for brand-book and creative-skill enforcement on
// generation nodes. The stored values are `brandBookPieces` and `skillIds` on
// node data; these helpers give brandBookPieces default-ON semantics (undefined
// ⇒ the canvas's light book: colors and imagery) and the toggle logic the grounding
// popover uses for both. The Backend renders the tagged pieces into an authoritative
// forced block (App/ai-studio/services/brand-enforcement.ts).

import {
  type BrandBookPieceKind,
  type BrandDirectionPiece,
  type BrandMdTokens,
  CANVAS_VISUAL_PIECES,
  type DesignSection,
  expandBrandBookPieces,
} from '@continuum/contracts';
import type { useTranslations } from 'next-intl';
import {
  type BrandBookPiecePresentation,
  presentBrandBookPiece,
} from '@/lib/brands/generationConfigPresentation';

/** The canvas's translator; without one these helpers keep their English wording. */
type StudioText = ReturnType<typeof useTranslations<'studio'>>;

export { BRAND_BOOK_PIECE_LABELS } from '@/lib/brands/generationConfigPresentation';

// The whole book: what the master toggle and "Enforce brand book on selection" write.
export const FULL_BRAND_BOOK_PIECES: BrandBookPieceKind[] = ['full'];

// Manual and proposed visual nodes start with the same two cues.
const CANVAS_DEFAULT_PIECES: BrandBookPieceKind[] = [...CANVAS_VISUAL_PIECES];

// The concrete pieces in canonical order (no "full"). Sourced from the contract so
// FE and BE agree on the set.
export const CONCRETE_BRAND_BOOK_PIECES = expandBrandBookPieces(['full']);

export type BrandBookMode = 'full' | 'light' | 'off' | 'custom';

export function brandBookMode(pieces: BrandBookPieceKind[] | undefined): BrandBookMode {
  if (!isBrandEnforced(pieces)) return 'off';
  if (isEntireBookEnforced(pieces)) return 'full';
  // Both sides come back in canonical order, so the joined lists compare as sets.
  return enforcedConcretePieces(pieces).join() ===
    expandBrandBookPieces(CANVAS_DEFAULT_PIECES).join()
    ? 'light'
    : 'custom';
}

/** "Full" / "Light" / "Off" / "2 pieces" — short enough for the node chip. */
export function brandBookModeLabel(
  pieces: BrandBookPieceKind[] | undefined,
  translate?: StudioText,
): string {
  const mode = brandBookMode(pieces);
  if (translate) {
    const count = mode === 'custom' ? enforcedConcretePieces(pieces).length : 0;
    return translate('groundingBrandMode', { mode, count });
  }
  if (mode === 'custom') {
    const count = enforcedConcretePieces(pieces).length;
    return `${count} ${count === 1 ? 'piece' : 'pieces'}`;
  }
  return { full: 'Full', light: 'Light', off: 'Off' }[mode];
}

const BRAND_BOOK_PIECE_LABELS_LOWER: Record<BrandBookPieceKind, string> = {
  full: 'the whole brand book',
  colors: 'colors',
  typography: 'type',
  voice: 'voice',
  imagery: 'imagery',
  personality: 'personality',
  audience: 'audience',
  logo: 'logo',
};

/** What the mode means, for a tooltip or a header's muted half. */
export function brandBookModeDetail(
  pieces: BrandBookPieceKind[] | undefined,
  translate?: StudioText,
): string {
  const mode = brandBookMode(pieces);
  if (translate) {
    if (mode === 'off') return translate('groundingBrandOff');
    const shown = mode === 'full' ? (['full'] as const) : enforcedConcretePieces(pieces);
    return shown.map((piece) => translate('brandBookPieceLower', { kind: piece })).join(', ');
  }
  if (mode === 'full') return 'the whole brand book';
  if (mode === 'off') return 'no brand guidance';
  return enforcedConcretePieces(pieces)
    .map((piece) => BRAND_BOOK_PIECE_LABELS_LOWER[piece])
    .join(', ');
}

/**
 * The label on the node's grounding chip: the brand-book mode first ("Brand · Light"),
 * then any narrowed creative direction and picked skills.
 *
 * `directionCount` is `null` when the caller expressed no preference, which is the
 * tri-state's "everything the plan admits" and needs no badge. A number means the user
 * narrowed it, and a narrowing nobody can see is a control nobody trusts.
 */
export function groundingChipLabel(
  pieces: BrandBookPieceKind[] | undefined,
  skillCount: number,
  directionCount: number | null = null,
  translate?: StudioText,
): string {
  if (translate) {
    const parts = [
      translate('groundingChipBrand', { mode: brandBookModeLabel(pieces, translate) }),
    ];
    if (directionCount !== null) {
      parts.push(translate('groundingChipDirection', { count: directionCount }));
    }
    if (skillCount > 0) parts.push(translate('groundingChipSkills', { count: skillCount }));
    return parts.join(' · ');
  }
  const parts = [`Brand · ${brandBookModeLabel(pieces)}`];
  if (directionCount !== null) parts.push(`Direction ${directionCount}`);
  if (skillCount > 0) parts.push(`Skills ${skillCount}`);
  return parts.join(' · ');
}

/**
 * A brand-book piece as the canvas shows it: the shared presentation with the label in the
 * reader's language. The whole book's description names each piece, so it is rebuilt from
 * the translated labels rather than the shared English ones.
 */
export function localizedBrandBookPiece(
  tokens: BrandMdTokens | null | undefined,
  kind: BrandBookPieceKind,
  translate: StudioText,
): BrandBookPiecePresentation | null {
  const presentation = presentBrandBookPiece(tokens, kind);
  if (!presentation) return null;
  const label = translate('brandBookPieceLabel', { kind });
  if (kind !== 'full') return { ...presentation, label };
  const description = CONCRETE_BRAND_BOOK_PIECES.map((piece) =>
    presentBrandBookPiece(tokens, piece),
  )
    .filter((piece): piece is BrandBookPiecePresentation => piece !== null)
    .map(
      (piece) => `${translate('brandBookPieceLabel', { kind: piece.kind })}: ${piece.description}`,
    )
    .join(' · ');
  return { ...presentation, label, description };
}

export function effectiveBrandBookPieces(
  pieces: BrandBookPieceKind[] | undefined,
): BrandBookPieceKind[] {
  return pieces ?? CANVAS_DEFAULT_PIECES;
}

export function isBrandEnforced(pieces: BrandBookPieceKind[] | undefined): boolean {
  return effectiveBrandBookPieces(pieces).length > 0;
}

// True when every concrete piece is covered — either via the "full" sentinel or an
// explicit list of all pieces.
export function isEntireBookEnforced(pieces: BrandBookPieceKind[] | undefined): boolean {
  const effective = effectiveBrandBookPieces(pieces);
  if (effective.includes('full')) return true;
  return CONCRETE_BRAND_BOOK_PIECES.every((kind) => effective.includes(kind));
}

export function isPieceEnforced(
  pieces: BrandBookPieceKind[] | undefined,
  kind: BrandBookPieceKind,
): boolean {
  if (kind === 'full') return isEntireBookEnforced(pieces);
  const effective = effectiveBrandBookPieces(pieces);
  return effective.includes('full') || effective.includes(kind);
}

// The concrete pieces currently enforced (expanding "full"), for badge summaries.
export function enforcedConcretePieces(
  pieces: BrandBookPieceKind[] | undefined,
): BrandBookPieceKind[] {
  return expandBrandBookPieces(effectiveBrandBookPieces(pieces));
}

export type BrandPieceAvailability = Record<BrandBookPieceKind, boolean>;

// Which pieces the brand actually carries — drives disabling menu rows the brand
// has not built yet, so the UI can nudge the user to finish their brand book.
export function brandBookAvailability(
  tokens: BrandMdTokens | null | undefined,
): BrandPieceAvailability {
  return {
    full: presentBrandBookPiece(tokens, 'full') !== null,
    colors: presentBrandBookPiece(tokens, 'colors') !== null,
    typography: presentBrandBookPiece(tokens, 'typography') !== null,
    voice: presentBrandBookPiece(tokens, 'voice') !== null,
    imagery: presentBrandBookPiece(tokens, 'imagery') !== null,
    personality: presentBrandBookPiece(tokens, 'personality') !== null,
    audience: presentBrandBookPiece(tokens, 'audience') !== null,
    logo: presentBrandBookPiece(tokens, 'logo') !== null,
  };
}

// Pure toggle used by the grounding popover. "full" is the master switch —
// enforcement on in any form (whole book OR a partial selection) turns it all off,
// so the user can always clear in one click; off turns the whole book on. Toggling
// a concrete piece expands the current selection to concrete pieces, flips that
// one, and re-normalizes to "full" when all are selected.
export function toggleBrandPiece(
  pieces: BrandBookPieceKind[] | undefined,
  kind: BrandBookPieceKind,
): BrandBookPieceKind[] {
  if (kind === 'full') {
    return isBrandEnforced(pieces) ? [] : FULL_BRAND_BOOK_PIECES;
  }

  const effective = effectiveBrandBookPieces(pieces);
  const concrete = new Set(
    effective.includes('full')
      ? CONCRETE_BRAND_BOOK_PIECES
      : effective.filter((piece) => piece !== 'full'),
  );

  if (concrete.has(kind)) concrete.delete(kind);
  else concrete.add(kind);

  const next = CONCRETE_BRAND_BOOK_PIECES.filter((piece) => concrete.has(piece));
  return next.length === CONCRETE_BRAND_BOOK_PIECES.length ? ['full'] : next;
}

// Pure toggle used by each node's updateNode callback for the skillIds half of
// grounding — the mirror of toggleBrandPiece above, structured for the other
// half of the same setting.
export function toggleSkillId(skillIds: string[] | undefined, skillId: string): string[] {
  const current = skillIds ?? [];
  return current.includes(skillId) ? current.filter((id) => id !== skillId) : [...current, skillId];
}

/**
 * Toggle one member of a tri-state selection, preserving the tri-state.
 *
 * `undefined` means "no preference", which the Backend reads as everything `available`
 * admits. So the FIRST toggle has to materialise that full set and remove one from it —
 * otherwise switching one member off would land on `[member]`, quietly turning every other
 * one off as a side effect of touching one.
 *
 * `available` is what the brand actually HAS, which is the only correct starting set:
 * expanding to the full vocabulary would select members this brand has no rules for, and
 * the selection would then read as deliberate.
 */
export function toggleTriStateSelection<T extends string>(
  selected: T[] | undefined,
  member: T,
  available: readonly T[],
): T[] {
  const current = selected ?? [...available];
  const next = current.includes(member)
    ? current.filter((entry) => entry !== member)
    : [...current, member];
  /* Available order, so the same set always serialises identically. */
  return available.filter((entry) => next.includes(entry));
}

/** The v2 creative-direction half. `authored` is what the brand has written. */
export function toggleDirectionPiece(
  selected: BrandDirectionPiece[] | undefined,
  piece: BrandDirectionPiece,
  authored: readonly BrandDirectionPiece[],
): BrandDirectionPiece[] {
  return toggleTriStateSelection(selected, piece, authored);
}

/** The design-system half. `enabled` is the sections the brand left switched on. */
export function toggleDesignSection(
  selected: DesignSection[] | undefined,
  section: DesignSection,
  enabled: readonly DesignSection[],
): DesignSection[] {
  return toggleTriStateSelection(selected, section, enabled);
}

// Live's fixed type scale (owner decision, stage 4): six steps, read from the generated Live tokens
// (../tokens.generated.css, --live-text-*), so a page reads as one hierarchy. Numbers are always
// tabular. Forms and archetypes may use these too (LIVE_TYPE.figure for a main figure,
// LIVE_TYPE.note for a caption). The class names are written out whole: Tailwind only generates
// what it can read in the source.

export const LIVE_TYPE = {
  /** The page's headline: Jaina's brief (a step smaller on a phone). */
  page: '[font-size:var(--live-text-page-title)] [line-height:var(--live-text-page-title-leading)] [font-weight:var(--live-text-page-title-weight)] max-sm:[font-size:1.375rem] max-sm:[line-height:1.85rem] text-balance tracking-tight text-[var(--live-ink)]',
  /** A named section of the canvas. */
  section:
    '[font-size:var(--live-text-section-title)] [line-height:var(--live-text-section-title-leading)] [font-weight:var(--live-text-section-title-weight)] tracking-tight text-[var(--live-ink)]',
  /** A module's title. */
  module:
    '[font-size:var(--live-text-module-title)] [line-height:var(--live-text-module-title-leading)] [font-weight:var(--live-text-module-title-weight)] tracking-tight text-[var(--live-ink)]',
  /** The main figure a module answers with. */
  figure:
    '[font-size:var(--live-text-figure)] [line-height:var(--live-text-figure-leading)] [font-weight:var(--live-text-figure-weight)] tracking-tight tabular-nums',
  /** Running text. */
  text: '[font-size:var(--live-text-text)] [line-height:var(--live-text-text-leading)] [font-weight:var(--live-text-text-weight)] text-[var(--live-ink)]',
  /** A caption, a source, a time. */
  note: '[font-size:var(--live-text-note)] [line-height:var(--live-text-note-leading)] [font-weight:var(--live-text-note-weight)] tabular-nums text-[var(--live-ink-muted)]',
} as const;

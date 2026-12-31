'use client';

import type { TemplateFontReadiness } from '@continuum/contracts';
import { useLocale as useUiLocale, useTranslations as useUiTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { ArrowUpToLine, Spinner } from '@/components/icons';
import { Pill } from '@/components/kibo-ui/pill';
import { Button } from '@/components/ui/button';
import type { UiLocale } from '@/i18n/config';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { fontFaceState, unheldFonts } from './missingFonts';

// The Fonts row of a template's Checks, opened (cq B61, owner option 3, mockup «fuente faltante» A).
// Forge checks the faces when it loads the template and again whenever this check is read, so the
// row says when. Each face the template draws with, with its layer count and whether the render
// engine holds it; when one is missing, the sentence the render refusal says and its two ways out:
// upload the faces, or accept a replacement — a face we hold chosen once for this template, or,
// with nothing close, the per-render tick at Render. Any brand member may take either (12-30).

const PILL_TONE = {
  missing: 'warning',
  held: 'success',
  substituted: 'warning',
  packaged: 'success',
} as const;

export function TemplateFontsCheck({
  readiness,
  checkedAt,
  busy,
  onUpload,
  substitutions,
  children,
  now,
}: {
  readiness: TemplateFontReadiness;
  /** When this answer was read; the Backend records the same check as it answers. */
  checkedAt: number | null;
  busy: boolean;
  /** Opens the font file picker. */
  onUpload: () => void;
  /** The replacement chooser (FontSubstitutions), or null when we hold nothing close. */
  substitutions: ReactNode | null;
  /** What follows the check: installing on the fleet, its result. */
  children?: ReactNode;
  now?: number;
}) {
  const translateUi = useUiTranslations('forge');
  const locale = useUiLocale() as UiLocale;
  const missing = unheldFonts(readiness.fonts);
  const substituted = readiness.fonts.some((font) => fontFaceState(font) === 'substituted');
  // A standing replacement stays changeable with nothing missing; a fresh one opens on request.
  const [choosing, setChoosing] = useState(false);
  const showSubstitutions = choosing || (missing.length === 0 && substituted);

  return (
    <div className="flex flex-col gap-2.5">
      {readiness.fonts.length ? (
        <ul className="flex flex-col gap-1.5" aria-label={translateUi('typefaces_a6abd3ff')}>
          {readiness.fonts.map((font) => {
            const state = fontFaceState(font);
            return (
              <li
                key={font.family}
                className="grid grid-cols-[minmax(0,14rem)_5rem_auto] items-center gap-x-3"
              >
                <span className="truncate font-mono text-foreground" title={font.family}>
                  {font.family}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {translateUi('fontCheckLayers', { count: font.layers })}
                </span>
                <span>
                  <Pill variant={PILL_TONE[state]}>
                    {state === 'missing'
                      ? translateUi('fontCheckFaceMissing')
                      : state === 'substituted'
                        ? translateUi('fontCheckFaceSubstituted', {
                            face: font.substitutedBy?.family ?? '—',
                          })
                        : state === 'packaged'
                          ? translateUi('fontCheckFacePackaged')
                          : translateUi('fontCheckFaceHeld')}
                  </Pill>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {missing.length > 0 ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2.5 text-foreground"
        >
          <p>
            {translateUi('fontCheckMissingSentence', {
              count: missing.length,
              fonts: missing.join(', '),
            })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="xs" className="gap-1" disabled={busy} onClick={onUpload}>
              {busy ? (
                <Spinner className="size-3 animate-spin" aria-hidden />
              ) : (
                <ArrowUpToLine className="size-3" aria-hidden />
              )}
              {translateUi('missingFontsUploadButton')}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              aria-expanded={choosing}
              disabled={busy}
              onClick={() => setChoosing((open) => !open)}
            >
              {translateUi('fontCheckAcceptReplacement')}
            </Button>
          </div>
        </div>
      ) : null}

      {showSubstitutions
        ? (substitutions ?? (
            <p role="note" className="text-muted-foreground">
              {translateUi('fontCheckReplacementAtRender')}
            </p>
          ))
        : null}

      {checkedAt !== null ? (
        <p className="text-muted-foreground">
          {translateUi('fontCheckCheckedAt', {
            when: formatRelativeTime(checkedAt, now ?? Date.now(), locale),
          })}
        </p>
      ) : null}

      {children}
    </div>
  );
}

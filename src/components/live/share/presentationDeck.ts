// The slides Present draws (demo 2026-12-14: "present mode is very basic"). Pure, so the tests
// read it without a DOM.
//
//   by module   one module per slide, in the canvas's order, each with its reading sentence and
//               the section it belongs to as an eyebrow (contracts livePresentationSlides).
//   by section  Jaina's brief as the cover, then one slide per section of the canvas as the page
//               reads it (key figures, highlights, one per family: document.ts).
//   clientSafe  only what a client may see (contracts liveIsClientSafe: no actions, team notes,
//               internal costs or agency-only types), and only modules that have data. A client
//               link's snapshot is already cleaned by the Backend; in the app it is a choice.

import {
  type LiveModule,
  liveClientVisible,
  livePresentationSlides,
  type NarrativeData,
} from '@continuum/contracts';
import { type CanvasDocumentSection, canvasDocumentOf } from './document';

export type PresentBy = 'module' | 'section';

export type PresentationSlide =
  | {
      kind: 'module';
      key: string;
      module: LiveModule;
      title: string;
      reading: string;
      section: CanvasDocumentSection | null;
    }
  | { kind: 'section'; key: string; section: CanvasDocumentSection }
  | { kind: 'brief'; key: string; module: LiveModule; data: NarrativeData };

/** The modules a client may see, with data to show. */
export function clientSafeModules(modules: readonly LiveModule[]): LiveModule[] {
  return liveClientVisible(modules).filter((module) => module.envelope.status === 'ready');
}

export function presentationDeckOf(
  modules: readonly LiveModule[],
  options: {
    by: PresentBy;
    clientSafe: boolean;
    locale: 'es' | 'en';
    order?: readonly string[];
  },
): PresentationSlide[] {
  const pool = options.clientSafe ? clientSafeModules(modules) : [...modules];
  const document = canvasDocumentOf(pool, options.order ?? []);
  if (options.by === 'section') {
    return [
      ...(document.brief
        ? [
            {
              kind: 'brief' as const,
              key: `brief:${document.brief.module.id}`,
              module: document.brief.module,
              data: document.brief.data,
            },
          ]
        : []),
      ...document.sections.map((section) => ({
        kind: 'section' as const,
        key: `section:${section.key}`,
        section,
      })),
    ];
  }
  const sectionOf = new Map<string, CanvasDocumentSection>();
  for (const section of document.sections) {
    for (const module of section.modules) sectionOf.set(module.id, section);
  }
  return livePresentationSlides(pool, {
    level: 'expert',
    locale: options.locale,
    ...(options.order ? { order: options.order } : {}),
  }).map((slide) => ({
    kind: 'module',
    key: `module:${slide.module.id}`,
    module: slide.module,
    title: slide.title,
    reading: slide.reading,
    section: sectionOf.get(slide.module.id) ?? null,
  }));
}

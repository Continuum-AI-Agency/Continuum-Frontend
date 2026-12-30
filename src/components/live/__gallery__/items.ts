// What the Live gallery draws, as a flat list of items with stable ids (the Playwright baselines
// are named after them):
//   archetype items — every archetype the catalog draws with, in each gallery state, through the
//                     real <ArchetypeBody/> (which picks the module's visual form when one fits);
//   form items      — every visual form in LIVE_FORMS, drawn by <VisualCard/> with the first
//                     fixture whose shape it fits, so a form the chooser rarely picks still has a
//                     baseline. A form no fixture fits is listed in `uncoveredForms` (the page
//                     says so) instead of being silently skipped.
//
// Gallery states map onto the envelope the Backend sends:
//   ready → ready · loading → pending · empty → missing · error → unavailable
//   stale → ready, with an `asOf` weeks old (Live has no stale envelope of its own yet)
//   reconnect → missing with a reconnect fix (a broken connection). It draws the same on every
//               archetype (archetypes/states.tsx NotReadState), so one item shows it, on a page of
//               its own (?state=reconnect), as the chat answers are: on the default page it would
//               move the canvas, which draws only the sections near the viewport.

import {
  LIVE_ARCHETYPES_LIST,
  type LiveArchetype,
  type LiveModule,
  liveMissing,
  livePending,
  liveUnavailable,
} from '@continuum/contracts';
import { candidatesFor, LIVE_FORMS, shapeOfModule } from '../forms';
import {
  GALLERY_NOW,
  GALLERY_STALE_AS_OF,
  type GalleryFixture,
  type GalleryLocale,
  galleryFixtures,
  galleryModule,
} from './fixtures';

export const GALLERY_STATES = ['ready', 'loading', 'empty', 'error', 'stale'] as const;
export type GalleryState = (typeof GALLERY_STATES)[number] | 'reconnect';

/** The one archetype the reconnect state is drawn on. */
const RECONNECT_ON: LiveArchetype = 'kpi_strip';

/** States drawn only on their own page (`?state=<state>`), never on the default one. */
export const OWN_PAGE_STATES: ReadonlySet<GalleryState> = new Set<GalleryState>(['reconnect']);

export type GalleryItem = {
  /** `<locale>.archetype.<fixture>.<state>` or `<locale>.form.<form id>`. */
  id: string;
  locale: GalleryLocale;
  kind: 'archetype' | 'form';
  archetype: LiveArchetype;
  state: GalleryState;
  /** Set on a form item: the form drawn. */
  formId?: string;
  module: LiveModule;
};

const SOURCE = { surface: 'http', endpoint: '/gallery' } as const;

function envelopeFor(state: GalleryState, data: unknown): LiveModule['envelope'] {
  switch (state) {
    case 'ready':
      return { status: 'ready', data, asOf: GALLERY_NOW, source: SOURCE };
    case 'stale':
      return { status: 'ready', data, asOf: GALLERY_STALE_AS_OF, source: SOURCE };
    case 'loading':
      // An empty reason: the state view says the reason code's own words in the reader's language.
      return livePending(SOURCE, '');
    case 'empty':
      return liveMissing(SOURCE, 'no_data', '');
    case 'error':
      return liveUnavailable(SOURCE, 'platform_error', '');
    case 'reconnect':
      return liveMissing(SOURCE, 'needs_integration', '', {
        label: 'Reconnect Meta',
        action: '/settings/integrations',
      });
  }
}

/**
 * Forms drawn with a stress fixture (fixtures.ts) instead of the first one they fit: the shapes
 * that broke them on real reads (marks piling up on one day, names with no spaces, a remainder
 * part, expired thumbnails), so their baselines hold the hard case. Each stress fixture has the
 * size of the one it replaces: a slot of another size would move every item after it.
 */
const STRESS_FIXTURE: Readonly<Record<string, string>> = {
  'events-line': 'timeseries-events',
  gallery: 'media_grid-expired',
  treemap: 'table-ads',
  'stacked-100': 'table-ads',
};

/** The primary fixture of each archetype (its key is the archetype itself). */
function primaryFixtures(fixtures: readonly GalleryFixture[]): GalleryFixture[] {
  return LIVE_ARCHETYPES_LIST.map((archetype) => {
    const fixture = fixtures.find((candidate) => candidate.key === archetype);
    if (!fixture) throw new Error(`live gallery: no fixture for archetype ${archetype}`);
    return fixture;
  });
}

export function galleryItems(locale: GalleryLocale): {
  items: GalleryItem[];
  uncoveredForms: string[];
} {
  const fixtures = galleryFixtures(locale);
  const items: GalleryItem[] = [];
  for (const fixture of primaryFixtures(fixtures)) {
    for (const state of GALLERY_STATES) {
      items.push({
        id: `${locale}.archetype.${fixture.key}.${state}`,
        locale,
        kind: 'archetype',
        archetype: fixture.archetype,
        state,
        module: galleryModule(fixture, envelopeFor(state, fixture.data), state),
      });
    }
  }

  const ready = fixtures.map((fixture) =>
    galleryModule(fixture, envelopeFor('ready', fixture.data), 'ready'),
  );
  const uncoveredForms: string[] = [];
  const fitsForm = (candidate: LiveModule, formId: string) => {
    const shape = shapeOfModule(candidate);
    return shape ? candidatesFor(shape).some((fit) => fit.id === formId) : false;
  };
  for (const form of LIVE_FORMS) {
    const stress = STRESS_FIXTURE[form.id];
    const module =
      ready.find(
        (candidate) => candidate.type === `gallery-${stress}` && fitsForm(candidate, form.id),
      ) ?? ready.find((candidate) => fitsForm(candidate, form.id));
    if (!module) {
      uncoveredForms.push(form.id);
      continue;
    }
    items.push({
      id: `${locale}.form.${form.id}`,
      locale,
      kind: 'form',
      archetype: module.archetype,
      state: 'ready',
      formId: form.id,
      module,
    });
  }
  // Last, so it moves no other item on the page that lists every state.
  const reconnectOn = primaryFixtures(fixtures).find(
    (fixture) => fixture.archetype === RECONNECT_ON,
  );
  if (reconnectOn)
    items.push({
      id: `${locale}.archetype.${reconnectOn.key}.reconnect`,
      locale,
      kind: 'archetype',
      archetype: reconnectOn.archetype,
      state: 'reconnect',
      module: galleryModule(reconnectOn, envelopeFor('reconnect', reconnectOn.data), 'reconnect'),
    });
  return { items, uncoveredForms };
}

import type { CadDrawing, CadField, CadLayout, CadTemplateView } from '@continuum/contracts';

// What a drawing's page shows, worked out from the parse. No words here: the page says them in the
// reader's language.

/** The AutoCAD whose file format a release code names. */
const AUTOCAD_RELEASES: Record<string, string> = {
  AC1006: 'R10',
  AC1009: 'R12',
  AC1012: 'R13',
  AC1014: 'R14',
  AC1015: '2000',
  AC1018: '2004',
  AC1021: '2007',
  AC1024: '2010',
  AC1027: '2013',
  AC1032: '2018',
};

/** `AC1032` → `AutoCAD 2018 (AC1032)`; a code we do not know is shown as it is. */
export function cadReleaseName(code: string): string {
  const release = AUTOCAD_RELEASES[code];
  return release ? `AutoCAD ${release} (${code})` : code;
}

export type CadSummary = {
  release: string;
  /** The unit's short name (`mm`), or null when the drawing does not say. */
  units: string | null;
  /** Null when the sheets were not read, which is not the same as having none. */
  sheets: CadLayout[] | null;
  layerCount: number;
  objects: number;
  objectsRead: number;
  /** Objects the file's damage hid; 0 also when the parser did not count them. */
  objectsDamaged: number;
  /** What the reader left, most numerous first. */
  unread: { type: string; count: number }[];
};

export function cadSummary(drawing: CadDrawing): CadSummary {
  const objectsDamaged = drawing.objectsDamaged ?? 0;
  // An R12 DXF names no tabs at all. Any later drawing without one lost it: the reader left it, or
  // it is among the damaged.
  const tabsLost = 'LAYOUT' in drawing.objectsUnread || objectsDamaged > 0;
  return {
    release: cadReleaseName(drawing.release),
    units: drawing.units,
    sheets:
      drawing.layouts.length || !tabsLost
        ? drawing.layouts.filter((layout) => !layout.model)
        : null,
    layerCount: drawing.layerCount,
    objects: drawing.objects,
    objectsRead: drawing.objectsRead,
    objectsDamaged,
    unread: Object.entries(drawing.objectsUnread)
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type)),
  };
}

export type CadAttribute = { key: string; block: string; tag: string; value: string };
export type CadText = { key: string; value: string };
/** `visible` is null for a layer whose own field was cut from a very large drawing. */
export type CadLayer = { name: string; visible: boolean | null };

const written = (field: CadField) => (typeof field.default === 'string' ? field.default : '');

/** The words in the drawing: block attributes their author tagged, and texts standing alone. */
export function cadTexts(fields: readonly CadField[]): {
  attributes: CadAttribute[];
  texts: CadText[];
} {
  const attributes: CadAttribute[] = [];
  const texts: CadText[] = [];
  for (const field of fields) {
    if (field.kind !== 'text') continue;
    if (field.origin === 'marked') {
      const handle = field.target.node.lastIndexOf('#');
      attributes.push({
        key: field.key,
        block: handle > 0 ? field.target.node.slice(0, handle) : field.target.node,
        tag: field.target.property,
        value: written(field),
      });
    } else texts.push({ key: field.key, value: written(field).trim() });
  }
  return { attributes, texts };
}

export function cadLayers(view: Pick<CadTemplateView, 'drawing' | 'fields'>): CadLayer[] {
  const visible = new Map<string, boolean>();
  for (const field of view.fields)
    if (field.kind === 'boolean' && typeof field.default === 'boolean')
      visible.set(field.target.node, field.default);
  return view.drawing.layers.map((name) => ({ name, visible: visible.get(name) ?? null }));
}

/** `841 × 594`, or null when the sheet has no size. */
export function cadPaperSize(layout: CadLayout): string | null {
  const [width, height] = layout.paperMillimetres ?? [];
  return width && height ? `${Math.round(width)} × ${Math.round(height)}` : null;
}

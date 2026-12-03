import type { TemplateAuthoringCommand } from '@continuum/contracts';
import type { useTranslations } from 'next-intl';

type ForgeText = ReturnType<typeof useTranslations<'forge'>>;

/** One row of "what this draft changes": a layer (or a template-wide change) in plain words. */
export type DraftChange = {
  key: string;
  name: string;
  changes: string[];
  /** Its own layer edits only, referenced by nothing else: dropping them cannot break the draft. */
  undoable: boolean;
};

type Named = { nodeId: string; name: string | null };
const LAYER_EDIT_TYPES = new Set(['layer.edit', 'layer.timing', 'layer.keyframes.replace']);

/** A change word: its identity (opacity keeps only the latest) and its localized text. */
type Word = [id: string, text: string];

function editWords(edit: Record<string, unknown>, t: ForgeText): Word[] {
  const words: Word[] = [];
  if ('text' in edit) words.push(['text', t('draftChangeText')]);
  if ('font' in edit) words.push(['font', t('font_795ea3ef')]);
  if ('fontSize' in edit) words.push(['fontSize', t('draftChangeTextSize')]);
  if ('x' in edit || 'y' in edit || 'position' in edit)
    words.push(['moved', t('draftChangeMoved')]);
  if ('width' in edit || 'height' in edit) words.push(['resized', t('draftChangeResized')]);
  if ('scale' in edit) words.push(['scaled', t('draftChangeScaled')]);
  if ('rotation' in edit) words.push(['rotated', t('draftChangeRotated')]);
  if (typeof edit.opacity === 'number')
    words.push(['opacity', t('draftChangeOpacity', { value: Math.round(edit.opacity) })]);
  if (edit.visible === false) words.push(['hidden', t('draftChangeHidden')]);
  if (edit.visible === true) words.push(['shown', t('draftChangeShown')]);
  if ('fillColor' in edit) words.push(['colour', t('draftChangeColour')]);
  return words;
}

const COMMAND_WORDS = {
  'layer.timing': 'draftChangeTiming',
  'layer.keyframes.replace': 'draftChangeAnimation',
  'mask.create': 'draftChangeMaskAdded',
  'mask.update': 'draftChangeMaskChanged',
  'mask.delete': 'draftChangeMaskRemoved',
  'text.create': 'draftChangeAdded',
  'shape.create': 'draftChangeAdded',
  'artwork.create': 'draftChangeAdded',
  'layer.duplicate': 'draftChangeDuplicated',
  'layer.delete': 'draftChangeRemoved',
  'layer.group': 'draftChangeGrouped',
  'layer.group.transform': 'draftChangeGroupMoved',
  'layer.ungroup': 'draftChangeUngrouped',
} as const;
const commandWord = (type: string, t: ForgeText): Word => {
  const key = COMMAND_WORDS[type as keyof typeof COMMAND_WORDS];
  return key ? [key, t(key)] : ['changed', t('changed_d67e2e94')];
};

/**
 * What the draft's commands change, grouped by layer, in the words a person uses. Later values win
 * (two opacity edits read as the last one). Commands with no layer (image relinks, fields, layer
 * order, artboards) get a row of their own and are never undone piecemeal.
 */
export function describeDraftChanges(
  commands: readonly TemplateAuthoringCommand[],
  nodes: readonly Named[],
  t: ForgeText,
): DraftChange[] {
  const rows = new Map<string, { name: string; words: Map<string, string>; types: Set<string> }>();
  const nameOf = (nodeId: string) =>
    nodes.find((node) => node.nodeId === nodeId)?.name || t('draftChangeUnnamedLayer');
  const add = (key: string, name: string, type: string, words: Word[]) => {
    const row = rows.get(key) ?? {
      name,
      words: new Map<string, string>(),
      types: new Set<string>(),
    };
    row.types.add(type);
    for (const [id, text] of words) {
      // A later opacity replaces an earlier one; every other word appears once.
      if (id === 'opacity') row.words.delete(id);
      if (!row.words.has(id)) row.words.set(id, text);
    }
    rows.set(key, row);
  };
  for (const command of commands) {
    const nodeId =
      'nodeId' in command && typeof command.nodeId === 'string' ? command.nodeId : null;
    if (nodeId) {
      const words =
        command.type === 'layer.edit'
          ? editWords(command.edit as Record<string, unknown>, t)
          : [commandWord(command.type, t)];
      add(nodeId, nameOf(nodeId), command.type, words);
    } else if (command.type === 'dependency.relink')
      add('images', t('draftChangeImages'), command.type, [['replaced', t('draftChangeReplaced')]]);
    else if (command.type === 'exposure.set')
      add('fields', t('fields_616f48c1'), command.type, [
        command.exposed
          ? ['fieldShown', t('draftChangeFieldShown')]
          : ['fieldHidden', t('draftChangeFieldHidden')],
      ]);
    else if (command.type === 'composition.order')
      add('order', t('presentation_101de550cf0d'), command.type, [
        ['reordered', t('draftChangeReordered')],
      ]);
    else add('artboards', t('draftChangeArtboards'), command.type, [commandWord('', t)]);
  }
  const text = (command: TemplateAuthoringCommand) => JSON.stringify(command);
  return [...rows].map(([key, row]) => {
    const own = commands.filter((command) => 'nodeId' in command && command.nodeId === key);
    const referencedElsewhere = commands.some(
      (command) => !own.includes(command) && text(command).includes(`"${key}"`),
    );
    return {
      key,
      name: row.name,
      changes: row.words.size ? [...row.words.values()] : [t('changed_d67e2e94')],
      undoable:
        own.length > 0 &&
        [...row.types].every((type) => LAYER_EDIT_TYPES.has(type)) &&
        !referencedElsewhere,
    };
  });
}

/** The commands left once one layer's own edits are dropped (undo for a single row). */
export function withoutLayerChanges(
  commands: readonly TemplateAuthoringCommand[],
  nodeId: string,
): TemplateAuthoringCommand[] {
  return commands.filter((command) => !('nodeId' in command) || command.nodeId !== nodeId);
}

const REFERENCE_FIELDS = new Set(['compId', 'layerId', 'designLayerId', 'artboardId']);
/** Each edited field's latest value on one layer, across the commands. */
function editFields(commands: readonly TemplateAuthoringCommand[], nodeId: string) {
  const fields: Record<string, unknown> = {};
  for (const command of commands)
    if (command.type === 'layer.edit' && command.nodeId === nodeId)
      for (const [field, value] of Object.entries(command.edit as Record<string, unknown>))
        if (!REFERENCE_FIELDS.has(field)) fields[field] = value;
  return fields;
}

/**
 * What one agent turn changed on `nodeIds`: the layer fields whose value differs between the draft
 * before the turn and after it, plus any other command the turn added there. Compares values, not
 * commands, so the editor merging edits on one layer does not read as a change.
 */
export function describeTurnChanges(
  before: readonly TemplateAuthoringCommand[],
  after: readonly TemplateAuthoringCommand[],
  nodeIds: readonly string[],
  nodes: readonly Named[],
  t: ForgeText,
): DraftChange[] {
  const had = new Set(before.map((command) => JSON.stringify(command)));
  const changed: TemplateAuthoringCommand[] = [];
  for (const nodeId of new Set(nodeIds)) {
    const was = editFields(before, nodeId);
    const now = editFields(after, nodeId);
    const edit = Object.fromEntries(
      Object.entries(now).filter(
        ([field, value]) => JSON.stringify(value) !== JSON.stringify(was[field]),
      ),
    );
    if (Object.keys(edit).length)
      changed.push({ type: 'layer.edit', nodeId, edit } as TemplateAuthoringCommand);
    for (const command of after)
      if (
        command.type !== 'layer.edit' &&
        'nodeId' in command &&
        command.nodeId === nodeId &&
        !had.has(JSON.stringify(command))
      )
        changed.push(command);
  }
  return describeDraftChanges(changed, nodes, t);
}

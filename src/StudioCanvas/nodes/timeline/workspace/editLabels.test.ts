import { describe, expect, it } from 'bun:test';
import { createTranslator } from 'next-intl';
import en from '../../../../../messages/studio/en.json';
import es from '../../../../../messages/studio/es.json';
import pt from '../../../../../messages/studio/pt-BR.json';
import { timelineEditLabel } from './editLabels';

const spanish = createTranslator({ locale: 'es', messages: es });
const portuguese = createTranslator({ locale: 'pt-BR', messages: pt });
const english = createTranslator({ locale: 'en', messages: en });

// What the builders name their edits today (timelineEdits, the inspector, keyframeEdits,
// the editor ops and the undo/redo wrappers).
const BUILT_LABELS = [
  'Move clip',
  'Move 3 clips',
  'Trim clip',
  'Split clip',
  'Split 2 clips',
  'Delete clip',
  'Ripple delete 4 clips',
  'Paste',
  'Duplicate',
  'Add marker',
  'Add Audio track',
  'Add Opening shot',
  'Update V2',
  'Delete V2',
  'Edit clip',
  'Crop clip',
  'Change speed',
  'Edit text',
  'Style text',
  'Add opacity keyframe',
  'Move scale keyframe',
  'Set volume',
  'Change easing',
  'Delete keyframe',
  'Format: Instagram Reel',
  'add_clip',
  'add clip',
  'Undo Move clip',
  'Redo Split 2 clips',
];

describe('timeline edit names', () => {
  it('reads every built edit name in Spanish', () => {
    expect(timelineEditLabel('Move 3 clips', spanish, 'es')).toBe('Mover 3 clips');
    expect(timelineEditLabel('Ripple delete 4 clips', spanish, 'es')).toBe(
      'Eliminar y cerrar espacio: 4 clips',
    );
    expect(timelineEditLabel('Add opacity keyframe', spanish, 'es')).toBe(
      'Agregar fotograma clave de opacidad',
    );
    expect(timelineEditLabel('Undo Move clip', spanish, 'es')).toBe('Deshacer: Mover clip');
    expect(timelineEditLabel('add_clip', spanish, 'es')).toBe('agregar clip');
    expect(timelineEditLabel('Add Audio track', spanish, 'es')).toBe('Agregar pista de audio');
    for (const label of BUILT_LABELS) {
      const shown = timelineEditLabel(label, spanish, 'es');
      expect(shown).not.toBe(label);
      expect(shown).not.toMatch(/\b(Move|Trim|Split|Delete|Add|Update|Undo|Redo|keyframe|track)\b/);
    }
  });

  it('keeps data inside the name as written', () => {
    expect(timelineEditLabel('Update V2', spanish, 'es')).toBe('Actualizar V2');
    expect(timelineEditLabel('Add Opening shot', portuguese, 'pt-BR')).toBe(
      'Adicionar Opening shot',
    );
  });

  it('names a placed text template by its Spanish name', () => {
    expect(timelineEditLabel('Add Lower third', spanish, 'es')).toBe('Agregar Rótulo inferior');
  });

  it('never shows an unknown English name in another language', () => {
    expect(timelineEditLabel('Reticulate splines', spanish, 'es')).toBe('Editar');
  });

  it('shows English names unchanged to English readers', () => {
    for (const label of BUILT_LABELS) {
      expect(timelineEditLabel(label, english, 'en')).toBe(label);
    }
  });
});

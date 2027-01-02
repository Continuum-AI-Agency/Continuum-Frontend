import { describe, expect, test } from 'bun:test';
import { automationWorkflowNodeSchema } from '@continuum/contracts';
import { createTranslator } from 'next-intl';
import es from '../../../../messages/automations/es.json';
import { AUTOMATION_NODE_CATALOG, createAutomationWorkflowNode } from './automationNodeCatalog';

// A node dropped on a Spanish canvas was born with an English name ("Decision report") and an
// English brief, which its card, the context menu and every toast then repeated.
const translate = createTranslator({
  locale: 'es',
  messages: { automations: es },
  namespace: 'automations',
});

describe('new automation nodes in Spanish', () => {
  test('every node gets a Spanish default name and stays contract-valid', () => {
    const untranslated: string[] = [];
    for (const item of AUTOMATION_NODE_CATALOG.flatMap((group) => group.items)) {
      const english = createAutomationWorkflowNode({
        type: item.type,
        position: { x: 0, y: 0 },
        id: `en-${item.type}`,
      });
      const spanish = createAutomationWorkflowNode({
        type: item.type,
        position: { x: 0, y: 0 },
        id: `es-${item.type}`,
        translate,
      });
      expect(automationWorkflowNodeSchema.safeParse(spanish).success).toBe(true);
      // Jaina is the assistant's name in every language.
      if (spanish.label === english.label && english.label !== 'Jaina') {
        untranslated.push(english.label);
      }
    }
    expect(untranslated).toEqual([]);
  });

  test('a report node carries its default brief in Spanish', () => {
    const node = createAutomationWorkflowNode({
      type: 'report',
      position: { x: 0, y: 0 },
      translate,
    });
    if (node.type !== 'report') throw new Error('expected a report node');
    expect(node.label).toBe('Informe de decisión');
    expect(node.config.title).toBe('Informe de automatización');
    expect(node.config.objective).toBe(
      'Convierte el resultado del flujo en un informe claro y listo para decidir.',
    );
    expect(node.config.audience).toBe('Responsables de la marca');
    expect(node.config.sections[0]?.heading).toBe('Resumen');
    expect(JSON.stringify(node)).not.toContain('Decision report');
  });

  test('an email node gets a Spanish subject', () => {
    const node = createAutomationWorkflowNode({
      type: 'action.email',
      position: { x: 0, y: 0 },
      translate,
    });
    if (node.type !== 'action.email') throw new Error('expected an email node');
    expect(node.config.subject).toBe('Informe de automatización de Continuum');
  });
});

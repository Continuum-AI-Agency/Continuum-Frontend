// The contextual design-system selection has to survive the trip to the wire, and
// enrichment has to ground on it NARROWED.
//
// `SECTION_AUTO_APPLY` gives each generator node type an ambient default, and a wired
// `designRef` removes its own section from that default on the node it feeds. A text box
// enriching into a generator inherits exactly that resolved set.
//
// The two states that must not move: `undefined` still means "the Backend decides", and
// `[]` still means "the user switched the design system off".

import { describe, expect, it } from 'bun:test';
import type { DesignSection } from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type { StudioNode } from '../types';
import type { GenerationPayload } from '../types/execution';
import { resolveInheritedGrounding, toBackendPayload } from './buildNodePayload';

const gen = (
  id: string,
  type: 'nanoGen' | 'videoGen',
  data: Record<string, unknown> = {},
): StudioNode =>
  ({
    id,
    type,
    position: { x: 0, y: 0 },
    data:
      type === 'nanoGen'
        ? { positivePrompt: 'a cat', model: 'nano-banana', ...data }
        : { prompt: 'a cat', model: 'veo-3.1', ...data },
  }) as unknown as StudioNode;

const designRef = (id: string, data: Record<string, unknown>): StudioNode =>
  ({ id, type: 'designRef', position: { x: 0, y: 0 }, data }) as unknown as StudioNode;

/** A designRef that has actually resolved both of its ports. */
const resolvedRef = (id: string, section: DesignSection, mode = 'both'): StudioNode =>
  designRef(id, {
    section,
    mode,
    specimenUrl: 'https://cdn.test/plate.png',
    specimenMimeType: 'image/png',
    specimenSource: 'generated',
    tokenSummary: `<design_system>${section}</design_system>`,
  });

const wire = (
  id: string,
  source: string,
  target: string,
  sourceHandle: string,
  targetHandle: string,
): Edge => ({ id, source, target, sourceHandle, targetHandle }) as Edge;

describe('the design-system selection on the wire', () => {
  it('still maps an absent selection to an absent wire field', () => {
    // `undefined` is the one semantic this change must not move: it is what the Backend
    // reads as "resolve from the rigor tier", and it is what every node type with no
    // SECTION_AUTO_APPLY row still sends.
    const backend = toBackendPayload({
      brandId: 'brand-1',
      model: 'gemini-2.5-flash-image',
      medium: 'image',
      prompt: 'a cat',
      designSystemSections: undefined,
    } as GenerationPayload);

    expect(backend.design_system_sections).toBeUndefined();
    expect('design_system_sections' in backend).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/*  Enrichment inherits the RESOLVED set                                       */
/* -------------------------------------------------------------------------- */

describe('resolveInheritedGrounding', () => {
  const stringNode = (id: string): StudioNode =>
    ({
      id,
      type: 'string',
      position: { x: 0, y: 0 },
      data: { value: 'hi' },
    }) as unknown as StudioNode;

  it('inherits Light visual cues without requiring a logo', () => {
    const nodes = [stringNode('s1'), gen('nano1', 'nanoGen')];
    const edges = [wire('e1', 's1', 'nano1', 'text', 'prompt')];

    expect(resolveInheritedGrounding('s1', nodes, edges).designSystemSections).toEqual([
      'palette',
      'imagery',
    ]);
  });

  it('retains the logo when explicitly selected', () => {
    const nodes = [
      stringNode('s1'),
      gen('nano1', 'nanoGen', { designSystemSections: ['palette', 'imagery', 'logo'] }),
    ];
    const edges = [wire('e1', 's1', 'nano1', 'text', 'prompt')];

    expect(resolveInheritedGrounding('s1', nodes, edges).designSystemSections).toEqual([
      'palette',
      'imagery',
      'logo',
    ]);
  });

  it('inherits the suppression the generator is under', () => {
    // Tele-fill must reflect the grounding the generation actually uses, or the chip and
    // the wire drift apart.
    const nodes = [stringNode('s1'), gen('nano1', 'nanoGen'), resolvedRef('d1', 'palette')];
    const edges = [
      wire('e1', 's1', 'nano1', 'text', 'prompt'),
      wire('e2', 'd1', 'nano1', 'image', 'ref-images'),
    ];

    expect(resolveInheritedGrounding('s1', nodes, edges).designSystemSections).toEqual([
      'imagery',
    ]);
  });

  it('grounds an unwired text box on voice alone', () => {
    expect(resolveInheritedGrounding('s1', [stringNode('s1')], []).designSystemSections).toEqual([
      'voice',
    ]);
  });

  it('keeps a generator switched OFF switched off', () => {
    const nodes = [stringNode('s1'), gen('nano1', 'nanoGen', { designSystemSections: [] })];
    const edges = [wire('e1', 's1', 'nano1', 'text', 'prompt')];

    expect(resolveInheritedGrounding('s1', nodes, edges).designSystemSections).toEqual([]);
  });
});

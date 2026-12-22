import { afterEach, describe, expect, it } from 'bun:test';
import { declaredPipelinePorts, type PipelinePortMark } from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import {
  draftPipelinePorts,
  markForPort,
  markPipelinePort,
  nodePortOptions,
  relabelPipelinePort,
  setPipelineInputElement,
  unmarkPipelinePort,
} from './pipelinePortMarks';

const node = (id: string, type: string, data: Record<string, unknown> = {}, x = 0) =>
  ({ id, type, position: { x, y: 0 }, data }) as StudioNode;

const persona: PipelinePortMark = {
  direction: 'input',
  id: 'persona',
  label: 'Persona',
  kind: 'element',
  handleId: 'ref-images',
  elementCategories: ['character'],
};

afterEach(() =>
  useStudioStore.setState({ nodes: [], edges: [], history: { past: [], future: [] } }),
);

const marksOn = (id: string) =>
  (
    useStudioStore.getState().nodes.find((entry) => entry.id === id)?.data as {
      pipelinePorts?: PipelinePortMark[];
    }
  ).pipelinePorts;

describe('writing marks through the store', () => {
  it('marks, relabels and unmarks a port on node.data.pipelinePorts, one undo step each', () => {
    useStudioStore.setState({ nodes: [node('shot', 'nanoGen'), node('shot-2', 'nanoGen')] });

    markPipelinePort('shot', persona);
    markPipelinePort('shot-2', persona);
    expect(marksOn('shot')).toEqual([persona]);
    expect(useStudioStore.getState().history.past).toHaveLength(2);

    relabelPipelinePort('input', 'persona', 'Cast member');
    expect(marksOn('shot')?.[0]?.label).toBe('Cast member');
    expect(marksOn('shot-2')?.[0]?.label).toBe('Cast member');

    unmarkPipelinePort('input', 'persona', 'shot-2');
    expect(marksOn('shot')).toHaveLength(1);
    expect(marksOn('shot-2')).toBeUndefined();

    unmarkPipelinePort('input', 'persona');
    expect(marksOn('shot')).toBeUndefined();
  });

  it('refuses a write the contract would read back as unmarked', () => {
    useStudioStore.setState({ nodes: [node('shot', 'nanoGen', { pipelinePorts: [persona] })] });

    relabelPipelinePort('input', 'persona', '   ');
    markPipelinePort('shot', { ...persona, id: 'not an id!' });

    expect(marksOn('shot')).toEqual([persona]);
  });

  it('turns an image input into an Element input and back', () => {
    const photo: PipelinePortMark = {
      direction: 'input',
      id: 'photo',
      label: 'Photo',
      kind: 'image',
      handleId: 'ref-image',
    };
    useStudioStore.setState({ nodes: [node('shot', 'nanoGen', { pipelinePorts: [photo] })] });

    setPipelineInputElement('photo', ['product']);
    expect(marksOn('shot')?.[0]).toMatchObject({ kind: 'element', elementCategories: ['product'] });

    setPipelineInputElement('photo', null);
    expect(marksOn('shot')?.[0]).toEqual(photo);
  });
});

describe('markForPort', () => {
  it('derives a free snake_case id from the label and a kind from the data type', () => {
    const taken = new Set(['brief']);
    expect(
      markForPort('input', { handleId: 'prompt', dataType: 'text', label: 'Brief' }, taken),
    ).toEqual({
      direction: 'input',
      id: 'brief_2',
      label: 'Brief',
      kind: 'text',
      handleId: 'prompt',
    });
    expect(markForPort('output', { label: 'Hero still' }, taken)).toEqual({
      direction: 'output',
      id: 'hero_still',
      label: 'Hero still',
    });
  });
});

describe('nodePortOptions', () => {
  it('offers a placeholder as a whole-node input and a generator’s open handles and output', () => {
    const brief = node('brief', 'string');
    expect(nodePortOptions(brief).inputs).toEqual([{ dataType: 'text', label: 'Text' }]);

    const gen = node('gen', 'nanoGen', { pipelinePorts: [persona] });
    const options = nodePortOptions(gen);
    expect(options.inputs.some((option) => option.handleId === 'ref-images')).toBe(false);
    expect(options.inputs.some((option) => option.handleId === 'prompt')).toBe(true);
    expect(options.output).toBe(true);
  });

  it('offers a direction as a whole-node input of kind direction', () => {
    const cut = node('cut', 'direction', { sequence: [] });
    expect(nodePortOptions(cut)).toEqual({
      inputs: [{ dataType: 'text', label: 'Shots', kind: 'direction' }],
      output: false,
    });
    expect(markForPort('input', { ...nodePortOptions(cut).inputs[0], label: 'Cut' }, new Set())).toEqual(
      { direction: 'input', id: 'cut', label: 'Cut', kind: 'direction' },
    );
  });
});

describe('draftPipelinePorts', () => {
  it('lifts a placeholder input onto every handle it feeds and drops the placeholder', () => {
    const nodes = [
      node('brief', 'string', {
        pipelinePorts: [{ direction: 'input', id: 'brief', label: 'Brief', kind: 'text' }],
      }),
      node('shot-1', 'nanoGen', {
        pipelinePorts: [{ direction: 'output', id: 'stills', label: 'Stills' }],
      }),
      node('shot-2', 'nanoGen'),
    ];
    const edges: Edge[] = [
      { id: 'e1', source: 'brief', target: 'shot-1', targetHandle: 'prompt' },
      { id: 'e2', source: 'brief', target: 'shot-2', targetHandle: 'prompt' },
    ];

    const draft = draftPipelinePorts(declaredPipelinePorts(nodes), nodes, edges);

    expect(draft.problems).toEqual([]);
    expect([...draft.lifted]).toEqual(['brief']);
    expect(draft.inputPorts).toEqual([
      {
        id: 'brief',
        label: 'Brief',
        nodeRef: 'shot-1',
        handleId: 'prompt',
        dataType: 'text',
        origin: 'open',
        alsoFeeds: [{ nodeRef: 'shot-2', handleId: 'prompt' }],
      },
    ]);
    expect(draft.outputPorts[0]).toMatchObject({
      id: 'stills',
      nodeRef: 'shot-1',
      origin: 'terminal',
      dataType: 'image',
    });
  });

  it('carries an Element input as an image with its Element binding, and names a dead placeholder', () => {
    const nodes = [
      node('shot', 'nanoGen', { pipelinePorts: [persona] }),
      node('loose', 'string', {
        pipelinePorts: [{ direction: 'input', id: 'loose', label: 'Loose', kind: 'text' }],
      }),
    ];
    const draft = draftPipelinePorts(declaredPipelinePorts(nodes), nodes, []);

    expect(draft.inputPorts[0]).toMatchObject({
      id: 'persona',
      dataType: 'image',
      pipelineBinding: { kind: 'element', allowedCategories: ['character'] },
    });
    expect(draft.problems).toEqual([
      'Input "Loose" (loose) sits on placeholder "loose", which feeds nothing. Wire it into the node it stands in for, or mark the port on that node\'s handle.',
    ]);
  });

  it('keeps a direction input on its own node with no handle, never lifting it', () => {
    const nodes = [
      node('cut', 'direction', {
        sequence: [],
        pipelinePorts: [{ direction: 'input', id: 'cut', label: 'Cut', kind: 'direction' }],
      }),
      node('seq', 'sequence', {
        pipelinePorts: [{ direction: 'output', id: 'film', label: 'Film' }],
      }),
    ];
    const edges: Edge[] = [
      { id: 'e1', source: 'cut', sourceHandle: 'direction', target: 'seq', targetHandle: 'direction-in' },
    ];

    const draft = draftPipelinePorts(declaredPipelinePorts(nodes), nodes, edges);

    expect(draft.problems).toEqual([]);
    expect([...draft.lifted]).toEqual([]);
    expect(draft.inputPorts).toEqual([
      { id: 'cut', label: 'Cut', nodeRef: 'cut', dataType: 'direction', origin: 'open' },
    ]);
  });
});

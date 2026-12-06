import { describe, expect, it } from 'bun:test';
import { declaredPipelinePorts, readPipelinePortMarks } from './pipeline-draft';

const node = (id: string, pipelinePorts?: unknown) => ({ id, data: { pipelinePorts } });

describe('pipeline port marks on the canvas', () => {
  it('reads malformed marks as unmarked', () => {
    expect(readPipelinePortMarks({ pipelinePorts: [{ direction: 'input' }] })).toEqual([]);
    expect(readPipelinePortMarks(null)).toEqual([]);
  });

  it('groups the same input id across nodes into alsoFeeds, in node order', () => {
    const persona = { direction: 'input', id: 'persona', label: 'Persona', kind: 'element', handleId: 'ref-images', elementCategories: ['character'] };
    const ports = declaredPipelinePorts([
      node('shot-1', [persona]),
      node('shot-2', [persona]),
      node('out', [{ direction: 'output', id: 'reel', label: 'Reel' }]),
    ]);
    expect(ports.problems).toEqual([]);
    expect(ports.inputs).toEqual([
      { id: 'persona', label: 'Persona', kind: 'element', nodeRef: 'shot-1', handleId: 'ref-images', elementCategories: ['character'], alsoFeeds: [{ nodeRef: 'shot-2', handleId: 'ref-images' }] },
    ]);
    expect(ports.outputs).toEqual([{ id: 'reel', label: 'Reel', nodeRef: 'out' }]);
  });

  it('names a kind clash and a doubled output instead of guessing', () => {
    const ports = declaredPipelinePorts([
      node('a', [{ direction: 'input', id: 'x', label: 'X', kind: 'text', handleId: 'prompt' }, { direction: 'output', id: 'o', label: 'O' }]),
      node('b', [{ direction: 'input', id: 'x', label: 'X', kind: 'image', handleId: 'ref-image' }, { direction: 'output', id: 'o', label: 'O' }]),
    ]);
    expect(ports.problems).toHaveLength(2);
    expect(ports.inputs[0]?.alsoFeeds).toBeUndefined();
  });

  it('keeps a placeholder input with no handle for lifting', () => {
    const ports = declaredPipelinePorts([node('brief', [{ direction: 'input', id: 'brief', label: 'Brief', kind: 'text' }])]);
    expect(ports.inputs).toEqual([{ id: 'brief', label: 'Brief', kind: 'text', nodeRef: 'brief' }]);
  });
});

import { describe, expect, it } from 'bun:test';
import type { CanvasTechniquePort } from '@continuum/contracts';
import { declaredPipeline, portKey } from './pipelineCandidate';

const port = (
  id: string,
  nodeRef: string,
  handleId: string,
  dataType: CanvasTechniquePort['dataType'],
): CanvasTechniquePort => ({ id, nodeRef, handleId, dataType, origin: 'edge' });

const ports = {
  inputPorts: [port('in-1', 'gen', 'prompt', 'text'), port('in-2', 'gen', 'ref-image', 'image')],
  outputPorts: [port('out-1', 'gen', 'image', 'image')],
  truncated: false,
};

const editorSlot = {
  nodeRef: 'edit',
  projectId: 'project-1',
  projectRevision: 3,
  projectFingerprint: 'fp',
  slots: [{ slotId: 'clip-1', label: 'Opening clip', mediaKind: 'video' as const }],
};

describe('declaredPipeline', () => {
  it('declares every inferred port that is still marked, and only those', () => {
    const pipeline = declaredPipeline({
      ports,
      unmarked: new Set([portKey(ports.inputPorts[0]!)]),
      bindings: {},
      editorConfigurations: {},
    });

    expect(pipeline.inputPorts.map((entry) => entry.id)).toEqual(['in-2']);
    expect(pipeline.outputPorts.map((entry) => entry.id)).toEqual(['out-1']);
  });

  it('gives a media input and an image output the asset meaning unless one was chosen', () => {
    const pipeline = declaredPipeline({
      ports,
      unmarked: new Set(),
      bindings: { 'output:out-1': { kind: 'element_candidate', category: 'general' } },
      editorConfigurations: {},
    });

    expect(pipeline.inputPorts[0]).not.toHaveProperty('pipelineBinding');
    expect(pipeline.inputPorts[1]?.pipelineBinding).toEqual({ kind: 'asset' });
    expect(pipeline.outputPorts[0]?.pipelineBinding).toEqual({
      kind: 'element_candidate',
      category: 'general',
    });
  });

  it('binds an editor input to its first clip slot and pins the project without its slots', () => {
    const pipeline = declaredPipeline({
      ports: { ...ports, inputPorts: [port('in-1', 'edit', 'media', 'media')] },
      unmarked: new Set(),
      bindings: {},
      editorConfigurations: { edit: editorSlot },
    });

    expect(pipeline.inputPorts[0]).toMatchObject({
      dataType: 'video',
      pipelineBinding: { kind: 'editor_source', slotId: 'clip-1', mediaKind: 'video' },
    });
    expect(pipeline.editorConfigurations).toEqual([
      { nodeRef: 'edit', projectId: 'project-1', projectRevision: 3, projectFingerprint: 'fp' },
    ]);
  });
});

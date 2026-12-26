import { describe, expect, it } from 'bun:test';
import type { CanvasPipelinePort } from '@continuum/contracts';
import { declaredPipeline } from './pipelineCandidate';

const port = (
  id: string,
  nodeRef: string,
  handleId: string,
  dataType: CanvasPipelinePort['dataType'],
): CanvasPipelinePort => ({ id, nodeRef, handleId, dataType, origin: 'open' });

const ports = {
  inputPorts: [port('in-1', 'gen', 'prompt', 'text'), port('in-2', 'gen', 'ref-image', 'image')],
  outputPorts: [port('out-1', 'gen', 'image', 'image')],
};

const editorSlot = {
  nodeRef: 'edit',
  projectId: 'project-1',
  projectRevision: 3,
  projectFingerprint: 'fp',
  slots: [{ slotId: 'clip-1', label: 'Opening clip', mediaKind: 'video' as const }],
};

describe('declaredPipeline', () => {
  it('keeps the binding a mark carries unless the author chose another', () => {
    const persona = {
      ...port('persona', 'gen', 'ref-images', 'image'),
      pipelineBinding: { kind: 'element' as const, allowedCategories: ['character' as const] },
    };
    const pipeline = declaredPipeline({
      ports: { inputPorts: [persona], outputPorts: [] },
      bindings: {},
      editorConfigurations: {},
    });

    expect(pipeline.inputPorts[0]?.pipelineBinding).toEqual({
      kind: 'element',
      allowedCategories: ['character'],
    });
  });

  it('gives a media input and an image output the asset meaning unless one was chosen', () => {
    const pipeline = declaredPipeline({
      ports,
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

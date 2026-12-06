import type { CanvasPipelinePort, PipelinePublicationCandidate } from '@continuum/contracts';
import {
  bindingForPort,
  bindingKey,
  canConfigurePipelinePort,
  type EditorPortConfiguration,
  type PipelineBindings,
} from './PortBindingEditor';

/**
 * The pipeline contract the canvas marks declare: each media input and image output carrying
 * the meaning chosen for it, and each editor project pinned.
 */
export function declaredPipeline({
  ports,
  bindings,
  editorConfigurations,
}: {
  ports: { inputPorts: CanvasPipelinePort[]; outputPorts: CanvasPipelinePort[] };
  bindings: PipelineBindings;
  editorConfigurations: Readonly<Record<string, EditorPortConfiguration>>;
}): PipelinePublicationCandidate['pipeline'] {
  return {
    version: 1,
    kind: 'generation',
    inputPorts: ports.inputPorts.map((port) => {
      if (!canConfigurePipelinePort('input', port)) return port;
      const pipelineBinding = bindingForPort('input', port, bindings, editorConfigurations);
      return {
        ...port,
        ...(pipelineBinding.kind === 'editor_source'
          ? { dataType: pipelineBinding.mediaKind }
          : {}),
        pipelineBinding,
      };
    }),
    outputPorts: ports.outputPorts.map((port) =>
      canConfigurePipelinePort('output', port)
        ? {
            ...port,
            pipelineBinding:
              bindings[bindingKey('output', port.id)] ?? ({ kind: 'asset' } as const),
          }
        : port,
    ),
    editorConfigurations: Object.values(editorConfigurations).map(
      ({ slots: _slots, ...pinned }) => pinned,
    ),
  };
}

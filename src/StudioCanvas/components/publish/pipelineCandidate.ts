import type { CanvasTechniquePort, PipelinePublicationCandidate } from '@continuum/contracts';
import type { TechniquePortInference } from '../../utils/techniqueFragment';
import {
  bindingForPort,
  bindingKey,
  canConfigurePipelinePort,
  type EditorPortConfiguration,
  type PipelineBindings,
} from './PortBindingEditor';

/** A port's identity across re-inference: its node and handle, never its positional id. */
export const portKey = (port: CanvasTechniquePort) =>
  `${port.nodeRef}::${port.handleId ?? port.id}`;

/**
 * The pipeline contract the author has marked: every inferred port they kept, each media input
 * and image output carrying the meaning chosen for it, and each editor project pinned.
 */
export function declaredPipeline({
  ports,
  unmarked,
  bindings,
  editorConfigurations,
}: {
  ports: TechniquePortInference;
  unmarked: ReadonlySet<string>;
  bindings: PipelineBindings;
  editorConfigurations: Readonly<Record<string, EditorPortConfiguration>>;
}): PipelinePublicationCandidate['pipeline'] {
  const marked = (port: CanvasTechniquePort) => !unmarked.has(portKey(port));
  return {
    version: 1,
    kind: 'generation',
    inputPorts: ports.inputPorts.filter(marked).map((port) => {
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
    outputPorts: ports.outputPorts.filter(marked).map((port) =>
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

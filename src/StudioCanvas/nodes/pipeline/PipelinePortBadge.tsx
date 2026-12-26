'use client';

// A draft pipeline's port, drawn where it attaches: what an agent or a person marked on
// node.data.pipelinePorts, so both see the same declaration. Quiet on purpose: a hairline in
// the port's type colour (the same --edge-* hue its wire carries) and the name, nothing more.

import { getStudioPortMetadata, readPipelinePortMarks } from '@continuum/contracts';
import { useMemo } from 'react';
import { ArrowRight } from '@/components/icons';

export function PipelinePortBadge({
  label,
  kind,
  direction,
}: {
  label: string;
  kind: string;
  direction: 'input' | 'output';
}) {
  return (
    <span className="pipeline-port-badge" data-kind={kind} data-direction={direction}>
      {label}
      {direction === 'output' ? (
        <ArrowRight className="pipeline-port-badge-arrow" aria-hidden />
      ) : null}
    </span>
  );
}

type ShellNode = { id: string; type: string; data: Record<string, unknown> };

/**
 * The marks the shell draws itself. Zoomed in, an input on a handle is drawn by that handle
 * (PortHandle), so this draws only the handle-less inputs (on the header) and the outputs. On
 * the zoomed-out card every input stacks on the input side, since a card may not have the
 * body's handles measured.
 */
export function PipelinePortMarks({ node, compact }: { node: ShellNode; compact: boolean }) {
  const { inputs, outputs, outputKind } = useMemo(() => {
    const marks = readPipelinePortMarks(node.data);
    const [primary] = marks.some((mark) => mark.direction === 'output')
      ? getStudioPortMetadata(node, 'output')
      : [];
    return {
      inputs: marks.flatMap((mark) => (mark.direction === 'input' ? [mark] : [])),
      outputs: marks.filter((mark) => mark.direction === 'output'),
      outputKind: primary?.dataType ?? 'image',
    };
  }, [node]);

  const shown = compact ? inputs : inputs.filter((mark) => !mark.handleId);
  return (
    <>
      {shown.length > 0 ? (
        <div
          data-slot="pipeline-port-marks"
          data-side={compact ? 'input' : 'header'}
          data-compact={compact || undefined}
        >
          {shown.map((mark) => (
            <PipelinePortBadge
              key={mark.id}
              label={mark.label}
              kind={mark.kind}
              direction="input"
            />
          ))}
        </div>
      ) : null}
      {outputs.length > 0 ? (
        <div data-slot="pipeline-port-marks" data-side="output" data-compact={compact || undefined}>
          {outputs.map((mark) => (
            <PipelinePortBadge
              key={mark.id}
              label={mark.label}
              kind={outputKind}
              direction="output"
            />
          ))}
        </div>
      ) : null}
    </>
  );
}

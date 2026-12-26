'use client';

import { declaredPipelinePorts, readPipelinePortMarks } from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Waypoints } from '@/components/icons';
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@/components/ui/context-menu';
import { openPublishPanel } from '../../components/publish/publishPanelStore';
import { useStudioStore } from '../../stores/useStudioStore';
import {
  markForPort,
  markPipelinePort,
  nodePortOptions,
  unmarkPipelinePort,
} from '../../utils/pipelinePortMarks';

/** Every port id on the canvas: a new mark must not join a port it was not meant to. */
const takenPortIds = () => {
  const declared = declaredPipelinePorts(useStudioStore.getState().nodes);
  return new Set([...declared.inputs, ...declared.outputs].map((port) => port.id));
};

/**
 * A node's menu entry for its draft-pipeline ports: mark a handle (or a placeholder node) as an
 * input, the node as an output, unmark what is marked here. Renaming opens the publish panel,
 * where every port is named. Mounted only while its menu is open.
 */
export function PipelinePortSubmenu({ nodeId }: { nodeId: string }) {
  const translateUi = useUiTranslations('studio');
  const node = useStudioStore((state) => state.nodes.find((entry) => entry.id === nodeId));
  if (!node) return null;
  const marks = readPipelinePortMarks(node.data);
  const options = nodePortOptions(node);
  if (marks.length === 0 && options.inputs.length === 0 && !options.output) return null;
  const ownLabel = (node.data as { label?: unknown }).label;

  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <Waypoints className="mr-2 h-4 w-4" aria-hidden />
        {translateUi('pipelinePortMenu')}
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="w-60">
        {options.inputs.map((option) => (
          <ContextMenuItem
            key={option.handleId ?? 'node'}
            onClick={() => markPipelinePort(nodeId, markForPort('input', option, takenPortIds()))}
          >
            {option.handleId
              ? translateUi('pipelinePortMarkInput', { name: option.label ?? option.handleId })
              : translateUi('pipelinePortMarkNodeInput')}
          </ContextMenuItem>
        ))}
        {options.output ? (
          <ContextMenuItem
            onClick={() =>
              markPipelinePort(
                nodeId,
                markForPort(
                  'output',
                  {
                    label:
                      typeof ownLabel === 'string' && ownLabel.trim() ? ownLabel.trim() : 'Output',
                  },
                  takenPortIds(),
                ),
              )
            }
          >
            {translateUi('pipelinePortMarkOutput')}
          </ContextMenuItem>
        ) : null}
        {marks.length > 0 ? (
          <>
            <ContextMenuSeparator />
            {marks.map((mark) => (
              <ContextMenuItem
                key={`${mark.direction}:${mark.id}`}
                onClick={() => unmarkPipelinePort(mark.direction, mark.id, nodeId)}
              >
                {translateUi('publishUnmarkPort', { name: mark.label })}
              </ContextMenuItem>
            ))}
            <ContextMenuItem onClick={() => openPublishPanel([])}>
              {translateUi('pipelinePortRename')}
            </ContextMenuItem>
          </>
        ) : null}
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}

'use client';

import type {
  ActionNodeData,
  ApiRenderNodeData,
  ExtendVideoNodeData,
  NanoGenNodeData,
  OmniGenNodeData,
  StudioNode,
  VideoGenNodeData,
} from '../../types';
import { ReferenceButton } from '../ReferenceTextarea';
import { ActionSection } from './ActionSection';
import { ApiRenderSection } from './ApiRenderSection';
import { ExtendVideoSection } from './ExtendVideoSection';
import { GenericSection } from './GenericSection';
import { ImageGenSection } from './ImageGenSection';
import { OmniGenSection } from './OmniGenSection';
import { VideoGenSection } from './VideoGenSection';

/**
 * The node types whose section writes ONLY through `onPatch`, so one patch can be fanned
 * out to many nodes. Action and API-render sections write to their own node by id, and the
 * generic section's only edit is the node's name, which is not a bulk edit.
 */
export const BULK_EDITABLE_TYPES: ReadonlySet<string> = new Set([
  'nanoGen',
  'videoGen',
  'veoDirector',
  'veoFast',
  'omniGen',
  'extendVideo',
]);

/** The settings section for one node's type. */
export function ConfigSection({
  bulk = false,
  node,
  onPatch,
}: {
  bulk?: boolean;
  node: StudioNode;
  onPatch: (patch: Record<string, unknown>) => void;
}) {
  const reference = bulk ? null : <ReferenceButton nodeId={node.id} />;
  switch (node.type) {
    case 'action':
      return <ActionSection nodeId={node.id} data={node.data as ActionNodeData} />;
    case 'apiRender':
      return (
        <ApiRenderSection
          nodeId={node.id}
          data={node.data as ApiRenderNodeData}
          onPatch={onPatch}
        />
      );
    case 'nanoGen':
      return (
        <>
          {reference}
          <ImageGenSection data={node.data as NanoGenNodeData} onPatch={onPatch} />
        </>
      );
    case 'videoGen':
    case 'veoDirector':
    case 'veoFast':
      return (
        <>
          {reference}
          <VideoGenSection
            nodeId={node.id}
            nodeType={node.type}
            data={node.data as VideoGenNodeData}
            onPatch={onPatch}
          />
        </>
      );
    case 'omniGen':
      return (
        <>
          {reference}
          <OmniGenSection data={node.data as OmniGenNodeData} onPatch={onPatch} />
        </>
      );
    case 'extendVideo':
      return (
        <ExtendVideoSection
          nodeId={bulk ? undefined : node.id}
          data={node.data as ExtendVideoNodeData}
          onPatch={onPatch}
        />
      );
    default:
      return <GenericSection node={node} onPatch={onPatch} />;
  }
}

import { useTranslations } from 'next-intl';
import { useCallback, useRef } from 'react';
import { useCampaignStore } from '../stores/useCampaignStore';
import type { CampaignCanvasNodeData, CampaignData, CampaignNodeType } from '../types';
import { getTargetHandleIdFor } from '../types/hierarchyNavigation';

type FlowPosition = { x: number; y: number };

export type CampaignAIAction =
  | {
      type: 'CREATE_NODE';
      payload: {
        nodeType: CampaignNodeType;
        data: Record<string, unknown>;
        position?: FlowPosition;
        clientNodeId?: string;
      };
    }
  | {
      type: 'CONNECT_NODES';
      payload: {
        sourceId: string;
        targetId: string;
      };
    }
  | {
      type: 'UPDATE_NODE';
      payload: {
        nodeId: string;
        data: Record<string, unknown>;
      };
    }
  | {
      type: 'RECOMMEND_STRUCTURE';
      payload: {
        objective: CampaignData['objective'];
      };
    };

export const useCampaignAI = () => {
  const uiText = useTranslations('scale');
  const { addNode, updateNodeData, onConnect, nodes } = useCampaignStore();
  const nodeAliasMapRef = useRef<Map<string, string>>(new Map());

  const generateStandardCampaign = useCallback(
    (objective: CampaignData['objective']) => {
      // Logic to spawn a Campaign -> Ad Set -> Ad chain automatically
      addNode(
        'campaign',
        {
          label: uiText('canvasNewCampaignLabel', { objective }),
          objective,
          buyingType: 'AUCTION',
          specialAdCategories: [],
        },
        { x: 250, y: 50 },
      );

      // Position ad sets below
      setTimeout(() => {
        const lastNode = nodes[nodes.length - 1];
        if (lastNode) {
          addNode('ad-set', { label: uiText('primary_ad_set_2e7cf50') }, { x: 250, y: 250 });
        }
      }, 100);
    },
    [addNode, nodes, uiText],
  );

  const processAIAction = useCallback(
    (action: CampaignAIAction) => {
      switch (action.type) {
        case 'CREATE_NODE': {
          const { nodeType, data, position, clientNodeId } = action.payload;
          const nodeId = addNode(nodeType, data as Partial<CampaignCanvasNodeData>, position);
          if (clientNodeId) {
            nodeAliasMapRef.current.set(clientNodeId, nodeId);
          }
          break;
        }
        case 'CONNECT_NODES': {
          const { sourceId, targetId } = action.payload;
          let resolvedSourceId = nodeAliasMapRef.current.get(sourceId) ?? sourceId;
          let resolvedTargetId = nodeAliasMapRef.current.get(targetId) ?? targetId;
          const typeOf = (nodeId: string) =>
            useCampaignStore.getState().nodes.find((node) => node.id === nodeId)?.type;
          // An agent that still says "ad set -> audience" means the one relationship
          // there is: the audience feeds the ad set from the side.
          if (typeOf(resolvedSourceId) === 'ad-set' && typeOf(resolvedTargetId) === 'audience') {
            [resolvedSourceId, resolvedTargetId] = [resolvedTargetId, resolvedSourceId];
          }
          onConnect({
            source: resolvedSourceId,
            sourceHandle: null,
            target: resolvedTargetId,
            targetHandle: getTargetHandleIdFor(typeOf(resolvedSourceId), typeOf(resolvedTargetId)),
          });
          break;
        }
        case 'UPDATE_NODE': {
          const { nodeId, data } = action.payload;
          const resolvedNodeId = nodeAliasMapRef.current.get(nodeId) ?? nodeId;
          updateNodeData(resolvedNodeId, data as Partial<CampaignCanvasNodeData>);
          break;
        }
        case 'RECOMMEND_STRUCTURE': {
          generateStandardCampaign(action.payload.objective);
          break;
        }
      }
    },
    [addNode, generateStandardCampaign, onConnect, updateNodeData],
  );

  return { processAIAction };
};

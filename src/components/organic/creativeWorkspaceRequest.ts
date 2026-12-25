import {
  CREATIVE_WORKSPACE_ROUTE,
  type CreativeWorkspaceRequest,
  creativeWorkspaceResponseSchema,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';

// The workspace response schema pulls in the canvas, quote and workflow schemas. Nothing on the
// Organic first paint reads it, so CreativeWorkspaceContext loads this module on demand.

export type CreativeWorkspaceResponse = ReturnType<typeof creativeWorkspaceResponseSchema.parse>;

export function sendCreativeWorkspace(
  body: CreativeWorkspaceRequest,
): Promise<CreativeWorkspaceResponse> {
  return request<CreativeWorkspaceResponse>({
    path: `${CREATIVE_WORKSPACE_ROUTE}?comparison=1`,
    method: 'POST',
    schema: creativeWorkspaceResponseSchema,
    body,
  });
}

import {
  CREATIVE_REQUEST_QUERY,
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
    // The card keeps every field of the input, so the summary, base, variations and campaign it is
    // sent come back unchanged with a revision.
    path: `${CREATIVE_WORKSPACE_ROUTE}?comparison=1&${CREATIVE_REQUEST_QUERY}=1`,
    method: 'POST',
    schema: creativeWorkspaceResponseSchema,
    body,
  });
}

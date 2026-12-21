'use client';

// The Templates section's pipeline calls: the global curated set, and adopting one into the
// brand's pipelines, which answers with the node to drop.

import {
  type CuratedPipelineTemplate,
  type CuratedPipelineTemplateListResponse,
  curatedPipelineTemplateListResponseSchema,
  PIPELINE_TEMPLATE_ADOPT_ROUTE,
  PIPELINE_TEMPLATES_ROUTE,
  type PipelineNodeData,
  type PipelineTemplateAdoptResponse,
  pipelineTemplateAdoptResponseSchema,
} from '@continuum/contracts';
import { http } from '@/lib/api/http';
import type { AddPaletteTemplate } from '../../components/AddPalette';
import { pipelineNodeDataOf } from './pipelineNodes';

export async function listCuratedPipelineTemplates(
  brandProfileId: string,
): Promise<CuratedPipelineTemplate[]> {
  const response = await http.request<CuratedPipelineTemplateListResponse>({
    path: `${PIPELINE_TEMPLATES_ROUTE}?brandProfileId=${encodeURIComponent(brandProfileId)}`,
    schema: curatedPipelineTemplateListResponseSchema,
    cache: 'no-store',
  });
  return response.templates;
}

/**
 * The pin a pipeline template drops: a brand pipeline's own row, or a curated one adopted
 * first. Null for a template that lands as a sub-graph instead (a technique or a workflow).
 */
export async function pipelineTemplatePin(
  item: AddPaletteTemplate,
  brandProfileId: string | undefined,
): Promise<PipelineNodeData | null> {
  if (item.kind === 'pipeline') return pipelineNodeDataOf(item.workflow);
  if (item.kind !== 'curated' || !brandProfileId) return null;
  const response = await http.request<PipelineTemplateAdoptResponse>({
    path: PIPELINE_TEMPLATE_ADOPT_ROUTE,
    method: 'POST',
    body: { brandProfileId, templateId: item.template.id },
    schema: pipelineTemplateAdoptResponseSchema,
    cache: 'no-store',
  });
  return response.node;
}

import { z } from 'zod';
import {
  hyperframesCapabilitySchema,
  hyperframesClockSchema,
  hyperframesNativeEditsSchema,
} from './hyperframes-native';
import { templateRevisionRefSchema } from './template-revision-pin';

const hash = z.string().regex(/^[a-f0-9]{64}$/);

/** Source DOM order is authoring metadata, separate from immutable painter wire formats. */
export const hyperframesOrderViewSchema = z
  .object({
    schema: z.literal('hyperframes.order-view/1'),
    brandId: z.uuid(),
    assetId: z.uuid(),
    revisionId: z.uuid(),
    sceneSha256: hash,
    sourceVersionId: z.uuid(),
    sourceSceneSha256: hash,
    sourceSha256: hash,
    groups: z
      .array(
        z
          .object({
            parentId: z.string().min(1).max(200),
            parentTag: z.string().min(1).max(100),
            children: z
              .array(
                z
                  .object({
                    nodeId: z.string().min(1).max(200),
                    tag: z.string().min(1).max(100),
                  })
                  .strict(),
              )
              .min(2)
              .max(20_000),
          })
          .strict(),
      )
      .max(20_000),
  })
  .strict()
  .superRefine((view, context) => {
    const parents = new Set<string>(),
      children = new Set<string>();
    let count = 0;
    for (const group of view.groups) {
      if (parents.has(group.parentId))
        context.addIssue({ code: 'custom', message: 'Duplicate order parent' });
      parents.add(group.parentId);
      for (const child of group.children) {
        count++;
        if (children.has(child.nodeId) || child.nodeId === group.parentId)
          context.addIssue({ code: 'custom', message: 'Invalid direct-child membership' });
        children.add(child.nodeId);
      }
    }
    if (count > 20_000)
      context.addIssue({ code: 'custom', message: 'Order metadata exceeds its node budget' });
  });
export type HyperframesOrderView = z.infer<typeof hyperframesOrderViewSchema>;

/** Public metadata omits private artifact locations. */
export const hyperframesSceneViewSchema = z
  .object({
    family: z.literal('hyperframes'),
    brandId: z.uuid(),
    assetId: z.uuid(),
    sourceVersionId: z.uuid(),
    /** Current baseline for this revision's own uploaded source; null when superseded. */
    sourceSceneSha256: hash.nullable(),
    revision: templateRevisionRefSchema.extend({ resolvedEditsSha256: hash }).strict(),
    sceneSha256: hash,
    viewport: z
      .object({
        width: z.number().int().min(1).max(8192),
        height: z.number().int().min(1).max(8192),
      })
      .strict(),
    clock: hyperframesClockSchema,
    edits: hyperframesNativeEditsSchema,
    capabilities: z.array(hyperframesCapabilitySchema).max(160_000),
  })
  .strict()
  .superRefine((view, context) => {
    if (view.revision.templateId !== view.assetId)
      context.addIssue({
        code: 'custom',
        message: 'Native scene revision belongs to another template',
      });
  });
export type HyperframesSceneView = z.infer<typeof hyperframesSceneViewSchema>;

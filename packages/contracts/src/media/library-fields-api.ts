import { z } from 'zod';
import { assetFieldValueSchema, customFieldSchema, customFieldValueSchema } from './custom-fields';

// The Library's custom-field routes (LIBRARY_API.customFields, LIBRARY_API.assetFields). The
// list responses and request bodies live beside the field vocabulary in ./custom-fields.

/** POST and PATCH customFields: the field as stored. */
export const customFieldResponseSchema = z.object({ field: customFieldSchema }).strict();
export type CustomFieldResponse = z.infer<typeof customFieldResponseSchema>;

/** DELETE customFields?brandId&fieldId: the id that went, with every value held under it. */
export const deleteCustomFieldResponseSchema = z.object({ deleted: z.string() }).strict();
export type DeleteCustomFieldResponse = z.infer<typeof deleteCustomFieldResponseSchema>;

/** PUT assetFields: the one value as stored; a cleared value comes back null. */
export const assetFieldValueResponseSchema = z.object({ value: assetFieldValueSchema }).strict();
export type AssetFieldValueResponse = z.infer<typeof assetFieldValueResponseSchema>;

/** GET assetFields?brandId&fieldId: every asset's value for one field, a board's lanes in one read. */
export const fieldValuesByAssetResponseSchema = z
  .object({ values: z.array(z.object({ assetId: z.string(), value: customFieldValueSchema })) })
  .strict();
export type FieldValuesByAssetResponse = z.infer<typeof fieldValuesByAssetResponseSchema>;

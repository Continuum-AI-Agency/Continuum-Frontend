// Custom fields: the browser seam for the field vocabulary + asset values. The value
// and filter rules (validateFieldValue, ratingMax, isEmptyFieldValue, the fieldFilters
// param) live in @continuum/contracts, so the Backend and the editor apply the one copy.
// ratingMax and isEmptyFieldValue are re-exported for the callers that read them from here.

import {
  type AssetFieldValue,
  assetFieldValueResponseSchema,
  type CreateCustomFieldRequest,
  type CustomField,
  type CustomFieldValue,
  customFieldResponseSchema,
  type DeleteCustomFieldRequest,
  deleteCustomFieldResponseSchema,
  fieldValuesByAssetResponseSchema,
  LIBRARY_API,
  libraryApiPath,
  listAssetFieldValuesResponseSchema,
  listCustomFieldsResponseSchema,
  type SetAssetFieldValueRequest,
  type UpdateCustomFieldRequest,
} from '@continuum/contracts';
import type { z } from 'zod';
import { http } from '@/lib/api/http';

export { isEmptyFieldValue, ratingMax } from '@continuum/contracts';

export async function listCustomFields(params: { brandId: string }): Promise<CustomField[]> {
  const { fields } = await http.request<z.infer<typeof listCustomFieldsResponseSchema>>({
    path: libraryApiPath(LIBRARY_API.customFields, params),
    schema: listCustomFieldsResponseSchema,
  });
  return fields;
}

async function writeCustomField(
  method: 'POST' | 'PATCH',
  request: CreateCustomFieldRequest | UpdateCustomFieldRequest,
): Promise<CustomField> {
  const { field } = await http.request<z.infer<typeof customFieldResponseSchema>>({
    path: LIBRARY_API.customFields,
    method,
    body: request,
    schema: customFieldResponseSchema,
  });
  return field;
}

export function createCustomField(request: CreateCustomFieldRequest): Promise<CustomField> {
  return writeCustomField('POST', request);
}

export function updateCustomField(request: UpdateCustomFieldRequest): Promise<CustomField> {
  return writeCustomField('PATCH', request);
}

// Query params, not a body: a DELETE body is legal but proxies and fetch
// polyfills drop it, and a silently-empty delete request is a 422 nobody can
// explain.
export async function deleteCustomField(request: DeleteCustomFieldRequest): Promise<void> {
  await http.request<z.infer<typeof deleteCustomFieldResponseSchema>>({
    path: libraryApiPath(LIBRARY_API.customFields, {
      brandId: request.brandId,
      fieldId: request.fieldId,
    }),
    method: 'DELETE',
    schema: deleteCustomFieldResponseSchema,
  });
}

export async function listAssetFieldValues(params: {
  brandId: string;
  assetId: string;
}): Promise<AssetFieldValue[]> {
  const { values } = await http.request<z.infer<typeof listAssetFieldValuesResponseSchema>>({
    path: libraryApiPath(LIBRARY_API.assetFields, params),
    schema: listAssetFieldValuesResponseSchema,
  });
  return values;
}

export async function setAssetFieldValue(
  request: SetAssetFieldValueRequest,
): Promise<AssetFieldValue> {
  const { value } = await http.request<z.infer<typeof assetFieldValueResponseSchema>>({
    path: LIBRARY_API.assetFields,
    method: 'PUT',
    body: request,
    schema: assetFieldValueResponseSchema,
  });
  return value;
}

/** Every asset's stored value for one field — the board's lane map in one read. */
export async function listFieldValuesByAsset(params: {
  brandId: string;
  fieldId: string;
}): Promise<Map<string, CustomFieldValue>> {
  const { values } = await http.request<z.infer<typeof fieldValuesByAssetResponseSchema>>({
    path: libraryApiPath(LIBRARY_API.assetFields, params),
    schema: fieldValuesByAssetResponseSchema,
  });
  return new Map(values.map((entry) => [entry.assetId, entry.value]));
}

import type { ZodType } from 'zod';
import { getApiBaseUrl } from '@/lib/api/config';
import { assertOk, markFetchFailure } from '@/lib/api/errors';
import { backendTimeoutPolicy, fetchWithTimeout } from '@/lib/api/timeout';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';

/**
 * POSTs a multipart form (files beside text fields) to the Backend with the bearer.
 * http.request sends JSON only; the browser writes this body's boundary itself, so no
 * Content-Type is set here. A failure throws an ApiError, as http.request does.
 */
export async function postBackendForm<T>(
  path: string,
  form: FormData,
  schema: ZodType<T>,
): Promise<T> {
  const token = await getBrowserAccessToken();
  const response = await fetchWithTimeout(backendTimeoutPolicy)(`${getApiBaseUrl()}${path}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  }).catch((error: unknown) => {
    throw markFetchFailure(error);
  });
  await assertOk(response);
  return schema.parse(await response.json());
}

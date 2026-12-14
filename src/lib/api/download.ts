import { getApiBaseUrl } from '@/lib/api/config';
import { assertOk, markFetchFailure } from '@/lib/api/errors';
import { fetchWithTimeout, LONG_OPERATION_TIMEOUT_MS } from '@/lib/api/timeout';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';

/**
 * Saves a file the Backend answers with Content-Disposition, under the name it gives. A link the
 * browser follows cannot carry the bearer, so the file is fetched and saved from a blob, and a
 * failure surfaces as an ApiError instead of a downloaded JSON body. The Backend builds the file
 * before it answers, so the wait is a job's, not a read's.
 */
export async function downloadBackendFile(path: string): Promise<void> {
  const token = await getBrowserAccessToken();
  const bounded = fetchWithTimeout(() => LONG_OPERATION_TIMEOUT_MS);
  const response = await bounded(`${getApiBaseUrl()}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }).catch((error: unknown) => {
    throw markFetchFailure(error);
  });
  await assertOk(response);
  const disposition = response.headers.get('content-disposition') ?? '';
  const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'export';
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

import {
  LIBRARY_API,
  type LibrarySignRequest,
  type LibrarySignResponse,
  librarySignResponseSchema,
} from '@continuum/contracts';
import { http } from '@/lib/api/http';

/**
 * One Library asset signed by the Backend as the caller: the head with its poster and type, or an
 * exact version. A refusal throws ApiError: 404 when the row or its file is gone (a placeholder,
 * not a fault), 403 when storage refuses, 500 otherwise.
 */
export function signLibraryAssetUrl(
  input: LibrarySignRequest,
  signal?: AbortSignal,
): Promise<LibrarySignResponse> {
  return http.request({
    path: LIBRARY_API.sign,
    method: 'POST',
    body: input,
    schema: librarySignResponseSchema,
    signal,
  });
}

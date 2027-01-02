import { afterEach, describe, expect, it, mock } from 'bun:test';
import { ApiError } from '@/lib/api/errors';

const answer = {
  integrationId: 'login-1',
  profileName: 'Gallery House',
  outcome: 'no_page_role',
  pages: [],
  pagesWithoutPostingRole: [],
};
const requestMock = mock(async (_options: { path: string; method?: string }) => answer);
const httpModule = await import('@/lib/api/http');
mock.module('@/lib/api/http', () => ({ ...httpModule, http: { request: requestMock } }));

const { isLinkedInOrganicLogin, linkedInPagesFailure, refreshLinkedInPages } = await import(
  './linkedinPages'
);

afterEach(() => requestMock.mockClear());

describe('isLinkedInOrganicLogin', () => {
  it('is true only for the LinkedIn login that holds Pages', () => {
    expect(isLinkedInOrganicLogin({ provider: 'linkedin', identity: 'li-1:organic' })).toBe(true);
    expect(isLinkedInOrganicLogin({ provider: 'linkedin', identity: 'ads@acme.test' })).toBe(false);
    expect(isLinkedInOrganicLogin({ provider: 'linkedin', identity: null })).toBe(false);
    expect(isLinkedInOrganicLogin({ provider: 'meta', identity: 'x:organic' })).toBe(false);
  });
});

describe('refreshLinkedInPages', () => {
  it('asks the Backend about one saved login', async () => {
    expect(await refreshLinkedInPages('login-1')).toMatchObject({ outcome: 'no_page_role' });
    expect(requestMock.mock.calls[0]?.[0]).toMatchObject({
      path: '/integrations/linkedin/connections/login-1/pages/refresh',
      method: 'POST',
    });
  });
});

describe('linkedInPagesFailure', () => {
  const refused = (status: number, error: string) =>
    new ApiError(error, status, undefined, { error });

  it('reads the code the Backend refused with', () => {
    expect(linkedInPagesFailure(refused(409, 'linkedin_reconnect_required'))).toBe(
      'linkedin_reconnect_required',
    );
    expect(linkedInPagesFailure(refused(502, 'linkedin_unavailable'))).toBe('linkedin_unavailable');
  });

  it('leaves any other failure to the shared error copy', () => {
    expect(linkedInPagesFailure(refused(500, 'internal_error'))).toBeNull();
    expect(linkedInPagesFailure(new TypeError('network'))).toBeNull();
  });
});

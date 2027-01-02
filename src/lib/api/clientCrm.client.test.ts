import { beforeEach, describe, expect, it, mock } from 'bun:test';

const requestMock = mock((_options: Record<string, unknown>) => Promise.resolve({}));

mock.module('@/lib/api/http', () => ({ http: { request: requestMock } }));

const { configFixture } = await import(
  '@/components/paid-media/optimizer/dashboard/__fixtures__/clientCrmPayload'
);
const { ApiError } = await import('@/lib/api/errors');
const { CLIENT_CRM_API_PREFIX, clientCrmConfigResponseSchema, clientCrmDashboardResponseSchema } =
  await import('./clientCrm.contracts');
const { getClientCrmConfig, getClientCrmDashboard, isClientCrmForbidden, putClientCrmConfig } =
  await import('./clientCrm.client');

const BRAND = '00000000-0000-4000-8000-0000000c1e02';

describe('clientCrm.client', () => {
  beforeEach(() => requestMock.mockClear());

  it('reads the dashboard of the brand the user is in, through the contract envelope', async () => {
    await getClientCrmDashboard(BRAND);

    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: `${CLIENT_CRM_API_PREFIX}/dashboard?brandId=${BRAND}`,
        schema: clientCrmDashboardResponseSchema,
      }),
    );
  });

  it('reads and writes the config with the contract schema on both sides', async () => {
    await getClientCrmConfig(BRAND);
    await putClientCrmConfig(BRAND, configFixture);

    expect(requestMock.mock.calls[0]?.[0]).toMatchObject({
      path: `${CLIENT_CRM_API_PREFIX}/config?brandId=${BRAND}`,
      schema: clientCrmConfigResponseSchema,
    });
    expect(requestMock.mock.calls[1]?.[0]).toMatchObject({
      path: `${CLIENT_CRM_API_PREFIX}/config?brandId=${BRAND}`,
      method: 'PUT',
      body: configFixture,
    });
  });

  it('refuses to send a config that breaks the contract', () => {
    const broken = {
      ...configFixture,
      piloto: { ...configFixture.piloto, moneda: 'USD' },
    } as unknown as typeof configFixture;

    expect(() => putClientCrmConfig(BRAND, broken)).toThrow();
    expect(requestMock).not.toHaveBeenCalled();
  });

  it('recognises the 403 the Backend answers to a role that may not edit', () => {
    expect(isClientCrmForbidden(new ApiError('forbidden', 403))).toBe(true);
    expect(isClientCrmForbidden(new ApiError('failed', 500))).toBe(false);
    expect(isClientCrmForbidden(new Error('x'))).toBe(false);
  });
});

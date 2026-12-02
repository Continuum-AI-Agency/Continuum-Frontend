import { beforeEach, describe, expect, it, mock } from 'bun:test';

let edgeAnswer: { data: unknown; error: unknown } = { data: null, error: null };
const captured: string[] = [];

mock.module('next/cache', () => ({ revalidatePath: () => undefined, updateTag: () => undefined }));
mock.module('@/lib/posthog-server', () => ({
  getPostHogClient: () => ({
    capture: (event: { event: string }) => captured.push(event.event),
    shutdown: async () => undefined,
  }),
}));
mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getSession: async () => ({
        data: { session: { access_token: 'jwt', user: { id: 'user-1' } } },
      }),
    },
    functions: { invoke: async () => edgeAnswer },
  }),
}));

const { createMagicLinkAction } = await import('./actions');

describe('createMagicLinkAction', () => {
  beforeEach(() => {
    captured.length = 0;
  });

  // Onboarding re-submits the team step; an existing member used to fail the whole step.
  it('resolves for an email that is already a member, with no link and no invite event', async () => {
    edgeAnswer = {
      data: { alreadyMember: true, link: null, inviteId: null, emailSent: false },
      error: null,
    };

    await expect(
      createMagicLinkAction('brand-1', 'member@example.test', 'viewer'),
    ).resolves.toEqual({ link: null, inviteId: null, emailSent: false, alreadyMember: true });
    expect(captured).toEqual([]);
  });

  it('returns a created invite as before', async () => {
    edgeAnswer = {
      data: { link: 'https://app.example/invite/t', inviteId: 'invite-1', emailSent: true },
      error: null,
    };

    const result = await createMagicLinkAction('brand-1', 'new@example.test', 'viewer');

    expect(result).toMatchObject({ link: 'https://app.example/invite/t', inviteId: 'invite-1' });
    expect(captured).toEqual(['team_member_invited']);
  });
});

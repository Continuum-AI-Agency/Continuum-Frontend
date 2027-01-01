// Old /jaina links land on /chat with everything they carried.

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAT_PATH, chatRedirectHref } from './chatRoute';

describe('chatRedirectHref', () => {
  it('sends a bare /jaina to /chat', () => {
    expect(chatRedirectHref({})).toBe(CHAT_PATH);
  });

  it('keeps the thread, the prepared question and its platform, in order', () => {
    expect(
      chatRedirectHref({
        sessionId: 'thread-1',
        platform: 'google',
        new: '1',
        prompt: '¿Qué pasó con el CPA?',
      }),
    ).toBe(
      '/chat?sessionId=thread-1&platform=google&new=1&prompt=%C2%BFQu%C3%A9+pas%C3%B3+con+el+CPA%3F',
    );
  });

  it('keeps repeated params and drops absent ones', () => {
    expect(chatRedirectHref({ tag: ['a', 'b'], missing: undefined })).toBe('/chat?tag=a&tag=b');
  });
});

describe('the /jaina page', () => {
  const page = readFileSync(
    join(import.meta.dir, '../../app/[locale]/(post-auth)/jaina/page.tsx'),
    'utf8',
  );

  it('only redirects to the chat, before reading anything', () => {
    expect(page).toMatch(/redirect\(chatRedirectHref\(\(await searchParams\) \?\? \{\}\)\)/);
    expect(page).not.toMatch(/ProductGate|getActiveBrandContext/);
  });
});

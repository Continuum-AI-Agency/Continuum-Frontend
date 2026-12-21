import { describe, expect, it } from 'bun:test';
import { thumbnailExpired, usableThumbnail } from './thumbnail';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const hex = (ms: number) => Math.floor(ms / 1000).toString(16);
const meta = (endMs: number) =>
  `https://scontent.example-1.fna.fbcdn.net/v/t45/1.jpg?stp=dst-jpg&oe=${hex(endMs)}&oh=00_x`;
const b64url = (value: object) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const signed = (expSeconds: number) =>
  `https://project.supabase.co/storage/v1/object/sign/bucket/a.jpg?token=${b64url({ alg: 'HS256' })}.${b64url({ url: 'bucket/a.jpg', exp: expSeconds })}.sig`;

describe('thumbnailExpired', () => {
  it('reads the end Meta signs into a CDN link', () => {
    expect(thumbnailExpired(meta(NOW - 60_000), NOW)).toBe(true);
    expect(thumbnailExpired(meta(NOW + 60_000), NOW)).toBe(false);
  });

  it('reads the exp of a Supabase signed link', () => {
    expect(thumbnailExpired(signed(NOW / 1000 - 60), NOW)).toBe(true);
    expect(thumbnailExpired(signed(NOW / 1000 + 3600), NOW)).toBe(false);
  });

  it('treats any other link, or one it cannot read, as alive', () => {
    expect(thumbnailExpired('https://cdn.example/a.jpg?oe=1', NOW)).toBe(false);
    expect(thumbnailExpired('https://x.fbcdn.net/a.jpg', NOW)).toBe(false);
    expect(
      thumbnailExpired('https://p.supabase.co/storage/v1/object/sign/b/a.jpg?token=junk', NOW),
    ).toBe(false);
    expect(thumbnailExpired('not a url', NOW)).toBe(false);
    expect(thumbnailExpired(null, NOW)).toBe(false);
  });
});

describe('usableThumbnail', () => {
  it('keeps a live link and answers null for a dead or missing one', () => {
    expect(usableThumbnail(meta(NOW + 60_000), NOW)).toBe(meta(NOW + 60_000));
    expect(usableThumbnail(meta(NOW - 60_000), NOW)).toBeNull();
    expect(usableThumbnail(undefined, NOW)).toBeNull();
  });
});

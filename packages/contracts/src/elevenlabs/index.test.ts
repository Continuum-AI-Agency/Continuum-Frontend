import { describe, expect, it } from 'bun:test';
import {
  decodeElevenLabsLipSyncJobId,
  elevenLabsLipSyncRequestSchema,
  encodeElevenLabsLipSyncJobId,
} from './index';

const brandId = '11111111-2222-4333-8444-555555555555';
const face = { assetId: '11111111-2222-4333-8444-666666666666' };
const line = { url: 'https://example.com/line.mp3' };

describe('elevenLabsLipSyncRequestSchema', () => {
  it('accepts one face and one audio file with defaults', () => {
    const parsed = elevenLabsLipSyncRequestSchema.parse({
      brandId,
      speakers: [{ id: 'a', image: face }],
      turns: [{ speakerId: 'a', audio: line }],
    });
    expect(parsed.model).toBe('creatify-aurora-2');
    expect(parsed.resolution).toBe('720p');
  });

  it('accepts a two-speaker dialogue and keeps the turns in spoken order', () => {
    const parsed = elevenLabsLipSyncRequestSchema.parse({
      brandId,
      speakers: [
        { id: 'a', image: face },
        { id: 'b', image: { base64: 'iVBORw0KGgoAAAANSUhEUg', mimeType: 'image/png' } },
      ],
      turns: [
        { speakerId: 'a', audio: line },
        { speakerId: 'b', audio: line },
        { speakerId: 'a', audio: line },
      ],
    });
    expect(parsed.turns.map((t) => t.speakerId)).toEqual(['a', 'b', 'a']);
  });

  it('refuses a turn whose speaker is not listed, and duplicate speaker ids', () => {
    const result = elevenLabsLipSyncRequestSchema.safeParse({
      brandId,
      speakers: [
        { id: 'a', image: face },
        { id: 'a', image: face },
      ],
      turns: [{ speakerId: 'c', audio: line }],
    });
    expect(result.success).toBe(false);
    const messages = result.success ? [] : result.error.issues.map((i) => i.message);
    expect(messages).toContain('Speaker ids must be unique.');
    expect(messages.some((m) => m.includes('"c"'))).toBe(true);
  });

  it('refuses plain http URLs and 1080p on the first-generation model', () => {
    expect(
      elevenLabsLipSyncRequestSchema.safeParse({
        brandId,
        speakers: [{ id: 'a', image: { url: 'http://example.com/a.png' } }],
        turns: [{ speakerId: 'a', audio: line }],
      }).success,
    ).toBe(false);
    expect(
      elevenLabsLipSyncRequestSchema.safeParse({
        brandId,
        speakers: [{ id: 'a', image: face }],
        turns: [{ speakerId: 'a', audio: line }],
        model: 'creatify-aurora',
        resolution: '1080p',
      }).success,
    ).toBe(false);
  });
});

describe('lip-sync job ids', () => {
  it('round-trip the generation ids in order', () => {
    const jobId = encodeElevenLabsLipSyncJobId(['JWr5N6X9ZTqf8jD2LmQb', 'Q8mVr2LpXcT4nB6yJdKw']);
    expect(jobId).toBe('ell_JWr5N6X9ZTqf8jD2LmQb.Q8mVr2LpXcT4nB6yJdKw');
    expect(decodeElevenLabsLipSyncJobId(jobId)).toEqual([
      'JWr5N6X9ZTqf8jD2LmQb',
      'Q8mVr2LpXcT4nB6yJdKw',
    ]);
  });

  it('reject anything that is not one', () => {
    expect(decodeElevenLabsLipSyncJobId('ell_')).toBeNull();
    expect(decodeElevenLabsLipSyncJobId('ell_a/../b')).toBeNull();
    expect(decodeElevenLabsLipSyncJobId('job_abc')).toBeNull();
  });
});

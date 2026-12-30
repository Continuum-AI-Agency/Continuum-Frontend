import { describe, expect, it } from 'bun:test';
import {
  organicFormatChoiceRequestSchema,
  organicFormatChoiceResponseSchema,
} from './format-choice';
import { publishFailureNoticeSchema } from './publishing';

describe('format choice wire', () => {
  it('takes publish_as_reel alone, with the version the caller saw', () => {
    expect(
      organicFormatChoiceRequestSchema.parse({
        choice: 'publish_as_reel',
        expected_updated_at: '2026-12-28T10:00:00.000Z',
      }),
    ).toEqual({ choice: 'publish_as_reel', expected_updated_at: '2026-12-28T10:00:00.000Z' });
  });

  it('needs the new file for replace_media', () => {
    expect(organicFormatChoiceRequestSchema.safeParse({ choice: 'replace_media' }).success).toBe(
      false,
    );
    const parsed = organicFormatChoiceRequestSchema.parse({
      choice: 'replace_media',
      media: {
        publishingAssets: [
          {
            role: 'primary',
            kind: 'image',
            storagePath: 'brand-1/photo.jpg',
            storageUrl: 'https://cdn.example.com/photo.jpg',
          },
        ],
      },
    });
    expect(parsed.choice).toBe('replace_media');
  });

  it('refuses an option that does not exist, or a format smuggled in', () => {
    expect(organicFormatChoiceRequestSchema.safeParse({ choice: 'auto' }).success).toBe(false);
    expect(
      organicFormatChoiceRequestSchema.safeParse({ choice: 'publish_as_reel', format: 'STORY' })
        .success,
    ).toBe(false);
  });

  it('describes the draft after the pick', () => {
    const response = organicFormatChoiceResponseSchema.parse({
      draft_id: 'draft-1',
      status: 'draft',
      updated_at: '2026-12-28T10:00:01.000Z',
      format: 'REEL',
      formatChoice: null,
      publishable: true,
      blockers: [],
      needs_approval: true,
    });
    expect(response.needs_approval).toBe(true);
  });

  it('carries the choices on a stopped draft notice', () => {
    expect(
      publishFailureNoticeSchema.parse({
        kind: 'format_choice',
        action: 'choose_format',
        platform: 'instagram',
        locale: 'es',
        reason: 'Esta publicación solo tiene un video.',
        choices: ['publish_as_reel', 'replace_media'],
      }).choices,
    ).toEqual(['publish_as_reel', 'replace_media']);
  });
});

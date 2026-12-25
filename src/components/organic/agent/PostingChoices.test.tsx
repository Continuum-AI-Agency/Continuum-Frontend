import { describe, expect, it } from 'bun:test';
import { postingPlatforms } from './PostingChoices';

describe('posting platforms', () => {
  it('offers the option networks in canonical order, and only when every option is one', () => {
    expect(postingPlatforms('Where should we post?', ['YouTube', 'Instagram', 'TikTok'])).toEqual(
      ['instagram', 'tiktok', 'youtube'],
    );
    expect(postingPlatforms('Where should we post?', ['Instagram', 'June'])).toBeNull();
  });

  it('reads plain posting questions and leaves analytics and captions alone', () => {
    for (const text of [
      'Where should I post this?',
      'Which platforms?',
      '¿En qué redes quieres publicar?',
      'Onde devemos publicar?',
    ]) {
      expect(postingPlatforms(text, [])).toHaveLength(6);
    }
    expect(postingPlatforms('Post to Instagram or Facebook?', [])).toEqual([
      'instagram',
      'facebook',
    ]);
    for (const text of ['Which platform performed best?', 'Do you like this caption?']) {
      expect(postingPlatforms(text, [])).toBeNull();
    }
  });
});

import { describe, expect, it } from 'bun:test';
import { describeSource, documentFormatLabel, tapIntent } from './previewModel';

describe('tapIntent', () => {
  it('previews on the first touch tap and acts on the second', () => {
    expect(tapIntent('touch', false)).toBe('preview');
    expect(tapIntent('touch', true)).toBe('activate');
  });

  it('acts at once for a mouse, a pen and a keyboard press', () => {
    expect(tapIntent('mouse', false)).toBe('activate');
    expect(tapIntent('pen', false)).toBe('activate');
    // A keyboard click carries no pointer.
    expect(tapIntent(null, false)).toBe('activate');
    expect(tapIntent(undefined, false)).toBe('activate');
  });
});

describe('describeSource', () => {
  it('names the site without www and keeps path, query and fragment', () => {
    expect(describeSource('https://www.example.com/a/b?x=1#top')).toEqual({
      host: 'example.com',
      rest: '/a/b?x=1#top',
      secure: true,
    });
  });

  it('says a plain-http link is not secure, and a site root has no rest', () => {
    expect(describeSource('http://example.org/')).toEqual({
      host: 'example.org',
      rest: '',
      secure: false,
    });
  });

  it('refuses what is not an http(s) URL', () => {
    expect(describeSource('javascript:alert(1)')).toBeNull();
    expect(describeSource('mailto:a@example.com')).toBeNull();
    expect(describeSource('not a url')).toBeNull();
  });
});

describe('documentFormatLabel', () => {
  it('reads the MIME type first', () => {
    expect(documentFormatLabel('application/pdf', 'brief')).toBe('PDF');
    expect(
      documentFormatLabel(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'x',
      ),
    ).toBe('DOCX');
  });

  it('falls back to the extension when the browser reports no MIME', () => {
    expect(documentFormatLabel('', 'notes.md')).toBe('MD');
    expect(documentFormatLabel(undefined, 'deck.key')).toBe('KEY');
  });

  it('says nothing rather than guess', () => {
    expect(documentFormatLabel(null, 'README')).toBeNull();
    expect(documentFormatLabel('application/x-unknown', null)).toBeNull();
  });
});

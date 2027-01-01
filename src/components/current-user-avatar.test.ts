// The avatar's initials: the session's, or the page's own name for the person until it answers.

import { describe, expect, it } from 'bun:test';
import { pickInitials } from './current-user-avatar';

describe('pickInitials', () => {
  it('keeps the session’s initials once it has them', () => {
    expect(pickInitials('LM', 'Ana Ruiz')).toBe('LM');
  });

  it('uses the name the page knows while the session has none', () => {
    expect(pickInitials('?', 'Ana Ruiz')).toBe('AR');
    expect(pickInitials('?', 'ana')).toBe('A');
  });

  it('stays «?» with no name, or a blank one', () => {
    expect(pickInitials('?')).toBe('?');
    expect(pickInitials('?', null)).toBe('?');
    expect(pickInitials('?', '   ')).toBe('?');
  });
});

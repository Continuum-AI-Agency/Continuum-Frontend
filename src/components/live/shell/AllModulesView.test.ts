import { describe, expect, test } from 'bun:test';
import { nowLinkOf, placedModuleIdOf } from './AllModulesView';

// A module added from the catalog lands in the person's layer of Now, under the shared base, often
// dozens of modules down. "Added" alone read as nothing having happened, so the card links to the
// module on Now, which scrolls to it and flashes it.
describe('a module added from the catalog', () => {
  test('is found in the op answer by its type, wherever the answer lists it', () => {
    const answer = [
      { id: 'moved-by-layout', type: 'home-brief' },
      { id: 'placed', type: 'paid-action-outcomes' },
    ];
    expect(placedModuleIdOf(answer, 'paid-action-outcomes')).toBe('placed');
    expect(placedModuleIdOf(answer, 'paid-budget-changes')).toBeNull();
  });

  test('links to Now opened on that module, or to Now when the answer named none', () => {
    expect(nowLinkOf('0b6f6c3e-2f7a-4d55-9d0e-6a1f3f5b2c11')).toBe(
      '/dashboard?module=0b6f6c3e-2f7a-4d55-9d0e-6a1f3f5b2c11',
    );
    expect(nowLinkOf('')).toBe('/dashboard');
  });
});

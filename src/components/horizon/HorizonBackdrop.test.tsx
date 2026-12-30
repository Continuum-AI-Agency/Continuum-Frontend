import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { HorizonBackdrop } from './HorizonBackdrop';

afterEach(cleanup);

function Page({ active }: { active?: boolean }) {
  const panelRef = useRef<HTMLElement>(null);
  return (
    <main>
      <HorizonBackdrop panelRef={panelRef} active={active} className="lg:absolute" />
      <section ref={panelRef} />
    </main>
  );
}

test('the still is shown and hidden from assistive technology when the live horizon cannot run', () => {
  const { container, rerender, unmount } = render(<Page />);
  const backdrop = container.querySelector('[aria-hidden="true"]');
  expect(backdrop?.className).toContain('lg:absolute');
  expect(backdrop?.className).not.toContain('lg:fixed');
  expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
  expect(container.querySelector('canvas')?.className).toContain('opacity-0');
  rerender(<Page active />);
  unmount();
});

test('every still it names is in public/', () => {
  const { container } = render(<Page />);
  const paths = [...container.querySelectorAll('source, img')].map(
    (node) => node.getAttribute('srcset') ?? node.getAttribute('src') ?? '',
  );
  expect(paths).toHaveLength(3);
  const root = join(import.meta.dir, '../../../public');
  for (const path of paths) expect(existsSync(join(root, path))).toBe(true);
});

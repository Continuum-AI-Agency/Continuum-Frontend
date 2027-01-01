// The Live glyph is pasted in as inner SVG markup (one line to change the owner's pick); it must
// draw every path of it, stroked like the rest of the set.

import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { glyphFromMarkup, LiveIcon } from './navIcons';

describe('glyphFromMarkup', () => {
  it('reads each self-closing element with its attributes in React’s names', () => {
    expect(
      glyphFromMarkup('<path d="M1 2L3 4"/><circle cx="12" cy="11.4" r="5.0" stroke-width="2"/>'),
    ).toEqual([
      ['path', { d: 'M1 2L3 4' }],
      ['circle', { cx: '12', cy: '11.4', r: '5.0', strokeWidth: '2' }],
    ]);
  });
});

describe('LiveIcon', () => {
  it('draws the ring and both sparks, monochrome in currentColor', () => {
    const svg = renderToStaticMarkup(<LiveIcon className="size-[20px] stroke-[1.75]" />);
    expect(svg.match(/<path /g)).toHaveLength(3);
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain('fill="none"');
    expect(svg).toContain('stroke-linecap="round"');
    expect(svg).not.toContain('gradient');
  });
});

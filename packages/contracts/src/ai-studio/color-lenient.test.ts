import { describe, expect, test } from 'bun:test';
import { parseColorLenient } from './color-lenient';

const N = 'COLOR_NORMALIZED';
const A = 'COLOR_ALPHA_DROPPED';

describe('a colour as lenient rendering reads it', () => {
  test.each([
    // An already-canonical #rrggbb is untouched and says nothing.
    ['#ff8800', '#ff8800', undefined],
    ['#000000', '#000000', undefined],
    // Hex, any length, with or without #, any case, any surrounding space.
    ['#FF8800', '#ff8800', N],
    [' #ff8800 ', '#ff8800', N],
    ['ff8800', '#ff8800', N],
    ['#f80', '#ff8800', N],
    ['F80', '#ff8800', N],
    ['#f80f', '#ff8800', N],
    ['#ff8800ff', '#ff8800', N],
    ['#f808', '#ff8800', A],
    ['ff880080', '#ff8800', A],
    // rgb() and rgba(): commas or spaces, `/` alpha, percentages, clamped.
    ['rgb(255, 136, 0)', '#ff8800', N],
    ['RGB(255 136 0)', '#ff8800', N],
    ['rgba(255,136,0,1)', '#ff8800', N],
    ['rgb(255 136 0 / 100%)', '#ff8800', N],
    ['rgb(100%, 0%, 50%)', '#ff0080', N],
    ['rgb(300, -5, 0)', '#ff0000', N],
    ['rgba(255, 136, 0, 0.5)', '#ff8800', A],
    ['rgb(255 136 0 / 50%)', '#ff8800', A],
    ['rgba(255 136 0 / .25)', '#ff8800', A],
    // hsl() and hsla(): degrees or other units, bare or percent saturation and lightness.
    ['hsl(0, 100%, 50%)', '#ff0000', N],
    ['hsl(120 100% 25%)', '#008000', N],
    ['hsl(240deg 100% 50%)', '#0000ff', N],
    ['hsl(0.5turn 100% 50%)', '#00ffff', N],
    ['hsl(200grad 100% 50%)', '#00ffff', N],
    ['hsl(-120, 100%, 50%)', '#0000ff', N],
    ['hsl(0 0 100)', '#ffffff', N],
    ['hsla(0, 100%, 50%, 1)', '#ff0000', N],
    ['hsla(0, 100%, 50%, 0.4)', '#ff0000', A],
    ['hsl(0 100% 50% / 40%)', '#ff0000', A],
    // Named colours and transparent.
    ['red', '#ff0000', N],
    ['RebeccaPurple', '#663399', N],
    [' lightgoldenrodyellow ', '#fafad2', N],
    ['grey', '#808080', N],
    ['transparent', '#000000', A],
  ] as const)('%p is %p', (input, hex, code) => {
    expect(parseColorLenient(input)).toEqual(code ? { hex, code } : { hex });
  });

  test.each([
    '',
    '   ',
    '#ff888',
    '#ff88000',
    '#gg8800',
    'rgb(255, 136)',
    'rgb(255, 136, 0, 0.5, 1)',
    'rgb(255 136 zero)',
    'rgb(255 136 0 / )',
    'rgb(1 2 3 / 4 / 5)',
    'hsl(red 100% 50%)',
    'hsl(10px 100% 50%)',
    'cmyk(0, 0, 0, 0)',
    'notacolor',
    'constructor',
    'currentcolor',
  ])('%p is no colour', (input) => {
    expect(parseColorLenient(input)).toBeNull();
  });
});

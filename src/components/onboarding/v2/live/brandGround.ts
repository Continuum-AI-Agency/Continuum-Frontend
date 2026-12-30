import type { CSSProperties } from 'react';

const NIGHT = '#0a0a0c';
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export const paintableColors = (colors: string[]) =>
  colors.filter((color) => HEX_COLOR.test(color));

/**
 * The onboarding surface: the horizon's night and cream, whatever theme the app is in. Once the
 * brand has a color the night takes a little of it, little enough that cream text stays readable
 * on any color.
 */
export function brandGround(colors: string[]): CSSProperties {
  const [brandColor] = paintableColors(colors);
  return {
    '--background': brandColor ? `color-mix(in oklab, ${brandColor} 14%, ${NIGHT})` : NIGHT,
    '--foreground': '#f3efe6',
    '--card': 'color-mix(in oklab, #f3efe6 6%, var(--background))',
    '--card-foreground': '#f3efe6',
    '--muted': 'color-mix(in oklab, #f3efe6 9%, var(--background))',
    '--muted-foreground': '#bab5ab',
    '--border': 'color-mix(in oklab, #f3efe6 16%, transparent)',
    '--input': 'color-mix(in oklab, #f3efe6 22%, transparent)',
  } as CSSProperties;
}

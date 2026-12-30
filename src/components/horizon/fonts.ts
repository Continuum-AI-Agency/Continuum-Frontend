// The two faces of the horizon scenes: Clash Display for the headline, Futura Maxi for the wordmark.
import localFont from 'next/font/local';

export const horizonDisplayFont = localFont({
  src: './ClashDisplay-Variable.woff2',
  weight: '200 700',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});

export const horizonLogoFont = localFont({
  src: './FuturaMaxi-Bold.woff2',
  weight: '700',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});

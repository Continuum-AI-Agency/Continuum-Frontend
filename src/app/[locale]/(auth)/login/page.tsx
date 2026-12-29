import localFont from 'next/font/local';
import { LoginScene } from './LoginScene';

const clashDisplay = localFont({
  src: './ClashDisplay-Variable.woff2',
  weight: '200 700',
  display: 'swap',
});
const futuraMaxi = localFont({ src: './FuturaMaxi-Bold.woff2', weight: '700', display: 'swap' });

// Fully prerendered: the form reads the query string in the browser (loginParams.ts), because
// awaiting searchParams here would render the whole page again for every visitor.
export default function LoginPage() {
  return <LoginScene displayFont={clashDisplay.className} logoFont={futuraMaxi.className} />;
}

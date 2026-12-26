import { LanguageSelector } from '@/components/i18n/LanguageSelector';
import { ContinuumWordmark } from '@/components/shared/ContinuumWordmark';
import styles from '@/lib/ui/nightSky.module.css';
import { LoginForm } from './LoginForm';
import { LoginStarfield } from './LoginStarfield';

// Fully prerendered: the form reads the query string in the browser (loginParams.ts), because
// awaiting searchParams here would render the whole page again for every visitor.
export default function LoginPage() {
  return (
    <main className={`${styles.sky} min-h-[100dvh] w-full max-w-full overflow-x-hidden`}>
      <div className="relative z-10 flex min-h-[100dvh] items-center justify-center px-4 py-8 text-foreground sm:px-6 lg:px-8">
        <LoginStarfield className="w-full max-w-[28rem]">
          <div className="mb-5 flex justify-center sm:mb-7">
            <ContinuumWordmark onDark className="h-10 w-auto sm:h-12" />
          </div>

          <div className="mb-4 flex justify-end">
            <LanguageSelector scope="browser" onDark />
          </div>
          <LoginForm />
        </LoginStarfield>
      </div>
    </main>
  );
}

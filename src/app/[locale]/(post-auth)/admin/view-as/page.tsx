import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ViewAsWorkspace } from '@/components/admin/viewAs/ViewAsWorkspace';
import { Card, CardContent } from '@/components/ui/card';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

// The page guard is a courtesy; admin-view-as re-checks the live admin flag on every call.
export default async function AdminViewAsPage() {
  const server = await createSupabaseServerClient();
  const { data, error } = await server.auth.getUser();
  if (error || !data?.user) redirect('/login');
  if (!isAdminUser(data.user)) redirect('/');

  const t = await getTranslations('admin');
  return (
    <div className="flex h-[var(--app-content-h)] min-h-0 w-full max-w-none flex-col overflow-hidden px-[var(--page-pad-inline)] py-[var(--page-pad-block)]">
      <div className="shrink-0 space-y-1 pb-[var(--page-section-gap)]">
        <h1 className="text-xl font-semibold text-foreground">{t('viewAs.title')}</h1>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <Card className="glass-panel border-subtle py-0">
          <CardContent className="p-[var(--card-pad)]">
            <ViewAsWorkspace />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

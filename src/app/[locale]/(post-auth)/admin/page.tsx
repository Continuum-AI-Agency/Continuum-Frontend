import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AdminUserList } from '@/components/admin/AdminUserList';
import { resolveAdminTab } from '@/components/admin/adminUserListUtils';
import type {
  AdminListResponse,
  AdminPagination,
  AdminUser,
  PermissionRow,
} from '@/components/admin/adminUserTypes';
import { Eye } from '@/components/icons';
import { PageTopBar } from '@/components/navigation/PageTopBar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type AdminData = {
  users: AdminUser[];
  permissions: PermissionRow[];
  pagination: AdminPagination;
  billingLive?: boolean;
  loadError?: string;
};

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

function parseNumericParam(value: string | string[] | undefined, fallback: number): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.floor(parsed);
}

function parseStringParam(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw : '';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

async function fetchAdminUsers(params: {
  page: number;
  pageSize: number;
  query?: string;
  loadDirectory: boolean;
}): Promise<AdminData> {
  const server = await createSupabaseServerClient();
  const { data: userData, error: userError } = await server.auth.getUser();
  if (userError || !userData?.user) {
    redirect('/login');
  }

  if (!isAdminUser(userData.user)) {
    redirect('/'); // guard
  }

  if (!params.loadDirectory) {
    return {
      users: [],
      permissions: [],
      pagination: {
        page: 1,
        pageSize: params.pageSize,
        totalCount: 0,
        totalPages: 0,
        nextPage: null,
        lastPage: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
    };
  }

  const { data: sessionData } = await server.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (!accessToken) {
    redirect('/login');
  }

  const trimmedQuery = params.query?.trim();
  const { data, error } = await server.functions.invoke<AdminListResponse>('admin-list-users', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: {
      page: params.page,
      perPage: params.pageSize,
      ...(trimmedQuery ? { query: trimmedQuery } : {}),
    },
  });

  if (error) {
    return {
      users: [],
      permissions: [],
      pagination: {
        page: params.page,
        pageSize: params.pageSize,
        totalCount: 0,
        totalPages: 0,
        nextPage: null,
        lastPage: 0,
        hasNextPage: false,
        hasPrevPage: params.page > 1,
      },
      loadError: error.message ?? 'Failed to load admin data (edge function error).',
    };
  }

  return (
    data ?? {
      users: [],
      permissions: [],
      pagination: {
        page: params.page,
        pageSize: params.pageSize,
        totalCount: 0,
        totalPages: 0,
        nextPage: null,
        lastPage: 0,
        hasNextPage: false,
        hasPrevPage: params.page > 1,
      },
    }
  );
}

type AdminPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const uiText = await getTranslations('admin');
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const page = Math.max(1, parseNumericParam(resolvedSearchParams.page, 1));
  const pageSize = clamp(
    parseNumericParam(
      resolvedSearchParams.pageSize ?? resolvedSearchParams.perPage,
      DEFAULT_PAGE_SIZE,
    ),
    1,
    MAX_PAGE_SIZE,
  );
  const query = parseStringParam(resolvedSearchParams.query).trim();

  const { users, permissions, pagination, billingLive, loadError } = await fetchAdminUsers({
    page,
    pageSize,
    query,
    loadDirectory: resolveAdminTab(parseStringParam(resolvedSearchParams.tab)) === 'users',
  });

  return (
    <div className="flex h-[var(--app-content-h)] min-h-0 w-full max-w-none flex-col overflow-hidden px-[var(--page-pad-inline)] py-[var(--page-pad-block)]">
      {/* One bar: the page's name and «View as» sit in the app header, not in a title row. */}
      <h1 className="sr-only">{uiText('admin_c1c224b')}</h1>
      <PageTopBar
        testIdPrefix="admin"
        title={uiText('admin_c1c224b')}
        tools={
          <Link
            href="/admin/view-as"
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            {uiText('viewAs.title')}
          </Link>
        }
        phoneTools={
          <Link
            href="/admin/view-as"
            aria-label={uiText('viewAs.title')}
            title={uiText('viewAs.title')}
            className={buttonVariants({ size: 'icon-sm', variant: 'ghost' })}
          >
            <Eye className="size-4" aria-hidden="true" />
          </Link>
        }
      />
      <div className="min-h-0 flex-1 overflow-hidden overscroll-contain">
        <Card className="glass-panel border-subtle shadow-brand-glow h-full py-0">
          <CardContent className="flex h-full min-h-0 flex-col p-[var(--card-pad)]">
            {loadError ? (
              <Alert variant="destructive" className="mb-4 shrink-0">
                <AlertTitle>{uiText('unable_to_load_admin_data_0310ba9')}</AlertTitle>
                <AlertDescription>{loadError}</AlertDescription>
              </Alert>
            ) : null}
            <AdminUserList
              users={users}
              permissions={permissions}
              pagination={pagination}
              searchQuery={query}
              billingLive={billingLive ?? false}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

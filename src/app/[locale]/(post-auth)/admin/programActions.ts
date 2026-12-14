'use server';

import {
  type AdminProgramPlan,
  type AdminProgramRefusal,
  type AdminProgramRoster,
  type AdminTrialSetupRequest,
  adminProgramPlanSchema,
  adminProgramRefusalOf,
  adminProgramRosterSchema,
  adminTrialSetupRequestSchema,
} from '@continuum/contracts';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * The admin console's Programs panel. Each action calls the SAME billing.admin_program_* /
 * admin_brand_merge SQL function as the MCP tool `admin_manage`, with the staff member's own
 * session: the function re-checks staff, previews without writing, and on apply refuses a
 * changed state (stale_preview) and writes its own audit row. A trial is the three existing
 * admin actions (brand create, owner invite, credit grant), each audited by its edge function.
 *
 * Actions return a result instead of throwing: a thrown Server Action error reaches the
 * browser redacted, and a refusal is an answer the panel has to name.
 */

export type ProgramWrite =
  | { action: 'program_enroll'; brand_id: string; starts_month?: string }
  | { action: 'program_unenroll'; brand_id: string }
  | { action: 'program_swap'; from_brand_id: string; to_brand_id: string; starts_month?: string }
  | { action: 'brand_merge'; from_brand_id: string; into_brand_id: string }
  | { action: 'program_undo'; audit_id: string };

export type ProgramActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; refusal: AdminProgramRefusal | 'unknown'; detail: string | null };

export type TrialStep = 'brand_create' | 'owner_invite' | 'credit_grant';

export type TrialOutcome =
  | { status: 'done'; brandId: string }
  | { status: 'partial'; brandId: string; done: TrialStep[]; failed: TrialStep; error: string };

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * The billing RPCs, structurally: the generated Supabase types do not carry the `billing`
 * schema (same pattern as `BrandAccessClient` in src/lib/billing/brandAccess.server.ts).
 */
type BillingRpcClient = {
  schema(name: 'billing'): {
    rpc(
      fn: string,
      args: object,
    ): PromiseLike<{ data: unknown; error: { code?: string; details?: string | null } | null }>;
  };
};

const refused = (
  refusal: AdminProgramRefusal | 'unknown',
  detail: string | null = null,
): { ok: false; refusal: AdminProgramRefusal | 'unknown'; detail: string | null } => ({
  ok: false,
  refusal,
  detail,
});

/** The panel is staff-only; the SQL checks again, this just answers early. */
async function staffClient(): Promise<{ server: ServerClient; userId: string } | null> {
  const server = await createSupabaseServerClient();
  const { data, error } = await server.auth.getUser();
  if (error || !data?.user || !isAdminUser(data.user)) return null;
  return { server, userId: data.user.id };
}

function rpcCall(
  write: ProgramWrite,
  mode: { apply: boolean; expected?: string; reason?: string },
) {
  const common = {
    p_apply: mode.apply,
    p_expected: mode.expected ?? null,
    p_reason: mode.reason?.trim() || null,
  };
  switch (write.action) {
    case 'program_enroll':
      return {
        fn: 'admin_program_enroll',
        args: { p_brand_id: write.brand_id, p_starts_month: write.starts_month || null, ...common },
      };
    case 'program_unenroll':
      return { fn: 'admin_program_unenroll', args: { p_brand_id: write.brand_id, ...common } };
    case 'program_swap':
      return {
        fn: 'admin_program_swap',
        args: {
          p_from_brand_id: write.from_brand_id,
          p_to_brand_id: write.to_brand_id,
          p_starts_month: write.starts_month || null,
          ...common,
        },
      };
    case 'brand_merge':
      return {
        fn: 'admin_brand_merge',
        args: {
          p_from_brand_id: write.from_brand_id,
          p_into_brand_id: write.into_brand_id,
          ...common,
        },
      };
    case 'program_undo':
      return { fn: 'admin_program_undo', args: { p_audit_id: write.audit_id, ...common } };
  }
}

async function callBilling<T>(
  server: ServerClient,
  fn: string,
  args: object,
  parse: (data: unknown) => T,
): Promise<ProgramActionResult<T>> {
  const billing = server as unknown as BillingRpcClient;
  const { data, error } = await billing.schema('billing').rpc(fn, args);
  if (error) {
    return refused(adminProgramRefusalOf(error.code) ?? 'unknown', error.details ?? null);
  }
  return { ok: true, data: parse(data) };
}

export async function loadProgramRosterAction(): Promise<ProgramActionResult<AdminProgramRoster>> {
  const staff = await staffClient();
  if (!staff) return refused('not_staff');
  return callBilling(
    staff.server,
    'admin_program_list',
    { p_program: null, p_include_inactive: true },
    (data) => adminProgramRosterSchema.parse(data),
  );
}

export async function previewProgramAction(
  write: ProgramWrite,
  reason?: string,
): Promise<ProgramActionResult<AdminProgramPlan>> {
  const staff = await staffClient();
  if (!staff) return refused('not_staff');
  const { fn, args } = rpcCall(write, { apply: false, reason });
  return callBilling(staff.server, fn, args, (data) => adminProgramPlanSchema.parse(data));
}

/** Applies exactly the previewed change set: `expected` is the preview's fingerprint. */
export async function applyProgramAction(
  write: ProgramWrite,
  expected: string,
  reason?: string,
): Promise<ProgramActionResult<AdminProgramPlan>> {
  const staff = await staffClient();
  if (!staff) return refused('not_staff');
  const { fn, args } = rpcCall(write, { apply: true, expected, reason });
  return callBilling(staff.server, fn, args, (data) => adminProgramPlanSchema.parse(data));
}

async function invokeEdge(server: ServerClient, slug: string, body: object) {
  const { data, error } = await server.functions.invoke(slug, { method: 'POST', body });
  return { data, error: error ? (error.message ?? String(error)) : null };
}

/** Brand create → owner invite → credit grant, in order; a later failure reports what ran. */
export async function setupTrialAction(
  input: AdminTrialSetupRequest,
): Promise<ProgramActionResult<TrialOutcome>> {
  const parsed = adminTrialSetupRequestSchema.safeParse(input);
  if (!parsed.success) return refused('invalid_argument', parsed.error.issues[0]?.message ?? null);
  const staff = await staffClient();
  if (!staff) return refused('not_staff');
  const trial = parsed.data;

  const created = await invokeEdge(staff.server, 'admin-access-actions', {
    action: 'create_brand',
    brandName: trial.brand_name,
    ownerUserId: staff.userId,
    client: true,
    ...(trial.timezone ? { timezone: trial.timezone } : {}),
  });
  const brandId = (created.data as { brand?: { id?: string } } | null)?.brand?.id;
  if (created.error || !brandId) return refused('unknown', created.error ?? 'no brand id');

  const done: TrialStep[] = ['brand_create'];
  const steps: Array<[TrialStep, string, object]> = [
    [
      'owner_invite',
      'brand_invite',
      { action: 'create', brandId, email: trial.owner_email, role: 'owner' },
    ],
    [
      'credit_grant',
      'admin-update-access',
      { brandId, addCreditsUsd: trial.credits_usd, reason: `trial for ${trial.owner_email}` },
    ],
  ];
  for (const [step, slug, body] of steps) {
    const { error } = await invokeEdge(staff.server, slug, body);
    if (error) return { ok: true, data: { status: 'partial', brandId, done, failed: step, error } };
    done.push(step);
  }
  return { ok: true, data: { status: 'done', brandId } };
}

/** The console's trial undo: the owner's invite (and membership, if they joined) goes. */
export async function revokeTrialInviteAction(
  brandId: string,
  email: string,
): Promise<ProgramActionResult<{ revoked: string }>> {
  const staff = await staffClient();
  if (!staff) return refused('not_staff');
  const { error } = await invokeEdge(staff.server, 'brand_invite', {
    action: 'remove_member',
    brandId,
    email,
  });
  if (error) return refused('unknown', error);
  return { ok: true, data: { revoked: email } };
}

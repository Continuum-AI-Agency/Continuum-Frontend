// What the current member may change in Settings, from their role on the active brand.
// One table instead of each section matching the member list by email: the Backend enforces the
// same rules (brand writes, ad_naming_schemas RLS, assertCanManageRooms), this only decides what
// the page offers.

export type SettingsRole = 'owner' | 'admin' | 'operator' | 'editor' | 'viewer' | 'member';

export type SettingsAccess = {
  role: SettingsRole | null;
  /** Brand name, logo, language, time zone, members and invites. */
  canEditBrand: boolean;
  canDeleteBrand: boolean;
  /** Brand DNA, the brand book and its re-analysis. `editor` is a legacy alias of operator. */
  canEditBrandDna: boolean;
  /** Projects, and the skill and prompt libraries. A viewer reads them. */
  canEditLibraries: boolean;
  /** The ad naming convention (ad_naming_schemas write RLS, paid_naming_schema_set). */
  canEditAdNaming: boolean;
  /** Installing a Slack workspace for the brand. */
  canManageSlackWorkspaces: boolean;
  /** Choosing the channels the brand posts to, and who approves there (assertCanManageRooms). */
  canManageSlackRooms: boolean;
};

const ROLES: readonly SettingsRole[] = ['owner', 'admin', 'operator', 'editor', 'viewer', 'member'];

export function parseSettingsRole(value: string | null | undefined): SettingsRole | null {
  return ROLES.includes(value as SettingsRole) ? (value as SettingsRole) : null;
}

export function settingsAccessForRole(value: string | null | undefined): SettingsAccess {
  const role = parseSettingsRole(value);
  const isAdmin = role === 'owner' || role === 'admin';
  const isOperator = isAdmin || role === 'operator' || role === 'editor';
  return {
    role,
    canEditBrand: isAdmin,
    canDeleteBrand: isAdmin,
    canEditBrandDna: isOperator,
    canEditLibraries: isOperator,
    canEditAdNaming: isOperator,
    canManageSlackWorkspaces: isAdmin,
    canManageSlackRooms: isOperator,
  };
}
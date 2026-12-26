import { describe, expect, test } from 'bun:test';
import { parseSettingsRole, settingsAccessForRole } from './access';

describe('settingsAccessForRole', () => {
  test('owners and admins can change everything', () => {
    for (const role of ['owner', 'admin']) {
      expect(settingsAccessForRole(role)).toEqual({
        role,
        canEditBrand: true,
        canDeleteBrand: true,
        canEditBrandDna: true,
        canEditLibraries: true,
        canEditAdNaming: true,
        canManageSlackWorkspaces: true,
        canManageSlackRooms: true,
      } as ReturnType<typeof settingsAccessForRole>);
    }
  });

  test('operators run the day-to-day but do not own the brand or its installs', () => {
    for (const role of ['operator', 'editor']) {
      const access = settingsAccessForRole(role);
      expect(access.canEditBrandDna).toBe(true);
      expect(access.canEditAdNaming).toBe(true);
      expect(access.canManageSlackRooms).toBe(true);
      expect(access.canEditBrand).toBe(false);
      expect(access.canDeleteBrand).toBe(false);
      expect(access.canManageSlackWorkspaces).toBe(false);
    }
  });

  test('viewers, members and unknown roles read only', () => {
    for (const role of ['viewer', 'member', 'superuser', null, undefined]) {
      const access = settingsAccessForRole(role);
      expect(Object.entries(access).filter(([key, value]) => key !== 'role' && value)).toEqual([]);
    }
  });

  test('keeps only roles it knows', () => {
    expect(parseSettingsRole('operator')).toBe('operator');
    expect(parseSettingsRole('superuser')).toBeNull();
  });
});

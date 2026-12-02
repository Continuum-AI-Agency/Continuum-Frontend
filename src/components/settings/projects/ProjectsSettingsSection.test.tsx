import { describe, expect, it, mock } from 'bun:test';
import type { Project } from '@continuum/contracts';
import { screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

const project = (id: string, name: string, status: Project['status']) =>
  ({
    id,
    name,
    status,
    leadUserId: null,
    color: '#336699',
    startsOn: null,
    endsOn: null,
    adAccountIds: [],
    campaignIds: [],
  }) as unknown as Project;

let projects: Project[] = [];

mock.module('@/lib/projects/hooks', () => ({
  useProjects: () => ({ projects, isLoading: false, isError: false }),
  useProjectMutations: () => ({ archive: mock(), update: mock() }),
}));
mock.module('@/hooks/useCurrentUserAvatar', () => ({
  useCurrentUserAvatar: () => ({ user: null }),
}));

const { ProjectsSettingsSection } = await import('./ProjectsSettingsSection');

describe('ProjectsSettingsSection', () => {
  it('does not tell a viewer to create a project', () => {
    projects = [];
    render(<ProjectsSettingsSection brandId="brand-a" canEdit={false} />);
    expect(screen.getByText(/An owner, admin or operator can create one/)).toBeTruthy();
  });

  it('offers Restore, not Archive, on an archived project', () => {
    projects = [project('00000000-0000-4000-8000-000000000001', 'Spring', 'archived')];
    render(<ProjectsSettingsSection brandId="brand-a" canEdit />);
    expect(screen.getByRole('button', { name: 'Restore Spring' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Archive Spring' })).toBeNull();
  });

  it('does not repeat the section title over an empty list', () => {
    projects = [];
    render(<ProjectsSettingsSection brandId="brand-a" canEdit />);
    expect(screen.queryByText('Projects')).toBeNull();
  });
});

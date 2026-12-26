import { afterEach, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

const refresh = mock(async () => {});
mock.module('@/lib/organic/skills', () => ({
  useBrandSkills: () => ({ skills: [], templates: [], all: [], isLoading: false, isError: true, refresh }),
  archiveBrandSkill: async () => {},
}));
mock.module('@/components/skills/SkillList', () => ({ SkillList: () => <p>skill list</p> }));

const { SkillsSettingsSection } = await import('./SkillsSettingsSection');

afterEach(cleanup);

it('says skills did not load instead of showing an empty library', () => {
  render(<SkillsSettingsSection brandId="brand-a" canEdit />);
  expect(screen.queryByText('skill list')).toBeNull();
  expect(screen.getByText("Skills didn't load.")).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(refresh).toHaveBeenCalledTimes(1);
});

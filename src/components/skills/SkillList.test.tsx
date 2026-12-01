import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { Skill } from '@continuum/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// The skills browser: search and surface filter, rows that open in place, editing in
// place, copying a library skill into a brand skill, and an archive that asks first.

const createBrandSkill = mock(async (_input: unknown) => ({}) as Skill);
const updateBrandSkill = mock(async (_id: string, _patch: unknown) => ({}) as Skill);
const show = mock((_toast: { variant?: string }) => {});

mock.module('@/lib/organic/skills', () => ({ createBrandSkill, updateBrandSkill }));
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));

const { SkillList } = await import('./SkillList');

const skill = (name: string, surface: Skill['surface'], extra: Partial<Skill> = {}): Skill => ({
  id: name,
  brandId: 'brand-a',
  isTemplate: false,
  name,
  kind: 'creative_direction',
  surface,
  description: `${name} description`,
  directives: `${name} directives`,
  tags: [],
  status: 'active',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...extra,
});

const own = [skill('Launch Voice', 'copy'), skill('Studio Light', 'visual')];
const library = [
  skill('Hook Patterns', 'copy', { isTemplate: true, brandId: null }),
  skill('Carousel Sets', 'visual', { isTemplate: true, brandId: null, tags: ['instagram'] }),
];

const onChanged = mock(() => {});
const onArchive = mock(async (_skill: Skill) => {});

function renderList() {
  return render(
    <SkillList
      brandId="brand-a"
      skills={own}
      templates={library}
      onChangedAction={onChanged}
      onArchiveAction={onArchive}
    />,
  );
}

const search = () => screen.getByRole('searchbox', { name: 'Search skills' });

describe('SkillList', () => {
  beforeEach(() => {
    for (const fn of [createBrandSkill, updateBrandSkill, show, onChanged, onArchive]) {
      fn.mockClear();
    }
  });
  afterEach(cleanup);

  it('starts with the library folded', () => {
    renderList();
    expect(screen.getByText('Launch Voice')).toBeTruthy();
    expect(screen.queryByText('Hook Patterns')).toBeNull();
    expect(screen.getByText('Library (2)')).toBeTruthy();
  });

  it('narrows both lists by search and opens the library when it has hits', () => {
    renderList();
    fireEvent.change(search(), { target: { value: 'instagram' } });

    expect(screen.queryByText('Launch Voice')).toBeNull();
    expect(screen.getByText('Your skills (0/2)')).toBeTruthy();
    expect(screen.getByText('Nothing matches your search.')).toBeTruthy();
    expect(screen.getByText('Carousel Sets')).toBeTruthy();
    expect(screen.queryByText('Hook Patterns')).toBeNull();
  });

  it('clears the search on Escape', () => {
    renderList();
    fireEvent.change(search(), { target: { value: 'launch' } });
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect((search() as HTMLInputElement).value).toBe('');
  });

  it('opens a row in place to show its directives', () => {
    renderList();
    fireEvent.click(screen.getByText('Launch Voice'));
    expect(screen.getByText('Launch Voice directives')).toBeTruthy();
  });

  it('edits a brand skill in place and saves only through the form', async () => {
    renderList();
    fireEvent.click(screen.getByText('Launch Voice'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Skill name'), { target: { value: 'Launch Voice 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(updateBrandSkill).toHaveBeenCalledTimes(1));
    expect(updateBrandSkill.mock.calls[0]?.[0]).toBe('Launch Voice');
    expect(updateBrandSkill.mock.calls[0]?.[1]).toMatchObject({
      name: 'Launch Voice 2',
      surface: 'copy',
      directives: 'Launch Voice directives',
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it('copies a library skill into a new brand skill', async () => {
    renderList();
    fireEvent.change(search(), { target: { value: 'hook' } });
    fireEvent.click(screen.getByText('Hook Patterns'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy to your skills' }));

    expect((screen.getByLabelText('Skill name') as HTMLInputElement).value).toBe('Hook Patterns');
    fireEvent.click(screen.getByRole('button', { name: 'Create skill' }));

    await waitFor(() => expect(createBrandSkill).toHaveBeenCalledTimes(1));
    expect(createBrandSkill.mock.calls[0]?.[0]).toMatchObject({
      brandId: 'brand-a',
      name: 'Hook Patterns',
      surface: 'copy',
      directives: 'Hook Patterns directives',
    });
  });

  it('asks before archiving and archives only on confirm', async () => {
    renderList();
    fireEvent.click(screen.getByText('Studio Light'));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    expect(onArchive).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Archive Studio Light?');
    const confirm = Array.from(dialog.querySelectorAll('button')).find(
      (b) => b.textContent === 'Archive',
    );
    fireEvent.click(confirm as HTMLButtonElement);

    await waitFor(() => expect(onArchive).toHaveBeenCalledTimes(1));
    expect(onArchive.mock.calls[0]?.[0].id).toBe('Studio Light');
  });

  it('says so when an archive fails', async () => {
    onArchive.mockImplementationOnce(async () => {
      throw new Error('nope');
    });
    renderList();
    fireEvent.click(screen.getByText('Studio Light'));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = Array.from(dialog.querySelectorAll('button')).find(
      (b) => b.textContent === 'Archive',
    );
    fireEvent.click(confirm as HTMLButtonElement);

    await waitFor(() => expect(show.mock.calls.at(-1)?.[0].variant).toBe('error'));
  });
});

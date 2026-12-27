import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { Skill } from '@continuum/contracts';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// The skills browser: a list beside a detail pane (below lg, the pane opens under the
// picked row). Search and surface filter, keyboard walking, editing in the pane, copying a
// library skill into a brand skill, and an archive that asks first.

// The pane cross-fades between skills, which outlasts the default second on a busy machine.
configure({ asyncUtilTimeout: 4000 });

const createBrandSkill = mock(async (input: unknown) => ({ ...(input as Skill), id: 'new-1' }));
const updateBrandSkill = mock(async (id: string, patch: unknown) => ({ ...(patch as Skill), id }));
const show = mock((_toast: { variant?: string }) => {});

mock.module('@/lib/organic/skills', () => ({ createBrandSkill, updateBrandSkill }));
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));
// The real renderer is a lazy Streamdown chunk; the text is what these tests read.
mock.module('@/components/ui/SafeMarkdownLazy', () => ({
  SafeMarkdown: ({ content }: { content: string }) => <div>{content}</div>,
}));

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

// The layout follows `(min-width: 1024px)`; each test picks a viewport.
function viewport(wide: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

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
const entry = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
const pane = () => screen.getByRole('article');

async function confirmArchive() {
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('Archive Studio Light?');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));
}

describe('SkillList beside its pane', () => {
  beforeEach(() => {
    viewport(true);
    for (const fn of [createBrandSkill, updateBrandSkill, show, onChanged, onArchive]) {
      fn.mockClear();
    }
  });
  afterEach(cleanup);

  it('shows the first skill in the pane and keeps the library folded', () => {
    renderList();
    expect(pane().textContent).toContain('Launch Voice directives');
    expect(entry('Launch Voice').getAttribute('aria-current')).toBe('true');
    expect(screen.queryByRole('button', { name: /^Hook Patterns/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Library\s*2$/ })).toBeTruthy();
  });

  it('narrows both groups, opens the library on hits and marks the match', async () => {
    renderList();
    fireEvent.change(search(), { target: { value: 'hook' } });

    expect(screen.queryByRole('button', { name: /^Launch Voice/ })).toBeNull();
    expect(screen.getByRole('heading', { name: /^Your skills\s*0\/2/ })).toBeTruthy();
    expect(entry('Hook Patterns').querySelector('mark')?.textContent).toBe('Hook');
    await waitFor(() => expect(pane().textContent).toContain('Hook Patterns directives'));
  });

  it('clears the search on Escape', () => {
    renderList();
    fireEvent.change(search(), { target: { value: 'launch' } });
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect((search() as HTMLInputElement).value).toBe('');
  });

  it('walks the list with the arrow keys', async () => {
    renderList();
    fireEvent.keyDown(entry('Launch Voice'), { key: 'ArrowDown' });
    expect(entry('Studio Light').getAttribute('aria-current')).toBe('true');
    expect(document.activeElement).toBe(entry('Studio Light'));
    await waitFor(() => expect(pane().textContent).toContain('Studio Light directives'));
    fireEvent.keyDown(entry('Studio Light'), { key: 'Home' });
    expect(entry('Launch Voice').getAttribute('aria-current')).toBe('true');
  });

  it('edits a brand skill in the pane and saves only through the form', async () => {
    renderList();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByLabelText('Skill name'), {
      target: { value: 'Launch Voice 2' },
    });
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
    fireEvent.click(await screen.findByRole('button', { name: 'Copy to your skills' }));

    expect(((await screen.findByLabelText('Skill name')) as HTMLInputElement).value).toBe(
      'Hook Patterns',
    );
    expect((screen.getByLabelText('Skill name') as HTMLInputElement).value).toBe('Hook Patterns');
    fireEvent.click(screen.getByRole('button', { name: 'Create skill' }));

    await waitFor(() => expect(createBrandSkill).toHaveBeenCalledTimes(1));
    expect(createBrandSkill.mock.calls[0]?.[0]).toMatchObject({
      brandId: 'brand-a',
      name: 'Hook Patterns',
      surface: 'copy',
      directives: 'Hook Patterns directives',
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it('asks before archiving and archives only on confirm', async () => {
    renderList();
    fireEvent.click(entry('Studio Light'));
    await waitFor(() => expect(pane().textContent).toContain('Studio Light directives'));
    fireEvent.click(screen.getByRole('button', { name: 'Archive Studio Light' }));
    expect(onArchive).not.toHaveBeenCalled();

    await confirmArchive();
    await waitFor(() => expect(onArchive).toHaveBeenCalledTimes(1));
    expect(onArchive.mock.calls[0]?.[0].id).toBe('Studio Light');
  });

  it('says so when an archive fails', async () => {
    onArchive.mockImplementationOnce(async () => {
      throw new Error('nope');
    });
    renderList();
    fireEvent.click(entry('Studio Light'));
    await waitFor(() => expect(pane().textContent).toContain('Studio Light directives'));
    fireEvent.click(screen.getByRole('button', { name: 'Archive Studio Light' }));
    await confirmArchive();

    await waitFor(() => expect(show.mock.calls.at(-1)?.[0].variant).toBe('error'));
  });
});

describe('SkillList below lg', () => {
  beforeEach(() => viewport(false));
  afterEach(cleanup);

  it('waits for a pick, then opens the detail under that row', async () => {
    renderList();
    expect(screen.queryByRole('article')).toBeNull();
    fireEvent.click(entry('Studio Light'));

    await waitFor(() => expect(pane().textContent).toContain('Studio Light directives'));
    expect(entry('Studio Light').closest('li')?.contains(pane())).toBe(true);
  });
});

describe('SkillList for a viewer', () => {
  beforeEach(() => viewport(true));
  afterEach(cleanup);

  it('reads skills but offers no edit, archive, copy or new skill', () => {
    render(
      <SkillList
        brandId="brand-a"
        skills={own}
        templates={library}
        canEdit={false}
        onChangedAction={onChanged}
        onArchiveAction={onArchive}
      />,
    );
    expect(pane().textContent).toContain('Launch Voice directives');
    expect(pane().textContent).toContain('Viewers can read skills.');
    for (const name of ['Edit', 'Archive', 'Copy to your skills', 'New skill']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });
});

describe('SkillList with nothing to list', () => {
  beforeEach(() => viewport(true));
  afterEach(cleanup);

  it('says it is empty once, without an empty pane beside it', () => {
    render(
      <SkillList
        brandId="brand-a"
        skills={[]}
        templates={[]}
        onChangedAction={onChanged}
        onArchiveAction={onArchive}
      />,
    );
    expect(screen.getAllByText(/^No skills yet/)).toHaveLength(1);
    expect(screen.queryByText('Pick a skill to read its directives.')).toBeNull();
    expect(screen.queryByText('Nothing matches your search.')).toBeNull();
  });
});
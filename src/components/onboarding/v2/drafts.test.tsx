import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import en from '../../../../messages/onboarding/en.json';
import es from '../../../../messages/onboarding/es.json';
import pt from '../../../../messages/onboarding/pt-BR.json';
import { isPlaceholderBrandName } from './brandName';
import { BrandField } from './dna/BrandFields';
import { clearDrafts, DraftProvider, draftScope } from './drafts';

beforeEach(() => window.sessionStorage.clear());
afterEach(cleanup);

const save = () => mock<(next: string) => Promise<void>>(async () => {});
function show(scope: string, onCommit = save()) {
  const onUnsaved = mock((_box: string, _unsaved: boolean) => undefined);
  render(
    <DraftProvider scope={scope} onUnsaved={onUnsaved}>
      <BrandField field="overview" label="What you do" value="Roasts coffee." onCommit={onCommit} />
    </DraftProvider>,
  );
  return { onCommit, onUnsaved };
}
const field = () => screen.getByLabelText('What you do') as HTMLInputElement;
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const MINE = draftScope('user-1', 'brand-1');

test('an edit a refresh cut off comes back and is saved', async () => {
  const { onUnsaved } = show(MINE);
  type('We import coffee.');
  expect(onUnsaved).toHaveBeenLastCalledWith('overview', true);
  cleanup();
  const { onCommit } = show(MINE);
  await waitFor(() => expect(onCommit).toHaveBeenCalledWith('We import coffee.'));
  await waitFor(() => expect(window.sessionStorage.length).toBe(0));
});

test('another account, and another brand, never see it', () => {
  show(MINE);
  type('We import coffee.');
  for (const other of [draftScope('user-2', 'brand-1'), draftScope('user-1', 'brand-2')]) {
    cleanup();
    const { onCommit } = show(other);
    expect(field().value).toBe('Roasts coffee.');
    expect(onCommit).not.toHaveBeenCalled();
  }
});

test('a save that fails keeps the text, and it stays unsaved', async () => {
  const { onUnsaved } = show(
    MINE,
    mock(async () => {
      throw new Error('offline');
    }),
  );
  type('We import coffee.');
  await act(async () => fireEvent.blur(field()));
  expect(field().value).toBe('We import coffee.');
  expect(onUnsaved).toHaveBeenLastCalledWith('overview', true);
});

test('clearing drops this brand’s drafts and nothing else', () => {
  window.sessionStorage.setItem(`${MINE}intake`, 'a');
  window.sessionStorage.setItem(`${draftScope('user-1', 'brand-2')}intake`, 'b');
  clearDrafts(MINE);
  expect(Object.keys(window.sessionStorage)).toEqual([`${draftScope('user-1', 'brand-2')}intake`]);
});

test('a name we made up is told apart from one somebody chose', () => {
  const emails = ['duane@acme.test'];
  for (const messages of [en, es, pt])
    expect(isPlaceholderBrandName(messages.m_992d3dcc44, emails)).toBe(true);
  expect(isPlaceholderBrandName("duane's Brand", emails)).toBe(true);
  expect(isPlaceholderBrandName("Levi's Brand", emails)).toBe(false);
});

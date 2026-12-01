import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// Settings → Skills: the Prompt library steps aside while its Backend route is missing (404),
// says so when a load fails for any other reason, and lists prompts once they load.

const refresh = mock(async () => {});
let state = { prompts: [] as unknown[], isLoading: false, isError: false, isUnavailable: false };

mock.module('@/lib/organic/prompts-api', () => ({
  useBrandPrompts: () => ({ ...state, refresh }),
  archiveBrandPrompt: async () => {},
}));
mock.module('@/components/prompts/PromptList', () => ({
  PromptList: () => <p>prompt list</p>,
}));

const { PromptsSettingsSection } = await import('./PromptsSettingsSection');

afterEach(cleanup);

describe('PromptsSettingsSection', () => {
  it('renders nothing at all when the Backend has no prompt library', () => {
    state = { prompts: [], isLoading: false, isError: true, isUnavailable: true };
    const { container } = render(<PromptsSettingsSection brandId="brand-a" canEdit />);
    expect(container.textContent).toBe('');
  });

  it('says a failed load failed and offers a retry', () => {
    state = { prompts: [], isLoading: false, isError: true, isUnavailable: false };
    render(<PromptsSettingsSection brandId="brand-a" canEdit />);
    fireEvent.click(screen.getByRole('button', { name: 'Prompt library' }));
    expect(screen.getByText("Prompts didn't load.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('folds the library under its own heading once prompts load', () => {
    state = { prompts: [], isLoading: false, isError: false, isUnavailable: false };
    render(<PromptsSettingsSection brandId="brand-a" canEdit />);
    expect(screen.getByRole('heading', { name: 'Prompt library' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Prompt library' }));
    expect(screen.getByText('prompt list')).toBeTruthy();
  });
});

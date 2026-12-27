import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// Settings → Skills: the prompt library says so when it did not load, and lists prompts once it has.

const refresh = mock(async () => {});
let state = { prompts: [] as unknown[], isLoading: false, isError: false };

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
  it('says a failed load failed and offers a retry', () => {
    state = { prompts: [], isLoading: false, isError: true };
    render(<PromptsSettingsSection brandId="brand-a" canEdit />);
    expect(screen.getByText("Prompts didn't load.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('lists prompts once they load', () => {
    state = { prompts: [], isLoading: false, isError: false };
    render(<PromptsSettingsSection brandId="brand-a" canEdit />);
    expect(screen.getByText('prompt list')).toBeTruthy();
  });
});

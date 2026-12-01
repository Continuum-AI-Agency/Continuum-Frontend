import { afterEach, describe, expect, it, mock } from 'bun:test';
import { Tabs } from '@base-ui/react/tabs';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { SettingsNav, SettingsNavStrip } from './SettingsNav';
import { SettingsSection } from './SettingsSection';

// The Settings nav lists sections in change-volume order under a labelled search, and a folded
// card is a heading whose button opens it. Arrow-key walking runs in a real browser in
// settings:design:bench: under happy-dom one ArrowDown through Base UI's tab list takes ~75 s.
afterEach(cleanup);

function renderNav() {
  return render(
    <Tabs.Root orientation="vertical" value="general">
      <SettingsNav brandPill={null} accountPill={null} onSearchPick={mock(() => {})} />
    </Tabs.Root>,
  );
}

describe('SettingsNav', () => {
  it('lists the sections in nav order', () => {
    const { container } = renderNav();
    // A plain role selector: getAllByRole computes every accessible name and crawls here.
    const tabs = [...container.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'General',
      'Documents & Brand Kit',
      'Integrations',
      'Members',
      'Billing',
      'Skills',
      'Projects',
      'Profile',
      'Connections',
      'Brands',
      'Drive',
    ]);
  });

  it('labels the search box', () => {
    renderNav();
    expect(screen.getByLabelText('Search settings').tagName).toBe('INPUT');
  });
});

describe('SettingsNavStrip', () => {
  it('puts every section one tap away on phone', () => {
    const { container } = render(
      <Tabs.Root orientation="vertical" value="members">
        <SettingsNavStrip section="members" />
      </Tabs.Root>,
    );
    const tabs = [...container.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs).toHaveLength(11);
    expect(tabs.find((tab) => tab.getAttribute('aria-selected') === 'true')?.textContent).toBe(
      'Members',
    );
  });
});

describe('SettingsSection folded', () => {
  it('is a heading whose button names the card and opens it', () => {
    render(
      <SettingsSection collapsible title="Notifications">
        <p>Matrix</p>
      </SettingsSection>,
    );
    const heading = screen.getByRole('heading', { level: 2, name: 'Notifications' });
    const button = screen.getByRole('button', { name: 'Notifications' });
    expect(heading.contains(button)).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Matrix')).toBeNull();

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Matrix')).toBeTruthy();
  });
});

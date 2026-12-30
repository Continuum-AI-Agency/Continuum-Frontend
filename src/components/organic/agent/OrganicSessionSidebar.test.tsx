import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { OrganicSession } from '@/lib/organic/agent-sessions';
import { OrganicSessionSidebar } from './OrganicSessionSidebar';

afterEach(cleanup);

function renderSidebar(overrides: Partial<Parameters<typeof OrganicSessionSidebar>[0]> = {}) {
  const sessions: OrganicSession[] = [];
  return render(
    <OrganicSessionSidebar
      sessions={sessions}
      activeSessionId={null}
      isLoading={false}
      isInteractionDisabled={false}
      onNewSession={() => {}}
      onSelectSession={() => {}}
      archived={{ sessions: [], status: 'idle' }}
      onLoadArchived={() => {}}
      onArchiveSession={() => {}}
      onRestoreSession={() => {}}
      onDeleteSession={() => {}}
      {...overrides}
    />,
  );
}

describe('OrganicSessionSidebar collapse', () => {
  it('shows the full list with a hide control when expanded', () => {
    const { getByText, getByLabelText, queryByText } = renderSidebar({
      onToggleCollapsed: () => {},
    });
    expect(getByText('Chats')).toBeTruthy();
    expect(getByLabelText('Hide conversations')).toBeTruthy();
    expect(queryByText('Automations')).toBeNull();
  });

  it('collapses to a rail (expand affordance only, no chats list) when collapsed', () => {
    const { queryByText, getByLabelText } = renderSidebar({
      isCollapsed: true,
      onToggleCollapsed: () => {},
    });
    expect(getByLabelText('Show conversations')).toBeTruthy();
    expect(queryByText('Chats')).toBeNull();
  });

  it('fires the toggle when the hide control is clicked', () => {
    const onToggleCollapsed = mock(() => {});
    const { getByLabelText } = renderSidebar({ onToggleCollapsed });
    fireEvent.click(getByLabelText('Hide conversations'));
    expect(onToggleCollapsed).toHaveBeenCalledTimes(1);
  });
});

describe('OrganicSessionSidebar working marker', () => {
  const sessions: OrganicSession[] = [
    {
      sessionId: 'session-running',
      lastMessageRole: 'assistant',
      lastMessageAt: '2026-07-22T10:00:00.000Z',
      createdAt: '2026-07-22T09:00:00.000Z',
    } as OrganicSession,
    {
      sessionId: 'session-idle',
      lastMessageRole: 'user',
      lastMessageAt: '2026-07-22T08:00:00.000Z',
      createdAt: '2026-07-22T07:00:00.000Z',
    } as OrganicSession,
  ];

  it('marks a session as Working when it is in streamingSessionIds', () => {
    const { getByText } = renderSidebar({
      sessions,
      streamingSessionIds: new Set(['session-running']),
    });
    expect(getByText('Working')).toBeTruthy();
  });

  it('shows no Working marker when no session is streaming', () => {
    const { queryByText } = renderSidebar({ sessions, streamingSessionIds: new Set() });
    expect(queryByText('Working')).toBeNull();
  });

  it('keeps session rows interactive while another session is streaming', () => {
    // isInteractionDisabled is false now that runs are detached; a live run elsewhere must not
    // freeze the sidebar.
    const { getAllByLabelText } = renderSidebar({
      sessions,
      streamingSessionIds: new Set(['session-running']),
    });
    const archiveButtons = getAllByLabelText('Archive conversation') as HTMLButtonElement[];
    expect(archiveButtons.length).toBe(2);
    expect(archiveButtons.every((button) => !button.disabled)).toBe(true);
  });

  it('archives from the list and offers no way to erase from there', () => {
    const onArchiveSession = mock((_session: OrganicSession) => {});
    const { getAllByLabelText, queryByLabelText } = renderSidebar({ sessions, onArchiveSession });
    fireEvent.click(getAllByLabelText('Archive conversation')[0]!);
    expect(onArchiveSession.mock.calls).toEqual([[sessions[0]!]]);
    expect(queryByLabelText(/permanently/i)).toBeNull();
  });
});

describe('OrganicSessionSidebar archived section', () => {
  const away = {
    sessionId: 'session-away',
    title: 'Spring plan',
    lastMessageRole: 'assistant',
    lastMessageAt: '2026-07-20T10:00:00.000Z',
    createdAt: '2026-07-20T09:00:00.000Z',
  } as OrganicSession;
  const archived = { sessions: [away], status: 'ready' as const };

  it('loads the archived conversations only when the section is opened', () => {
    const onLoadArchived = mock(() => {});
    const { getByRole, queryByText } = renderSidebar({ archived, onLoadArchived });
    expect(queryByText('Spring plan')).toBeNull();
    expect(onLoadArchived).not.toHaveBeenCalled();
    fireEvent.click(getByRole('button', { name: 'Archived' }));
    expect(onLoadArchived).toHaveBeenCalledTimes(1);
    expect(queryByText('Spring plan')).toBeTruthy();
  });

  it('opens, restores and erases one', () => {
    const onSelectSession = mock((_id: string) => {});
    const onRestoreSession = mock((_session: OrganicSession) => {});
    const onDeleteSession = mock((_id: string) => {});
    const { getByRole, getByText, getByLabelText } = renderSidebar({
      archived,
      onSelectSession,
      onRestoreSession,
      onDeleteSession,
    });
    fireEvent.click(getByRole('button', { name: 'Archived' }));
    fireEvent.click(getByText('Spring plan'));
    expect(onSelectSession.mock.calls).toEqual([['session-away']]);
    fireEvent.click(getByLabelText(/^Restore/));
    expect(onRestoreSession.mock.calls).toEqual([[away]]);
    fireEvent.click(getByLabelText(/^Delete/));
    expect(onDeleteSession.mock.calls).toEqual([['session-away']]);
  });

  it('does not erase a conversation whose run is still writing', () => {
    const { getByRole, getByLabelText } = renderSidebar({
      archived,
      streamingSessionIds: new Set(['session-away']),
    });
    fireEvent.click(getByRole('button', { name: 'Archived' }));
    expect((getByLabelText(/^Delete/) as HTMLButtonElement).disabled).toBe(true);
  });

  it('says when they could not be loaded and tries again', () => {
    const onLoadArchived = mock(() => {});
    const { getByRole } = renderSidebar({
      archived: { sessions: [], status: 'failed' },
      onLoadArchived,
    });
    fireEvent.click(getByRole('button', { name: 'Archived' }));
    fireEvent.click(getByRole('button', { name: 'Retry' }));
    expect(onLoadArchived).toHaveBeenCalledTimes(2);
  });
});

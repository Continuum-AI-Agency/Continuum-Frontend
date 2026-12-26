import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createContext, type ReactElement, type ReactNode, useContext, useState } from 'react';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { englishMessages } from '@/i18n/__tests__/render';
import { studioShellMessages } from './workspace/studioShellMessages';

let searchParamState = 'tab=metrics';
const realReplaceState = window.history.replaceState.bind(window.history);
// Spies on the real writer so window.location follows, as it does in a browser.
const replaceStateMock = mock((state: unknown, unused: string, url: string) => {
  realReplaceState(state, unused, url);
  searchParamState = window.location.search.slice(1);
});

mock.module('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(searchParamState),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => '/organic',
}));

// The creative workspace context belongs to the canvas/agent side; the tabs only consume
// it. A small stand-in with the declared contract lets a test raise a focus request.
type Surface = 'canvas' | 'planner' | 'chat';
type WorkspaceValue = {
  sessionId?: string;
  roomId?: string;
  surface: Surface;
  bindSession: (sessionId: string) => void;
  bindRoom: (roomId: string) => void;
  flush: () => Promise<boolean>;
  focus: (surface: Surface) => void;
};
const WorkspaceContext = createContext<WorkspaceValue | null>(null);
let requestFocus: (surface: Surface) => void = () => {};
mock.module('@/components/organic/CreativeWorkspaceContext', () => ({
  CreativeWorkspaceProvider({ children }: { brandId: string; children: ReactNode }) {
    const [surface, setSurface] = useState<Surface>('planner');
    requestFocus = setSurface;
    return (
      <WorkspaceContext.Provider
        value={{
          surface,
          bindSession: () => {},
          bindRoom: () => {},
          flush: async () => true,
          focus: setSurface,
        }}
      >
        {children}
      </WorkspaceContext.Provider>
    );
  },
  useCreativeWorkspace: () => useContext(WorkspaceContext),
}));

// Realtime needs a Supabase client; generation-job freshness is not under test here.
mock.module('@/components/organic/hooks/useGenerationJobsRealtime', () => ({
  useGenerationJobsRealtime: () => undefined,
}));

// The canvas surface carries its own suite; here it is only a mounted marker.
mock.module('@/components/organic/workspace/OrganicCanvasSurface', () => ({
  OrganicCanvasSurface: ({ toolbarStart }: { toolbarStart?: ReactNode }) => (
    <div>
      {toolbarStart}
      Canvas Surface
    </div>
  ),
  preloadStudioCanvas: async () => undefined,
}));

import { OrganicWorkspaceTabs } from './OrganicWorkspaceTabs';

const messages = {
  ...englishMessages,
  organic: { ...englishMessages.organic, studioShell: studioShellMessages.en },
};

function renderWorkspaceTabs(node: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={messages}
      onError={(error) => {
        throw error;
      }}
    >
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{node}</ToastProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const isShown = (text: string) => {
  const element = screen.queryByText(text);
  return element !== null && element.closest('[hidden]') === null;
};

describe('OrganicWorkspaceTabs', () => {
  const originalReplaceState = window.history.replaceState;

  beforeEach(() => {
    realReplaceState(null, '', '/organic');
    replaceStateMock.mockClear();
    window.history.replaceState = replaceStateMock as unknown as typeof window.history.replaceState;
    searchParamState = 'tab=metrics';
  });

  afterEach(() => {
    window.history.replaceState = originalReplaceState;
    cleanup();
  });

  it('opens the studio with the planner for the old planner tab link', () => {
    searchParamState = 'tab=planner';
    renderWorkspaceTabs(
      <OrganicWorkspaceTabs
        plannerSlot={<div>Planner Slot</div>}
        metricsSlot={<div>Metrics Slot</div>}
      />,
    );
    expect(isShown('Planner Slot')).toBe(true);
    expect(screen.queryByText('Metrics Slot')).toBeNull();
  });

  it('records a secondary tab in the URL and drops it again for the studio', () => {
    searchParamState = '';
    renderWorkspaceTabs(
      <OrganicWorkspaceTabs
        plannerSlot={<div>Planner Slot</div>}
        metricsSlot={<div>Metrics Slot</div>}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Metrics' }));
    expect(replaceStateMock.mock.calls.at(-1)?.[2]).toBe('/organic?tab=metrics');

    fireEvent.click(screen.getByRole('button', { name: 'Studio' }));
    expect(replaceStateMock.mock.calls.at(-1)?.[2]).toBe('/organic');
  });

  it('shows the Explore tab only when an explore slot is provided', () => {
    searchParamState = 'tab=explore';
    renderWorkspaceTabs(
      <OrganicWorkspaceTabs
        plannerSlot={<div>Planner Slot</div>}
        metricsSlot={<div>Metrics Slot</div>}
        exploreSlot={<div>Explore Slot</div>}
      />,
    );
    expect(screen.getByRole('button', { name: 'Explore' })).toBeTruthy();
    expect(isShown('Explore Slot')).toBe(true);
  });

  it('omits the Explore tab without an explore slot', () => {
    const { container } = renderWorkspaceTabs(
      <OrganicWorkspaceTabs
        plannerSlot={<div>Planner Slot</div>}
        metricsSlot={<div>Metrics Slot</div>}
      />,
    );
    expect(container.textContent?.includes('Explore')).toBe(false);
  });

  describe('studio panes', () => {
    const renderStudio = (props: Partial<Parameters<typeof OrganicWorkspaceTabs>[0]> = {}) =>
      renderWorkspaceTabs(
        <OrganicWorkspaceTabs
          brandId="brand-1"
          plannerSlot={<div>Planner Slot</div>}
          metricsSlot={<div>Metrics Slot</div>}
          agentSlot={<div>Chat Slot</div>}
          initialStudioLayout={{ panes: ['chat', 'canvas', 'planner'], expanded: null }}
          {...props}
        />,
      );

    beforeEach(() => {
      searchParamState = '';
    });

    it('keeps chat, canvas and planner side by side', () => {
      renderStudio();
      expect(isShown('Chat Slot')).toBe(true);
      expect(isShown('Canvas Surface')).toBe(true);
      expect(isShown('Planner Slot')).toBe(true);
      for (const name of ['Chat', 'Canvas', 'Planner']) {
        expect(screen.getByTitle(`Hide ${name}`).getAttribute('aria-pressed')).toBe('true');
      }
    });

    it('closes a pane from its toggle and records the panes left open', async () => {
      renderStudio();
      await act(async () => {
        fireEvent.click(screen.getByTitle('Hide Chat'));
      });
      expect(screen.queryByText('Chat Slot')).toBeNull();
      expect(screen.getByTitle('Show Chat').getAttribute('aria-pressed')).toBe('false');
      expect(replaceStateMock.mock.calls.at(-1)?.[2]).toContain('panes=canvas%2Cplanner');
    });

    it('switches the work area without closing either pane, with a way back to the split', () => {
      renderStudio({ initialStudioLayout: { panes: ['chat', 'canvas'], expanded: null } });
      const canvas = screen.getByText('Canvas Surface');
      fireEvent.click(screen.getByTitle('Show Planner'));
      expect(screen.getByTitle('Show Canvas').getAttribute('aria-pressed')).toBe('false');
      expect(screen.getByText('Chat Slot')).toBeTruthy();
      expect(screen.getByText('Canvas Surface')).toBe(canvas);
      const planner = screen.getByText('Planner Slot');
      fireEvent.click(screen.getByTitle('Show Canvas'));
      expect(screen.getByText('Planner Slot')).toBe(planner);
      fireEvent.click(screen.getByTitle('Show all panes'));
      expect(screen.getByTitle('Hide Canvas')).toBeTruthy();
      expect(screen.getByTitle('Hide Planner')).toBeTruthy();
    });

    it('offers no canvas without AI Studio access', () => {
      renderStudio({
        canvasAvailable: false,
        initialStudioLayout: { panes: ['chat', 'planner'], expanded: null },
      });
      expect(screen.queryByTitle('Show Canvas')).toBeNull();
      expect(screen.queryByText('Canvas Surface')).toBeNull();
    });

    it('opens the pane a focus request names', async () => {
      renderStudio({ initialStudioLayout: { panes: ['planner'], expanded: null } });
      expect(screen.queryByText('Canvas Surface')).toBeNull();
      await act(async () => requestFocus('canvas'));
      expect(isShown('Canvas Surface')).toBe(true);
    });

    it('returns to the studio from a secondary tab with its panes intact', () => {
      searchParamState = 'tab=metrics';
      renderStudio({ initialStudioLayout: { panes: ['chat'], expanded: null } });
      expect(isShown('Metrics Slot')).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Studio' }));
      expect(isShown('Chat Slot')).toBe(true);
    });
  });
});

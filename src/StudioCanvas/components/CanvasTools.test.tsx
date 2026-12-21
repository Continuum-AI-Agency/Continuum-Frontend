import { afterEach, expect, it, mock } from 'bun:test';
import { ReactFlowProvider } from '@xyflow/react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { useStudioStore } from '../stores/useStudioStore';
import { CanvasTools } from './CanvasTools';

afterEach(cleanup);

it('keeps one pointer mode active and offers connection only with a single usable output', () => {
  const onReview = mock(() => {});
  const onCreateAction = mock(() => {});
  const onAdd = mock(() => {});
  const onConnect = mock(() => {});
  const onStyles = mock(() => {});
  const before = useStudioStore.getState().interactionMode;
  const tools = (connect?: () => void) => (
    <ReactFlowProvider>
      <CanvasTools
        onReview={onReview}
        onCreateAction={onCreateAction}
        onAdd={onAdd}
        onConnect={connect}
        onStyles={onStyles}
        stylesOpen={false}
      />
    </ReactFlowProvider>
  );
  const view = render(tools());
  const select = screen.getByLabelText('Selection Mode (V)');
  const pan = screen.getByLabelText('Pan Mode (H)');
  try {
    fireEvent.click(select);
    fireEvent.click(select);
    expect(useStudioStore.getState().interactionMode).toBe('select');
    expect(select.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(pan);
    expect(useStudioStore.getState().interactionMode).toBe('pan');
    expect(select.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText('Connect next step')).toBeNull();
    fireEvent.click(screen.getByText('Review'));
    fireEvent.click(screen.getByLabelText('Create action'));
    expect(onReview).toHaveBeenCalledTimes(1);
    expect(onCreateAction).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Add'));
    expect(onAdd).toHaveBeenCalledTimes(1);
    view.rerender(tools(onConnect));
    fireEvent.click(screen.getByText('Connect next step'));
    expect(onConnect).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Styles'));
    expect(onStyles).toHaveBeenCalledTimes(1);
  } finally {
    view.unmount();
    useStudioStore.setState({ interactionMode: before });
  }
});

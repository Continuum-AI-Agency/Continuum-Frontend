import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { QueuedMessages } from './QueuedMessages';

const message = (held?: boolean) => ({
  id: 'm1',
  text: 'Use this photo',
  attachments: [],
  references: [],
  held,
});

describe('QueuedMessages', () => {
  it('offers to send again only a message that could not be sent', () => {
    const onRetry = mock();
    const view = render(
      <QueuedMessages messages={[message()]} onRemove={() => {}} onRetry={onRetry} />,
    );
    expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull();
    view.rerender(
      <QueuedMessages messages={[message(true)]} onRemove={() => {}} onRetry={onRetry} />,
    );
    expect(screen.getByText('Not sent: Use this photo')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }));
    expect(onRetry).toHaveBeenCalledWith('m1');
  });
});

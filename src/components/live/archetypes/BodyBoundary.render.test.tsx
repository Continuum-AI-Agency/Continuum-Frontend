// A body that throws costs its own card, and the next read gets another chance.

import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { BodyBoundary } from './BodyBoundary';

function Body({ broken }: { broken: boolean }) {
  if (broken) throw new Error('boom');
  return <p>drawn</p>;
}

const card = (broken: boolean, read: object) => (
  <>
    <BodyBoundary fallback={<p>could not be drawn</p>} moduleType="paid-x" resetKey={read}>
      <Body broken={broken} />
    </BodyBoundary>
    <p>neighbour</p>
  </>
);

afterEach(cleanup);

describe('BodyBoundary', () => {
  it('keeps the rest of the canvas and draws again on the next read', () => {
    const logged = spyOn(console, 'error').mockImplementation(() => undefined);
    const first = {};
    const view = render(card(true, first));
    expect(view.queryByText('could not be drawn')).not.toBeNull();
    expect(view.queryByText('neighbour')).not.toBeNull();

    view.rerender(card(false, first));
    expect(view.queryByText('drawn')).toBeNull();

    view.rerender(card(false, {}));
    expect(view.queryByText('drawn')).not.toBeNull();
    logged.mockRestore();
  });
});

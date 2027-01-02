import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { HiddenPostsNotice } from './HiddenPostsNotice';

afterEach(cleanup);

describe('HiddenPostsNotice', () => {
  it('says how many posts are hidden and brings them back', () => {
    const onShowAll = mock();
    const { getByRole } = render(<HiddenPostsNotice count={3} onShowAll={onShowAll} />);
    expect(getByRole('status').textContent).toContain('3 posts are hidden');
    fireEvent.click(getByRole('button'));
    expect(onShowAll).toHaveBeenCalledTimes(1);
  });

  it('shows nothing when no post is hidden', () => {
    const { queryByRole } = render(<HiddenPostsNotice count={0} onShowAll={() => {}} />);
    expect(queryByRole('status')).toBeNull();
  });
});

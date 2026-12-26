import { afterEach, expect, it, mock } from 'bun:test';
import type { AssignmentCommand } from '@continuum/contracts';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import organic from '../../../../messages/organic/en.json';
import { BackgroundWork } from './BackgroundWork';

const calls: AssignmentCommand[] = [];
let lose = false;
let proposalReady = false;
const weekly = 'Fill next week. $15 budget.';
mock.module('@/lib/api/http', () => ({
  request: async ({ body }: { body: AssignmentCommand }) => {
    calls.push(body);
    if (lose && body.action === 'start') {
      lose = false;
      throw new Error('lost reply');
    }
    if (proposalReady && body.action === 'list')
      return {
        assignments: [
          {
            id: '69635ac4-e359-40b7-b11f-84a54478ea27',
            objective: weekly,
            phase: 'waiting',
            revision: 2,
            pending: [],
            reports: [],
            activity: [],
            budgetMinor: 0,
            reservedMinor: 0,
            proposal: { maximumMinor: 1000 },
          },
        ],
      };
    return { assignments: [] };
  },
}));
afterEach(() => {
  cleanup();
  calls.length = 0;
  proposalReady = false;
});
it('sends one explicit ceiling with the same id after a lost response, retaining the composer until acknowledgement', async () => {
  const clear = mock(() => {});
  const prepareTurn = mock(async () => true);
  const ui = render(
    <NextIntlClientProvider locale="en" messages={{ organic }} timeZone="UTC">
      <BackgroundWork
        onStarted={() => {}}
        preferences=""
        brandId={crypto.randomUUID()}
        sessionId="s"
        accounts={{ instagram: 'read' }}
        posting={{ instagram: 'post' }}
        references={[]}
        text="Review the $500 campaign"
        hasAttachments={false}
        clear={clear}
        onPrepare={() => {}}
        disabled={false}
        prepareTurn={prepareTurn}
      />
    </NextIntlClientProvider>,
  );
  fireEvent.click(ui.getByText('Background work'));
  fireEvent.click(ui.getByLabelText('Creative direction'));
  expect((ui.getByLabelText('Independent review') as HTMLInputElement).checked).toBe(true);
  expect(calls.every((c) => c.action === 'list')).toBe(true);
  const input = ui.getByPlaceholderText('0.00');
  fireEvent.change(input, { target: { value: '1.455' } });
  expect((ui.getByText('Start in background') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(input, { target: { value: '1.45' } });
  const start = ui.getByText(/Authorize up to \$1.45/);
  lose = true;
  await act(async () => {
    fireEvent.click(start);
  });
  expect(ui.container.querySelector('[role=alert]')).toBeTruthy();
  expect(clear).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(ui.getByText('Refresh tasks'));
  });
  expect(ui.container.querySelector('[role=alert]')).toBeNull();
  await act(async () => {
    fireEvent.click(start);
  });
  expect(clear).toHaveBeenCalledTimes(1);
  const starts = calls.filter((c) => c.action === 'start');
  expect(starts).toHaveLength(2);
  expect(starts[0]).toEqual(starts[1]);
  expect(starts[0]).toMatchObject({
    budgetMinor: 145,
    roles: ['creative'],
    postingAccountIds: { instagram: 'post' },
    accounts: { instagram: 'read' },
  });
});
it('requires a click to grant the matching weekly budget and binds it to the priced revision', async () => {
  proposalReady = true;
  const ui = render(
    <NextIntlClientProvider locale="en" messages={{ organic }} timeZone="UTC">
      <BackgroundWork
        lastUserText={weekly}
        brandId={crypto.randomUUID()}
        sessionId="s"
        accounts={{}}
        text=""
        references={[]}
        clear={() => {}}
        disabled={false}
        hasAttachments={false}
        onPrepare={() => {}}
        onStarted={() => {}}
        preferences=""
      />
    </NextIntlClientProvider>,
  );
  fireEvent.click(ui.getByText('Background work'));
  const button = await ui.findByText('Authorize up to $15.00');
  expect(calls.map((c) => c.action)).toEqual(['list']);
  await act(async () => {
    fireEvent.click(button);
  });
  expect(calls[1]).toMatchObject({ action: 'budget', budgetMinor: 1500, revision: 2 });
});

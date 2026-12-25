import { afterEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import {
  answersByQuestion,
  type Clarification,
  ClarificationChoices,
  clarificationQuestion,
  priorAnswer,
} from './ClarificationChoices';

afterEach(cleanup);

const ask = (content: string): Clarification => {
  const clarification = clarificationQuestion(content);
  if (!clarification) throw new Error(`Expected a clarification in: ${content}`);
  return clarification;
};

/** Presses a control whose handler awaits the send, and lets that send settle. */
const settle = (press: () => void) =>
  act(async () => {
    press();
  });

const checked = (element: HTMLElement) => element.getAttribute('aria-checked') === 'true';

it('restores the latest correction and its note without answering another pending question', () => {
  const content = 'What tone fits?\n[option: Warm]\n[option: Bold]';
  const format = 'Change my earlier answer to “{question}”: {reply} Keep my other answers.';
  const changed = 'Tone: Bold — less Warm than before.';
  const answers = answersByQuestion(
    [
      { role: 'assistant', id: 'tone', content },
      { role: 'user', id: 'first', content: 'Tone: Warm.' },
      { role: 'assistant', id: 'next', content: 'Which platforms?' },
      {
        role: 'user',
        id: 'second',
        content: format.replace('{question}', 'What tone fits?').replace('{reply}', changed),
      },
    ],
    format,
  );
  expect(answers.get('tone')).toBe(changed);
  expect(answers.has('next')).toBe(false);
  expect(priorAnswer(ask(content), changed, 'Tone: {answer}.')).toEqual({
    selected: ['Bold'],
    note: 'less Warm than before',
  });
});

it('keeps custom answers editable without duplicating the prompt or selecting negated options', () => {
  const platforms = ask('Where should we post?\n[option: Instagram]\n[option: YouTube]');
  const format = 'Plan for {answer}.';
  for (const answer of ['skip Instagram', 'Plan for skip Instagram.']) {
    expect(priorAnswer(platforms, answer, format)).toEqual({
      selected: [],
      note: 'skip Instagram',
    });
  }
});

describe('clarificationQuestion', () => {
  it('reads the five producer topics from option lines', () => {
    const platforms = ask('Where should we post?\n[option: YouTube]\n[option: Instagram]');
    expect(platforms).toMatchObject({
      body: 'Where should we post?',
      question: 'Where should we post?',
      topic: 'platforms',
      multiple: true,
    });
    expect(platforms.options.map((option) => option.platform)).toEqual(['instagram', 'youtube']);
    expect(ask('Which ones?\n[option: Reel]\n[option: Carrusel]').topic).toBe('formats');
    expect(ask('What tone fits?\n[option: Warm]\n[option: Bold]').topic).toBe('tone');
    expect(ask('¿Cuál es el público?\n[option: Padres]\n[option: Estudiantes]').topic).toBe(
      'audience',
    );
    const frequency = ask('Com que frequência?\n[option: 2 por semana]\n[option: Diário]');
    expect(frequency).toMatchObject({ topic: 'frequency', multiple: false });
    expect(ask('Which formats?\n[option: Static image]\n[option: Reel]').topic).toBe('formats');
  });

  it('leaves statements, analytics options and other questions alone', () => {
    for (const text of [
      'Post to Instagram.',
      'Here are the formats:\n[option: Reel]\n[option: Story]',
      'Which period?\n[option: June]\n[option: July]',
      'Do you like this caption?',
    ]) {
      expect(clarificationQuestion(text)).toBeNull();
    }
  });
});

describe('ClarificationChoices', () => {
  it('sends several choices and a typed note only when Send is pressed', async () => {
    const send = mock(async (_text: string) => {});
    const view = render(
      <ClarificationChoices
        clarification={ask('Where should we post?\n[option: YouTube]\n[option: Instagram]')}
        disabled={false}
        onSend={send}
      />,
    );
    const button = view.getByRole('button', { name: 'Send message' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    for (const name of ['YouTube', 'Instagram', 'YouTube', 'YouTube']) {
      fireEvent.click(view.getByText(name));
    }
    fireEvent.change(view.getByRole('textbox', { name: 'Or type your own answer' }), {
      target: { value: 'skip Stories.' },
    });
    expect(send).not.toHaveBeenCalled();
    await settle(() => fireEvent.click(button));
    expect(send.mock.calls).toEqual([['Plan for Instagram, YouTube — skip Stories.']]);
  });

  it('accepts a typed answer alone, sent with Enter', async () => {
    const send = mock(async (_text: string) => {});
    const view = render(
      <ClarificationChoices
        clarification={ask('What tone fits?\n[option: Warm]\n[option: Bold]')}
        disabled={false}
        onSend={send}
      />,
    );
    const input = view.getByRole('textbox', { name: 'Or type your own answer' });
    fireEvent.change(input, { target: { value: 'Dry and witty' } });
    await settle(() => fireEvent.keyDown(input, { key: 'Enter' }));
    expect(send.mock.calls).toEqual([['Tone: Dry and witty.']]);
  });

  it('takes one frequency', async () => {
    const send = mock(async (_text: string) => {});
    const view = render(
      <ClarificationChoices
        clarification={ask('How often should we post?\n[option: Daily]\n[option: 3 a week]')}
        disabled={false}
        onSend={send}
      />,
    );
    expect(view.queryAllByRole('checkbox')).toHaveLength(0);
    fireEvent.click(view.getByRole('radio', { name: 'Daily' }));
    fireEvent.click(view.getByRole('radio', { name: '3 a week' }));
    await settle(() => fireEvent.click(view.getByRole('button', { name: 'Send message' })));
    expect(send.mock.calls).toEqual([['Frequency: 3 a week.']]);
  });

  it('shows an earlier answer, and reopens it selected to send a correction', async () => {
    const send = mock(async (_text: string) => {});
    const view = render(
      <ClarificationChoices
        clarification={ask('Which formats?\n[option: Reel]\n[option: Carousel]\n[option: Story]')}
        previousAnswer="Formats: Reel, Story."
        disabled={false}
        onSend={send}
      />,
    );
    const reel = () => view.getByRole('checkbox', { name: 'Reel' });
    const story = () => view.getByRole('checkbox', { name: 'Story' });
    expect(checked(reel()) && checked(story())).toBe(true);
    fireEvent.click(view.getByText('Carousel'));
    expect(checked(view.getByRole('checkbox', { name: 'Carousel' }))).toBe(false);
    expect(view.queryByRole('button', { name: 'Send change' })).toBeNull();

    fireEvent.click(view.getByRole('button', { name: 'Change answer' }));
    expect(checked(reel()) && checked(story())).toBe(true);
    fireEvent.click(view.getByText('Story'));
    fireEvent.click(view.getByText('Carousel'));
    expect(send).not.toHaveBeenCalled();
    await settle(() => fireEvent.click(view.getByRole('button', { name: 'Send change' })));
    expect(send.mock.calls).toEqual([
      [
        'Change my earlier answer to “Which formats?”: Formats: Reel, Carousel. Keep my other answers.',
      ],
    ]);
    await waitFor(() => view.getByRole('button', { name: 'Change answer' }));
    expect(checked(view.getByRole('checkbox', { name: 'Carousel' }))).toBe(true);
    expect(checked(story())).toBe(false);
  });

  it('keeps the edit open when the send fails, and cannot reopen while busy', async () => {
    const failing = mock(async (_text: string) => {
      throw new Error('offline');
    });
    const clarification = ask('Who is the audience?\n[option: Parents]\n[option: Teachers]');
    const view = render(
      <ClarificationChoices
        clarification={clarification}
        previousAnswer="Parents"
        disabled={false}
        onSend={failing}
      />,
    );
    fireEvent.click(view.getByRole('button', { name: 'Change answer' }));
    fireEvent.click(view.getByText('Teachers'));
    await settle(() => fireEvent.click(view.getByRole('button', { name: 'Send change' })));
    await waitFor(() => view.getByRole('alert'));
    expect(checked(view.getByRole('checkbox', { name: 'Teachers' }))).toBe(true);
    fireEvent.click(view.getByRole('button', { name: 'Cancel' }));
    expect(checked(view.getByRole('checkbox', { name: 'Teachers' }))).toBe(false);

    view.rerender(
      <ClarificationChoices
        clarification={clarification}
        previousAnswer="Parents"
        disabled
        onSend={failing}
      />,
    );
    const change = view.getByRole('button', { name: 'Change answer' }) as HTMLButtonElement;
    expect(change.disabled).toBe(true);
  });
});

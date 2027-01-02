import { describe, expect, it } from 'bun:test';
import { readUIMessageStream, type UIMessageChunk } from 'ai';
import { createTranslator } from 'next-intl';
import en from '../../../messages/scale/en.json';
import es from '../../../messages/scale/es.json';
import {
  CANCELLED_RUN_TEXT,
  INTERRUPTED_RUN_TEXT,
  jainaRunFailureNotice,
} from './runFailureNotice';

/** The error the SDK raises on the orphan chunk from the beta conversation, produced by the SDK. */
const orphanToolError = async (): Promise<unknown> => {
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      controller.enqueue({ type: 'start', messageId: 'jaina:run_7f3e:assistant' });
      controller.enqueue({
        type: 'tool-output-available',
        toolCallId: 'phase2_get_ad_creative_preview_3044ae04-5c1b-4f2e-9d7a-0b1c2d3e4f50',
        output: {},
        dynamic: true,
      });
      controller.close();
    },
  });
  try {
    for await (const _ of readUIMessageStream({ stream, terminateOnError: true })) {
      // drain
    }
  } catch (error) {
    return error;
  }
  throw new Error('expected the SDK to reject the orphan chunk');
};

describe('jainaRunFailureNotice', () => {
  it('says a run with a broken log was interrupted, and offers no resume', async () => {
    const notice = jainaRunFailureNotice(await orphanToolError());
    expect(notice).toEqual({ text: INTERRUPTED_RUN_TEXT, canResume: false });
    expect(notice.text).not.toContain('No tool invocation found');
  });

  it('says a cancelled run was stopped, instead of "Couldn\'t load Jaina\'s answer"', () => {
    // What the SDK raises for the Backend's terminal `error` chunk `{ errorText: 'Run cancelled.' }`.
    expect(jainaRunFailureNotice(new Error('Run cancelled.'))).toEqual({
      text: CANCELLED_RUN_TEXT,
      canResume: false,
    });
  });

  it('keeps Try again for a transport failure resuming can recover', () => {
    const notice = jainaRunFailureNotice(new TypeError('Failed to fetch'));
    expect(notice.canResume).toBe(true);
    expect(notice.text.startsWith("Couldn't load Jaina's answer")).toBe(true);
  });
});

// The chat in Spanish says its failures in Spanish (i18n sweep, 2027-01-01): before, a failed run
// printed the English sentence whatever the reader's language.
describe('jainaRunFailureNotice in the reader’s language', () => {
  // The chat's `useTranslations('scale')`, built from the shipped catalogs.
  type ChatCopy = NonNullable<Parameters<typeof jainaRunFailureNotice>[1]>;
  const copyOf = (locale: string, scale: typeof en) =>
    createTranslator({ locale, messages: { scale }, namespace: 'scale' }) as unknown as ChatCopy;
  const spanish = copyOf('es', es);
  const english = copyOf('en', en);
  const ENGLISH = /\b(run|answer|couldn't|load|server|the)\b/i;

  it('says an interrupted, a stopped and a failed run in Spanish', async () => {
    const interrupted = jainaRunFailureNotice(await orphanToolError(), spanish);
    expect(interrupted).toEqual({
      text: 'Esta respuesta se interrumpió antes de que Jaina terminara. Vuelve a preguntar para obtener una respuesta nueva.',
      canResume: false,
    });
    const stopped = jainaRunFailureNotice(new Error('Run cancelled.'), spanish);
    expect(stopped.text).toBe(
      'Esta respuesta se detuvo antes de que Jaina terminara. Vuelve a preguntar para obtener una respuesta nueva.',
    );
    const failed = jainaRunFailureNotice(new TypeError('Failed to fetch'), spanish);
    expect(failed).toEqual({
      text: 'No se pudo cargar la respuesta de Jaina — no hay conexión con el servidor.',
      canResume: true,
    });
    for (const notice of [interrupted, stopped, failed]) expect(notice.text).not.toMatch(ENGLISH);
  });

  it('keeps the English words for an English reader', async () => {
    expect(jainaRunFailureNotice(await orphanToolError(), english).text).toBe(INTERRUPTED_RUN_TEXT);
    expect(jainaRunFailureNotice(new Error('Run cancelled.'), english).text).toBe(
      CANCELLED_RUN_TEXT,
    );
    expect(jainaRunFailureNotice(new TypeError('Failed to fetch'), english).text).toBe(
      jainaRunFailureNotice(new TypeError('Failed to fetch')).text,
    );
  });
});

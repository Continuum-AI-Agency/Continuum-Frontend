import {
  PUBLISH_PLATFORM_LABELS,
  type PublishPlatform,
  parseChatOptionLine,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { PlatformIcon } from '../primitives/PlatformSelector';
import { postingPlatforms } from './PostingChoices';
import type { ConversationMessage } from './types';

export type ClarificationTopic = 'platforms' | 'formats' | 'tone' | 'audience' | 'frequency';

export type Clarification = {
  /** The reply's prose with the option lines taken out. */
  body: string;
  /** The question being answered, as asked. */
  question: string;
  topic: ClarificationTopic;
  /** A frequency is one answer; the other topics take several. */
  multiple: boolean;
  options: { label: string; platform: PublishPlatform | null }[];
};

const FORMAT_WORDS = new Set([
  'reel',
  'reels',
  'carousel',
  'carrusel',
  'carrossel',
  'post',
  'posts',
  'publicación',
  'publicação',
  'story',
  'stories',
  'historia',
  'historias',
  'video',
  'vídeo',
  'short',
  'shorts',
]);

// Checked in order: "How many posts a week?" is a frequency, not a format.
const TOPIC_QUESTIONS: readonly [ClarificationTopic, RegExp][] = [
  [
    'frequency',
    /\b(?:how often|how many (?:posts|times)|frequency|per week|a week|cada cu[aá]nto|con qu[eé] frecuencia|frecuencia|com que frequ[eê]ncia|frequ[eê]ncia|por semana)\b/iu,
  ],
  ['audience', /\b(?:audience|who is .{0,40}\bfor|p[uú]blico|audiencia|audi[eê]ncia)\b/iu],
  ['tone', /\b(?:tone|voice|tono|tom|voz)\b/iu],
  ['formats', /\b(?:formats?|formatos?)\b/iu],
];

/**
 * The clarifying question an assistant reply ends with, or null. Only the five topics the
 * producer asks about count: an analytics question with options ("Which period?") is left to
 * be read and answered in the composer.
 */
export function clarificationQuestion(content: string): Clarification | null {
  const options: string[] = [];
  const body: string[] = [];
  for (const line of content.split('\n')) {
    const option = parseChatOptionLine(line)?.replaceAll('`', '').trim();
    if (!option) body.push(line);
    else if (!options.some((known) => known.toLowerCase() === option.toLowerCase())) {
      options.push(option);
    }
  }
  const text = body.join('\n').trim();
  const question = text
    .match(/[^.!?\n]*\?/gu)
    ?.at(-1)
    ?.trim();
  if (!question) return null;
  const platforms = postingPlatforms(question, options);
  if (platforms) {
    return {
      body: text,
      question,
      topic: 'platforms',
      multiple: true,
      options: platforms.map((platform) => ({
        label: PUBLISH_PLATFORM_LABELS[platform],
        platform,
      })),
    };
  }
  if (!options.length) return null;
  const topic = options.every((option) => FORMAT_WORDS.has(option.toLowerCase()))
    ? 'formats'
    : TOPIC_QUESTIONS.find(([, asks]) => asks.test(question))?.[0];
  if (!topic) return null;
  return {
    body: text,
    question,
    topic,
    multiple: topic !== 'frequency',
    options: options.map((label) => ({ label, platform: null })),
  };
}

// Corrections are ordinary persisted chat messages. Attach them to the question
// they quote, never to an unrelated prompt that happened to precede the edit.
export function answersByQuestion(
  messages: readonly ConversationMessage[],
  correctionFormat: string,
) {
  const [prefix, divider, suffix] = correctionFormat.split(/\{(?:question|reply)\}/);
  const answers = new Map<string, string>();
  for (const [i, msg] of messages.entries()) {
    if (msg.role !== 'user') continue;
    const text = msg.content.trim();
    if (prefix && divider && suffix && text.startsWith(prefix) && text.endsWith(suffix)) {
      const split = text.indexOf(divider, prefix.length);
      if (split < 0) continue;
      const question = text.slice(prefix.length, split);
      for (let j = i - 1; j >= 0; j--) {
        const prior = messages[j];
        if (
          prior?.role === 'assistant' &&
          answers.has(prior.id) &&
          prior.content.includes(question) &&
          clarificationQuestion(prior.content)?.question === question
        ) {
          answers.set(prior.id, text.slice(split + divider.length, -suffix.length));
          break;
        }
      }
      continue;
    }
    const prior = messages[i - 1];
    if (prior?.role === 'assistant' && !prior.approvalReply && prior.content.includes('?') && text)
      answers.set(prior.id, text);
  }
  return answers;
}

type Answer = { selected: string[]; note: string };

// Only recover a complete choice list. A note like “skip Instagram” is free text.
export function priorAnswer(clarification: Clarification, answer: string, format: string): Answer {
  const [prefix, suffix] = format.split('{answer}');
  const value =
    prefix && suffix && answer.startsWith(prefix) && answer.endsWith(suffix)
      ? answer.slice(prefix.length, -suffix.length)
      : answer.trim();
  const [choices, ...notes] = value.split(' — ');
  const labels = choices?.split(', ') ?? [];
  if (
    (!clarification.multiple && labels.length > 1) ||
    !labels.every((label) => clarification.options.some((option) => option.label === label))
  )
    return { selected: [], note: value };
  return { selected: labels, note: notes.join(' — ') };
}

function answerText(clarification: Clarification, { selected, note }: Answer): string {
  const picked = clarification.options
    .filter((option) => selected.includes(option.label))
    .map((option) => option.label)
    .join(', ');
  const typed = note.trim().replace(/[.\s]+$/u, '');
  return picked && typed ? `${picked} — ${typed}` : picked || typed;
}

const NO_ANSWER: Answer = { selected: [], note: '' };

/**
 * The choices under a clarifying question. Nothing is sent until Send is pressed. Once the
 * question has an answer, the choices show it read-only; "Change answer" reopens them with that
 * answer selected and sends the change as a correction into the same conversation.
 */
export function ClarificationChoices({
  clarification,
  previousAnswer,
  disabled,
  onSend,
}: {
  clarification: Clarification;
  /** The person's answer to this question, when the conversation already has one. */
  previousAnswer?: string;
  /** Another turn is running, or the composer is locked. */
  disabled: boolean;
  onSend: (reply: string) => Promise<void>;
}) {
  const t = useTranslations('organic');
  const replyFor = (text: string) => {
    switch (clarification.topic) {
      case 'platforms':
        return t('postingReply', { platforms: text });
      case 'formats':
        return t('clarificationFormatsReply', { answer: text });
      case 'tone':
        return t('clarificationToneReply', { answer: text });
      case 'audience':
        return t('clarificationAudienceReply', { answer: text });
      case 'frequency':
        return t('clarificationFrequencyReply', { answer: text });
    }
  };

  const format = replyFor('{answer}');
  const answered = previousAnswer?.trim() ? previousAnswer : undefined;
  const [sent, setSent] = useState<{ from: string; draft: Answer } | null>(null);
  const prior = useMemo(
    () =>
      sent && sent.from === answered
        ? sent.draft
        : answered
          ? priorAnswer(clarification, answered, format)
          : NO_ANSWER,
    [sent, answered, clarification, format],
  );
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Answer>(prior);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = !answered || editing;
  const shown = open ? draft : prior;
  const locked = !open || disabled || sending;
  const answer = answerText(clarification, draft);

  const send = async () => {
    if (!answer || locked) return;
    const reply = replyFor(answer);
    setSending(true);
    setFailed(false);
    try {
      await onSend(
        answered
          ? t('clarificationCorrection', { question: clarification.question, reply })
          : reply,
      );
      if (answered) setSent({ from: answered, draft });
      setEditing(false);
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  };

  const reopen = () => {
    setDraft(prior);
    setFailed(false);
    setEditing(true);
  };

  const toggle = (label: string, checked: boolean) =>
    setDraft((current) => ({
      ...current,
      selected: checked
        ? [...current.selected, label]
        : current.selected.filter((picked) => picked !== label),
    }));

  const sendOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  };

  const choiceClass =
    'min-h-9 min-w-0 max-w-full cursor-pointer whitespace-normal rounded-lg border border-border px-2.5 font-normal has-checked:border-brand-primary has-checked:bg-brand-primary/5 has-data-checked:border-brand-primary has-data-checked:bg-brand-primary/5';
  const choiceLabel = (option: Clarification['options'][number]) => (
    <>
      {option.platform ? <PlatformIcon platform={option.platform} className="size-4" /> : null}
      <span className="[overflow-wrap:anywhere]">{option.label}</span>
    </>
  );

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="sr-only">{clarification.question}</legend>
      {clarification.multiple ? (
        <div className="flex flex-wrap gap-2">
          {clarification.options.map((option) => (
            <Label key={option.label} className={choiceClass}>
              <Checkbox
                checked={shown.selected.includes(option.label)}
                disabled={locked}
                onCheckedChange={(checked) => toggle(option.label, checked === true)}
              />
              {choiceLabel(option)}
            </Label>
          ))}
        </div>
      ) : (
        <RadioGroup
          aria-label={clarification.question}
          className="flex flex-wrap gap-2"
          value={shown.selected[0] ?? ''}
          onValueChange={(value) =>
            setDraft((current) => ({ ...current, selected: [String(value)] }))
          }
        >
          {clarification.options.map((option) => (
            <Label key={option.label} className={choiceClass}>
              <RadioGroupItem value={option.label} disabled={locked} />
              {choiceLabel(option)}
            </Label>
          ))}
        </RadioGroup>
      )}
      {(open || shown.note) && (
        <Input
          value={shown.note}
          disabled={locked}
          onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))}
          onKeyDown={sendOnEnter}
          aria-label={t('clarificationOwnAnswer')}
          placeholder={t('clarificationOwnAnswer')}
          className="h-8 text-sm"
        />
      )}
      {failed ? (
        <p role="alert" className="text-xs text-destructive">
          {t('clarificationSendFailed')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {open ? (
          <>
            <Button type="button" size="sm" disabled={!answer || locked} onClick={send}>
              {answered ? t('clarificationSendChange') : t('send_message_93a26b1')}
            </Button>
            {answered ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={sending}
                onClick={() => {
                  setEditing(false);
                  setFailed(false);
                }}
              >
                {t('clarificationCancel')}
              </Button>
            ) : null}
          </>
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={reopen}>
            {t('clarificationChange')}
          </Button>
        )}
      </div>
    </fieldset>
  );
}

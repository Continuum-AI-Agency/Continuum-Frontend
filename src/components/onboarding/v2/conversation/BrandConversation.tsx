'use client';

// "Is this you?": we say what we found, the customer says yes or what is off. The statement is free
// and always there. Only words they send us cost a turn, and without one they edit by hand.

import {
  ONBOARDING_CONVERSATION_FEEDBACK_MAX,
  type OnboardingConversationAnswer,
  type OnboardingEvidenceFact,
  type OnboardingSourceStatus,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { horizonDisplayFont } from '@/components/horizon/fonts';
import { Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { isUiLocale } from '@/i18n/config';
import {
  type ConversationFailure,
  canResend,
  sendConversationTurn,
  turnFor,
} from '@/lib/onboarding/conversation';
import type { OnboardingBrand } from '@/lib/onboarding/state';
import { cn } from '@/lib/utils';
import { useDraft } from '../drafts';
import {
  correctionFrom,
  type GuideBrand,
  type GuideView,
  type Statement,
  type StatementLine,
  stillFits,
  valueReplacedBy,
} from './statement';

/** Why a yes was not taken: something they typed is not saved, or the screen moved under it. */
export type ConfirmOutcome = 'confirmed' | 'unsaved' | 'changed' | 'failed';

const CONFIRM_PROBLEM = {
  unsaved: 'xpGuideUnsaved',
  changed: 'xpGuideChanged',
  failed: 'xpGuideSaveFailed',
} as const satisfies Record<Exclude<ConfirmOutcome, 'confirmed'>, string>;

const FAILURE = {
  no_answer: 'xpGuideNoAnswer',
  request_in_progress: 'xpGuideInProgress',
  unavailable: 'xpGuideUnavailable',
  sign_in_required: 'xpGuideSignIn',
  read_only: 'xpGuideReadOnly',
  conversation_limit: 'xpGuideLimit',
  evidence_changed: 'xpGuideChanged',
  evidence_not_ready: 'xpGuideNotReady',
  answer_failed: 'xpGuideFailed',
  request_reused: 'xpGuideFailed',
  invalid_request: 'xpGuideFailed',
} as const satisfies Record<ConversationFailure, string>;

/** Only editing is left after these. */
const FINAL: readonly ConversationFailure[] = ['conversation_limit', 'read_only'];

const SOURCE_NAMES = {
  website: 'liveSourceWebsite',
  instagram: 'liveSourceInstagram',
  facebook: 'liveSourceFacebook',
  documents: 'liveSourceDocuments',
  description: 'liveSourceDescription',
} as const;

const FIELD_NAMES = {
  name: 'm_6b4b8b5df0',
  summary: 'xpFieldSummary',
  offering: 'xpFieldSummary',
  audience: 'liveFieldAudience',
  location: 'xpFieldSummary',
} as const;

const WRAPPING = 'h-auto min-h-9 max-w-full whitespace-normal break-words py-1.5 text-left';

type BrandConversationProps = {
  brandId: string;
  statement: Statement;
  brand: GuideBrand;
  facts: OnboardingEvidenceFact[];
  sources: OnboardingSourceStatus[];
  /** What an answer would be about; null when nothing was read, and then nothing can be asked. */
  view: GuideView | null;
  confirmed: boolean;
  onConfirm: (name: string) => Promise<ConfirmOutcome>;
  /** Saves a correction as the customer's own. Rejects when it could not. */
  onCorrect: (brand: Partial<OnboardingBrand>) => Promise<void>;
  /** Opens the fields and puts the customer in them. */
  onEdit: () => void;
};

export function BrandConversation({
  brandId,
  statement,
  brand,
  facts,
  sources,
  view,
  confirmed,
  onConfirm,
  onCorrect,
  onEdit,
}: BrandConversationProps) {
  const t = useTranslations('onboarding');
  const locale = useLocale();
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLTextAreaElement>(null);
  const feedback = useDraft('feedback', '');
  const turn = useDraft('feedback-turn', '');
  const [asked, setAsked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reply, setReply] = useState<{ answer: OnboardingConversationAnswer; sent: GuideView }>();
  const [failure, setFailure] = useState<ConversationFailure | null>(null);
  /** Sending again cannot help any more, for as long as this page is open. */
  const [closed, setClosed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** The words a turn already failed on. They no longer hold back a yes; other words do. */
  const [refused, setRefused] = useState<string | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const request = useRef<AbortController | null>(null);
  /** Held from the press itself, before a render can disable the other buttons. */
  const saveHeld = useRef(false);
  useEffect(() => () => request.current?.abort(), []);

  const { name } = statement;
  const open = asked || Boolean(feedback.text);
  const canAsk = view !== null && !closed;
  const words = feedback.text.trim();
  // A yes leads on from here, and would leave behind what they wrote or are waiting for.
  const unanswered = canAsk && Boolean(words) && words !== refused;
  const current = reply && stillFits(reply.answer, reply.sent, view) ? reply : undefined;

  const say = (message: string | null) => {
    setFailure(null);
    setNote(message);
  };

  const confirm = async () => {
    if (!name || unanswered || request.current || saveHeld.current) return;
    say(null);
    saveHeld.current = true;
    setConfirming(true);
    const outcome = await onConfirm(name).catch(() => 'failed' as const);
    saveHeld.current = false;
    setConfirming(false);
    if (outcome !== 'confirmed') {
      setNote(t(CONFIRM_PROBLEM[outcome]));
      return;
    }
    // The button that was pressed is gone.
    headingRef.current?.focus();
  };

  const startFeedback = () => {
    if (!view) {
      onEdit();
      return;
    }
    say(null);
    setAsked(true);
    // Mounted by this press, so it can take focus only after the paint.
    requestAnimationFrame(() => feedbackRef.current?.focus());
  };

  const dropFeedback = () => {
    if (request.current) return;
    feedback.clear();
    turn.clear();
    say(null);
    setAsked(false);
    headingRef.current?.focus();
  };

  const send = async () => {
    if (!view || !words || request.current || saveHeld.current) return;
    const next = turnFor(turn.text, {
      brandId,
      runId: view.runId,
      evidenceRevision: view.evidenceRevision,
      locale: isUiLocale(locale) ? locale : 'en',
      feedback: words,
    });
    // Kept before it leaves, so a refresh can still collect the answer.
    turn.setText(JSON.stringify(next));
    say(null);
    setReply(undefined);
    setAsked(true);
    setSending(true);
    const controller = new AbortController();
    request.current = controller;
    const result = await sendConversationTurn(next, controller.signal);
    if (controller.signal.aborted) return;
    request.current = null;
    setSending(false);
    if (!result.ok) {
      if (!canResend(result.reason)) turn.clear();
      if (FINAL.includes(result.reason)) setClosed(true);
      setRefused(words);
      setFailure(result.reason);
      return;
    }
    turn.clear();
    if (!stillFits(result.answer, view, viewRef.current)) {
      setRefused(words);
      setFailure('evidence_changed');
      return;
    }
    feedback.clear(feedback.text);
    setReply({ answer: result.answer, sent: view });
  };

  const suggestion = current?.answer.suggestion;
  const phrase = suggestion?.value.replace(/[.\s]+$/, '') ?? '';
  const sentence =
    suggestion?.field === 'location'
      ? t('xpGuideLocated', { value: phrase })
      : t('xpGuideOffers', { value: phrase });
  const correction = suggestion ? correctionFrom(suggestion, brand, sentence) : null;
  const proposed = correction?.name ?? correction?.overview ?? correction?.targetAudience ?? '';
  const replaced = suggestion ? valueReplacedBy(suggestion.field, brand) : '';
  const offered = correction && proposed !== replaced ? correction : null;

  const accept = async () => {
    if (!offered || saveHeld.current) return;
    say(null);
    saveHeld.current = true;
    setSaving(true);
    try {
      await onCorrect(offered);
      setReply(undefined);
      setNote(t('xpGuideAccepted'));
      headingRef.current?.focus();
    } catch {
      setNote(t('xpGuideSaveFailed'));
    } finally {
      saveHeld.current = false;
      setSaving(false);
    }
  };

  const nameSources = (ids: string[]) => {
    const names = sources
      .filter((source) => ids.includes(source.id))
      .map((source) =>
        source.kind === 'website' && source.url
          ? new URL(source.url).hostname.replace(/^www\./, '')
          : t(SOURCE_NAMES[source.kind]),
      );
    return names.length > 0
      ? new Intl.ListFormat(locale).format([...new Set(names)])
      : t('xpGuideYourSources');
  };
  const provenance = ({ basis, sourceIds }: Pick<StatementLine, 'basis' | 'sourceIds'>) =>
    basis === 'confirmed'
      ? t('xpGuideFromYou')
      : t(basis === 'observed' ? 'xpGuideFrom' : 'xpGuideOurReading', {
          sources: nameSources(sourceIds),
        });

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-6">
      <div className="space-y-4">
        <h2
          id={`${id}-title`}
          ref={headingRef}
          tabIndex={-1}
          className={cn(
            horizonDisplayFont.className,
            'text-balance break-words text-[clamp(1.75rem,1.3rem+1.6vw,2.75rem)] font-normal leading-[1.1] tracking-tight outline-none',
          )}
        >
          {name
            ? t(confirmed ? 'xpGuideConfirmedNamed' : 'xpGuideAskNamed', { name })
            : t('xpNameQuestion')}
        </h2>
        {statement.lines.map((line) => (
          <div key={line.field} className="max-w-[60ch] space-y-1">
            <p className="text-base leading-relaxed text-pretty break-words">
              {line.field === 'audience' ? (
                <span className="text-muted-foreground">{t('liveFieldAudience')}: </span>
              ) : null}
              {line.value}
            </p>
            <p className="text-sm text-muted-foreground break-words">
              {provenance(line)}
              {line.quote ? <q className="ml-1">{line.quote}</q> : null}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {name && !confirmed ? (
          <Button
            className={WRAPPING}
            disabled={confirming || sending || saving || unanswered}
            aria-busy={confirming}
            onClick={() => void confirm()}
          >
            {confirming ? (
              <Spinner className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            ) : null}
            {t('xpGuideYes')}
          </Button>
        ) : null}
        {open ? null : (
          <Button variant="outline" className={WRAPPING} onClick={startFeedback}>
            {confirmed ? t('xpGuideFix') : t('xpGuideNotQuite')}
          </Button>
        )}
      </div>

      {open ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <Label htmlFor={`${id}-feedback`}>{t('xpGuideFeedbackLabel')}</Label>
          <Textarea
            id={`${id}-feedback`}
            ref={feedbackRef}
            rows={2}
            maxLength={ONBOARDING_CONVERSATION_FEEDBACK_MAX}
            readOnly={sending || confirming}
            value={feedback.text}
            placeholder={t('xpGuideFeedbackPlaceholder')}
            className="max-h-48 bg-card text-base"
            onChange={(event) => feedback.setText(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {canAsk ? (
              <Button
                type="submit"
                className={WRAPPING}
                disabled={sending || confirming || saving || !words}
                aria-busy={sending}
              >
                {sending ? (
                  <Spinner className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                ) : null}
                {sending ? t('xpGuideSending') : t('xpGuideSend')}
              </Button>
            ) : null}
            <Button variant="ghost" className={WRAPPING} onClick={onEdit}>
              {t('xpGuideEditMyself')}
            </Button>
            <Button
              variant="ghost"
              className={WRAPPING}
              disabled={sending || confirming}
              onClick={dropFeedback}
            >
              {t('m_77dfd2135f')}
            </Button>
          </div>
        </form>
      ) : null}

      <div aria-live="polite" className="space-y-4 empty:hidden">
        {failure || note ? (
          <p className="text-sm text-foreground">{failure ? t(FAILURE[failure]) : note}</p>
        ) : null}
        {current ? (
          <div className="space-y-4 rounded-lg border border-border bg-card p-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
            <div className="space-y-2">
              <p className="text-base leading-relaxed break-words">{current.answer.observation}</p>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {current.answer.sources.map(({ factId, quote }, index) => {
                  const fact = facts.find((one) => one.id === factId);
                  return (
                    // biome-ignore lint/suspicious/noArrayIndexKey: one fact can be quoted twice
                    <li key={`${factId}:${index}`} className="break-words">
                      <q>{quote}</q>{' '}
                      {fact ? provenance({ basis: fact.basis, sourceIds: fact.source_ids }) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
            {offered && suggestion ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">
                    {t('xpGuideSuggestion', { field: t(FIELD_NAMES[suggestion.field]) })}
                  </p>
                  <p className="text-base leading-relaxed break-words">{proposed}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className={WRAPPING}
                    disabled={saving || confirming}
                    aria-busy={saving}
                    onClick={() => void accept()}
                  >
                    {t('xpGuideAccept')}
                  </Button>
                  <Button
                    variant="ghost"
                    className={WRAPPING}
                    disabled={saving}
                    onClick={() => {
                      setReply(undefined);
                      setNote(t('xpGuideKept'));
                      headingRef.current?.focus();
                    }}
                  >
                    {t('xpGuideDecline')}
                  </Button>
                </div>
              </div>
            ) : null}
            <p className="text-base break-words">{current.answer.question}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

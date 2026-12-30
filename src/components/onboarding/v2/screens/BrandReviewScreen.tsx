'use client';

// The workspace a brand opens into: we say what we understand and ask whether that is them. Every
// field stays open to correction behind it, with every way to add more. Nothing here has to be
// finished before the customer goes in.

import {
  type OnboardingIdentityCandidate,
  onboardingConversationRequestSchema,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useRef, useState } from 'react';
import { ChevronDown } from '@/components/icons';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { intakeDocumentsProcessing, readyIntakeDocuments } from '@/lib/onboarding/intake';
import type { OnboardingBrand } from '@/lib/onboarding/state';
import type { UniversalIntakeInput, UniversalIntakeResult } from '@/lib/onboarding/universalIntake';
import { cn } from '@/lib/utils';
import { BrandConversation, type ConfirmOutcome } from '../conversation/BrandConversation';
import { type GuideView, statementOf } from '../conversation/statement';
import { BrandColorField, BrandField } from '../dna/BrandFields';
import { AnalysisErrorContext } from '../dna/CardSurface';
import { CompetitorExamples } from '../examples/CompetitorExamples';
import type { BrandDiscovery } from '../state/useBrandDiscovery';
import { BrandDnaScreen } from './BrandDnaScreen';
import { IntakeComposer, STAGE_HEADING } from './UrlScreen';

type BrandReviewScreenProps = {
  discovery: BrandDiscovery;
  /** The brand's name, or null while nobody has said what it is called. */
  name: string | null;
  fallbackName: string;
  /** Businesses to choose between, while the customer has not settled it. */
  candidates: OnboardingIdentityCandidate[];
  onAdd: (input: UniversalIntakeInput) => Promise<UniversalIntakeResult>;
  /** Whether the customer has said this is them. Without it the screen remembers it by itself. */
  confirmed?: boolean;
  /** Only their own yes, once it is saved. Editing afterwards does not take it back. */
  onConfirm?: () => void;
};

type TextField = 'name' | 'overview' | 'targetAudience';
const runIdSchema = onboardingConversationRequestSchema.shape.runId;

export function BrandReviewScreen({
  discovery,
  name,
  fallbackName,
  candidates,
  onAdd,
  confirmed,
  onConfirm,
}: BrandReviewScreenProps) {
  const tUi = useTranslations('onboarding');
  const { brandId, state } = useOnboarding();
  const { brand } = state;
  const [profileOpen, setProfileOpen] = useState(false);
  const reading = discovery.status === 'running';
  const audience = brand.targetAudience ?? '';
  const overview = brand.overview ?? '';
  const known = discovery.usable || Boolean(overview);
  const needsSource =
    state.intake?.kind === 'documents' &&
    !intakeDocumentsProcessing(state) &&
    readyIntakeDocuments(state).length === 0;
  const { correct } = discovery;
  const ambiguous = candidates.length > 0;

  const guideBrand = { name, overview, audience };
  const statement = statementOf(guideBrand, discovery.facts, state.correctedFields);

  const [saidYes, setSaidYes] = useState(false);
  const isConfirmed = confirmed ?? saidYes;
  const detailsId = useId();
  const detailsRef = useRef<HTMLFieldSetElement>(null);
  /** The customer's choice; until they make one, the fields open when we have nothing to say. */
  const [detailsChoice, setDetailsChoice] = useState<boolean | null>(null);
  const settled = needsSource || discovery.status === 'done' || discovery.status === 'error';
  const detailsOpen =
    detailsChoice ?? (ambiguous || (known && !statement.name) || (settled && !known));

  const evidence = discovery.buckets?.evidence;
  const runId = runIdSchema.safeParse(discovery.buckets?.runId);
  const view: GuideView | null =
    evidence?.usable && runId.success
      ? {
          runId: runId.data,
          evidenceRevision: evidence.revision,
          factIds: discovery.facts.map((fact) => fact.id),
          brand: guideBrand,
        }
      : null;

  const values: Record<TextField, string> = {
    name: name ?? '',
    overview,
    targetAudience: audience,
  };
  const now = useRef({ values, ambiguous, runId: discovery.buckets?.runId });
  now.current = { values, ambiguous, runId: discovery.buckets?.runId };
  /** Text in the fields that may not be saved yet, so a yes never overtakes it. */
  const typed = useRef<Partial<Record<TextField, string>>>({});
  const saves = useRef(new Set<Promise<void>>());

  const save = (patch: Partial<OnboardingBrand>) => {
    const saving = correct(patch);
    saves.current.add(saving);
    const settle = () => saves.current.delete(saving);
    saving.then(settle, settle);
    return saving;
  };
  const saveField = async (field: TextField, text: string) => {
    typed.current[field] = text;
    await save({ [field]: text });
    if (typed.current[field] === text) delete typed.current[field];
  };
  const noteTyping = (field: TextField) => (event: FormEvent<HTMLElement>) => {
    typed.current[field] = (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  };
  const unsavedFields = () =>
    (Object.keys(values) as TextField[]).filter((field) => {
      const text = typed.current[field]?.trim();
      // An emptied name is not an edit: the field puts the saved one back.
      if (text === undefined || (field === 'name' && !text)) return false;
      return text !== now.current.values[field];
    });

  const confirm = async (asked: string): Promise<ConfirmOutcome> => {
    const { runId: askedRun } = now.current;
    const renamed = unsavedFields().includes('name');
    // Pressing yes leaves the field they were in, which has just started saving it.
    const pending = await Promise.allSettled(saves.current);
    const failed = pending.some(({ status }) => status === 'rejected');
    if (failed || (unsavedFields().length > 0 && !renamed)) {
      setDetailsChoice(true);
      return 'unsaved';
    }
    const moved = () =>
      now.current.ambiguous ||
      now.current.runId !== askedRun ||
      (now.current.values.name !== '' && now.current.values.name !== asked);
    if (renamed || moved()) return 'changed';
    // The name is theirs from here on, so no later reading replaces it.
    if (!state.correctedFields.includes('name') || !name) await save({ name: asked });
    if (moved()) return 'changed';
    setSaidYes(true);
    onConfirm?.();
    return 'confirmed';
  };

  const editDetails = () => {
    setDetailsChoice(true);
    requestAnimationFrame(() =>
      detailsRef.current?.querySelector<HTMLElement>('input, textarea')?.focus(),
    );
  };

  const talking = known && !ambiguous;

  const title = known
    ? discovery.usable
      ? tUi('xpFoundTitle')
      : tUi('xpSavedTitle')
    : reading
      ? name
        ? tUi('xpReadingNamed', { name })
        : tUi('xpReadingTitle')
      : tUi('xpSavedTitle');

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1
          tabIndex={-1}
          className={cn(
            talking ? 'text-base font-normal text-muted-foreground' : STAGE_HEADING,
            'break-words outline-none',
          )}
        >
          {title}
        </h1>
        <p role="status" className="max-w-[46ch] text-base text-muted-foreground empty:hidden">
          {needsSource
            ? tUi('xpNeedsSource')
            : talking
              ? null
              : discovery.status === 'done'
                ? tUi('xpNothingFound')
                : reading && !ambiguous
                  ? tUi('xpGuideReading')
                  : tUi('xpEditHint')}
        </p>
      </div>

      {discovery.status === 'error' ? (
        <div role="alert" className="space-y-2 rounded-lg border border-border bg-card p-4">
          <p className="text-sm font-medium text-foreground">{tUi('xpReadFailedTitle')}</p>
          <p className="text-sm text-muted-foreground">{tUi('xpReadFailedBody')}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void discovery.retry().catch(() => {})}
          >
            {tUi('m_042c862e44')}
          </Button>
        </div>
      ) : null}

      {candidates.length > 0 ? (
        <section aria-labelledby="brand-candidates" className="space-y-3">
          <div className="space-y-1">
            <h2 id="brand-candidates" className="text-lg font-medium">
              {tUi('xpCandidatesTitle')}
            </h2>
            <p className="text-sm text-muted-foreground">{tUi('xpCandidatesBody')}</p>
          </div>
          <ul className="space-y-2">
            {candidates.map((candidate) => (
              <li key={candidate.id}>
                <Button
                  variant="outline"
                  className="h-auto w-full justify-start gap-3 px-3 py-2.5 text-left"
                  onClick={() => {
                    // Another business is another question.
                    setSaidYes(false);
                    void discovery.chooseCandidate(candidate).catch(() => {});
                  }}
                >
                  <Avatar className="size-9 shrink-0">
                    {candidate.image_url ? <AvatarImage src={candidate.image_url} alt="" /> : null}
                    <AvatarFallback>{candidate.name.slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{candidate.name}</span>
                    {candidate.url ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {candidate.url.replace(/^https?:\/\/(www\.)?/, '')}
                      </span>
                    ) : null}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
          {name ? (
            // The name field saves only a changed value, so keeping this one is said here.
            <Button
              variant="ghost"
              className="h-auto min-h-[44px] max-w-full whitespace-normal break-words text-left"
              onClick={() => void correct({ name }).catch(() => {})}
            >
              {tUi('xpKeepName', { name })}
            </Button>
          ) : null}
        </section>
      ) : null}

      {talking ? (
        <BrandConversation
          brandId={brandId}
          statement={statement}
          brand={guideBrand}
          facts={discovery.facts}
          sources={discovery.sources}
          view={view}
          confirmed={isConfirmed}
          onConfirm={confirm}
          onCorrect={save}
          onEdit={editDetails}
        />
      ) : null}

      <div className="space-y-5">
        <Button
          variant="ghost"
          aria-expanded={detailsOpen}
          aria-controls={detailsId}
          onClick={() => setDetailsChoice(!detailsOpen)}
          className="-ml-2.5"
        >
          {tUi('xpGuideDetails')}
          <ChevronDown
            aria-hidden
            className={cn('motion-safe:transition-transform', detailsOpen && 'rotate-180')}
          />
        </Button>
        {/* Kept mounted while folded: a field finishes saving an edit a refresh cut off. */}
        <fieldset
          id={detailsId}
          ref={detailsRef}
          aria-label={tUi('xpGuideDetails')}
          hidden={!detailsOpen}
          className="space-y-5"
          // Someone typing keeps the fields, whatever arrives meanwhile.
          onFocus={() => setDetailsChoice(true)}
        >
          <div onChange={noteTyping('name')}>
            <BrandField
              field="name"
              label={name ? tUi('m_6b4b8b5df0') : tUi('xpNameQuestion')}
              value={name ?? ''}
              required
              onCommit={(next) => saveField('name', next)}
            />
          </div>
          <div onChange={noteTyping('overview')}>
            <BrandField
              field="overview"
              label={tUi('xpFieldSummary')}
              value={overview}
              multiline
              onCommit={(next) => saveField('overview', next)}
            />
          </div>
          <div onChange={noteTyping('targetAudience')}>
            <BrandField
              field="audience"
              label={tUi('m_5cc6318e21')}
              value={audience}
              multiline
              onCommit={(next) => saveField('targetAudience', next)}
            />
          </div>
          <BrandColorField
            colors={brand.colors}
            onCommit={(colors) => void correct({ colors }).catch(() => {})}
          />
          {known ? (
            <Button
              variant="outline"
              size="sm"
              aria-expanded={profileOpen}
              aria-controls="brand-profile"
              onClick={() => setProfileOpen(!profileOpen)}
            >
              {tUi('xpFullProfile')}
            </Button>
          ) : null}
        </fieldset>
      </div>

      <details className="space-y-3">
        <summary className="cursor-pointer py-2 text-sm font-medium">{tUi('xpAddTitle')}</summary>
        <IntakeComposer
          draft="add"
          label={tUi('xpAddLabel')}
          placeholder={tUi('xpAddPlaceholder')}
          submitLabel={tUi('xpAddSubmit')}
          busyLabel={tUi('xpStarting')}
          fallbackName={fallbackName}
          onSubmit={onAdd}
        />
      </details>

      {isConfirmed && !ambiguous ? <CompetitorExamples key={brandId} brandId={brandId} /> : null}

      <section
        id="brand-profile"
        hidden={!profileOpen}
        aria-label={tUi('m_087bbcc244')}
        className="min-w-0 motion-safe:animate-in motion-safe:fade-in"
      >
        {profileOpen && (
          <AnalysisErrorContext.Provider value={discovery.error}>
            <BrandDnaScreen
              agentBuckets={discovery.buckets}
              readinessLoading={reading}
              analysisError={discovery.error}
              onRetry={() => void discovery.retry().catch(() => {})}
            />
          </AnalysisErrorContext.Provider>
        )}
      </section>
    </div>
  );
}

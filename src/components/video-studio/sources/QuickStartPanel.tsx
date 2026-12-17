'use client';

import {
  conceptLengthRule,
  HEADLESS_CONCEPTS,
  type HeadlessGrammar,
  PLATFORM_EXPORT_PRESETS,
  type PlatformExportPresetId,
  type VideoEditorOpOutput,
  type VideoEditorPoolAsset,
  type VideoEditorQuickStart,
} from '@continuum/contracts';
import {
  CircleDollarSign,
  Clapperboard,
  Film,
  ImagePlus,
  Images,
  Mic,
  Music,
  Palette,
  Rotate3d,
  TriangleAlert,
  WandSparkles,
} from 'lucide-react';
import { useTranslations, useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { LocalizedUiError, useUiErrorMessage } from '@/i18n/errors';
import { useStudioMetadata } from '@/StudioCanvas/hooks/useStudioMetadata';
import { findClip } from '@/StudioCanvas/nodes/timeline/workspace/timelineEdits';
import { isPermanentError } from '../export/variantExports';
import type { VideoStudioContext } from '../types';
import { useEditorPool } from './GraphPoolPanel';
import { formatDuration, POOL_CHANGED_EVENT, PoolAssetCard } from './PoolAssetCard';
import {
  conceptById,
  conceptUpperUsd,
  generateRequest,
  MUSIC_MOODS,
  QUICK_START_CARDS,
  type QuickStartCard,
  type QuickStartForm,
  referenceImages,
  refsFromSelection,
  VOICE_PRESETS,
} from './quickStarts';
import { useQuickStartCards } from './useQuickStartCards';

const CARD_ICON: Record<VideoEditorQuickStart, typeof ImagePlus> = {
  create_image: ImagePlus,
  restyle_image: Palette,
  edit_image: WandSparkles,
  storyboard_to_video: Clapperboard,
  keyframes_to_video: Images,
  rotate_360: Rotate3d,
  music_bed: Music,
  voiceover: Mic,
  headless_concept: Film,
};

const POLL_MS = 3_000;
/** A job still running past this is reported lost here; the Backend says the same at 15 min. */
const GIVE_UP_MS = 16 * 60_000;
const NONE = 'none';
const NO_MEDIA = 'The generation finished without returning media.';
const PROJECT_FORMAT = 'project';

type Status = Exclude<VideoEditorOpOutput<'generate_status'>, { generations: unknown }>;
type Job = {
  jobId: string;
  card: QuickStartCard;
  startedAt: number;
  state: Status['state'];
  asset?: VideoEditorPoolAsset;
  clipId?: string;
  error?: string;
};

const isActive = (job: Job) => job.state === 'queued' || job.state === 'running';

// StyleFrame-style quick-start generation cards (left dock, Generate tab).
export function QuickStartPanel({ studio }: { studio: VideoStudioContext }): React.ReactNode {
  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('studio');
  const QUICK_START_CARDS = useQuickStartCards();

  const uiText = useTranslations('common');
  const [active, setActive] = useState<QuickStartCard | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const pool = useEditorPool(studio);
  const runOp = useRef(studio.runOp);
  runOp.current = studio.runOp;
  const refresh = useRef(studio.refresh);
  refresh.current = studio.refresh;
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  const polling = jobs.some(isActive);
  useEffect(() => {
    if (!polling) return;
    const inFlight = new Set<string>();
    const tick = window.setInterval(() => setNow(Date.now()), 1_000);
    const poll = window.setInterval(() => {
      for (const job of jobsRef.current.filter(isActive)) {
        const settle = (next: Partial<Job>) => {
          setJobs((current) =>
            current.map((entry) => (entry.jobId === job.jobId ? { ...entry, ...next } : entry)),
          );
          if (next.state === 'completed') {
            window.dispatchEvent(new Event(POOL_CHANGED_EVENT));
            if (next.clipId) void refresh.current();
          }
        };
        if (Date.now() - job.startedAt > GIVE_UP_MS) {
          settle({ state: 'failed', error: 'The generation stopped reporting.' });
          continue;
        }
        if (inFlight.has(job.jobId)) continue;
        inFlight.add(job.jobId);
        void runOp
          .current('generate_status', { jobId: job.jobId })
          .then((response) => {
            const matches =
              'generations' in response
                ? response.generations.filter((entry) => entry.jobId === job.jobId)
                : [response];
            const [status] = matches;
            if (
              !status ||
              matches.length !== 1 ||
              status.jobId !== job.jobId ||
              ('missing' in response && response.missing.includes(job.jobId))
            ) {
              settle({ state: 'failed', error: uiText('resourceNotFound') });
              return;
            }
            settle(
              status.state === 'completed' && !status.asset && !status.clipId
                ? { state: 'failed', error: NO_MEDIA }
                : {
                    state: status.state,
                    ...(status.asset ? { asset: status.asset } : {}),
                    ...(status.clipId ? { clipId: status.clipId } : {}),
                    ...(status.error ? { error: status.error } : {}),
                  },
            );
          })
          // A dropped poll is retried on the next tick; a refusal will not get better.
          .catch((error: unknown) => {
            if (isPermanentError(error))
              settle({
                state: 'failed',
                error: uiErrorText(error),
              });
          })
          .finally(() => inFlight.delete(job.jobId));
      }
    }, POLL_MS);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [polling, uiErrorText, uiText]);

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="quick-start-panel">
      <div className="grid grid-cols-2 gap-2">
        {QUICK_START_CARDS.map((card) => {
          const Icon = CARD_ICON[card.id];
          return (
            <Card
              key={card.id}
              role="button"
              tabIndex={0}
              data-quick-start={card.id}
              className="cursor-pointer gap-1.5 py-2.5 transition-colors hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              onClick={() => setActive(card)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setActive(card);
                }
              }}
            >
              <CardHeader className="gap-1 px-2.5">
                <div className="flex items-center justify-between">
                  <Icon className="size-4 text-primary" />
                  <Badge variant="muted" className="text-3xs capitalize">
                    {card.output}
                  </Badge>
                </div>
                <CardTitle className="text-xs">{card.label}</CardTitle>
                <CardDescription className="line-clamp-2 text-2xs">
                  {card.description}
                </CardDescription>
              </CardHeader>
            </Card>
          );
        })}
      </div>

      {jobs.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">
            {translateUi('results_219c4a6c')}{' '}
          </h3>
          {jobs.map((job) => {
            // Where the clip actually sits on this timeline, never where it was asked to go.
            const placedAtSec = job.clipId
              ? findClip(studio.project, job.clipId)?.clip.timelineStartSec
              : undefined;
            return (
              <div
                key={job.jobId}
                className="space-y-1.5 rounded-md border border-border/60 p-2"
                data-generation-job={job.jobId}
                data-state={job.state}
              >
                <div className="flex items-center gap-2 text-2xs">
                  {isActive(job) ? <Spinner className="size-3" /> : null}
                  {job.state === 'failed' ? (
                    <TriangleAlert className="size-3 text-destructive" />
                  ) : null}
                  <span className="flex-1 truncate font-medium">
                    {(QUICK_START_CARDS.find((card) => card.id === job.card.id) ?? job.card).label}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {isActive(job)
                      ? `${job.state === 'queued' ? translateUi('queued_661ff40a') : translateUi('generating_3607d4f4')} · ${formatDuration((now - job.startedAt) / 1_000)}`
                      : job.state === 'completed'
                        ? placedAtSec !== undefined
                          ? translateUi('placed_at_value0_0a2ca388', {
                              value0: String(formatDuration(placedAtSec)),
                            })
                          : translateUi('in_the_pool_d0221260')
                        : uiText('failed_031a8f0')}
                  </span>
                </div>
                {job.asset ? <PoolAssetCard asset={job.asset} studio={studio} /> : null}
                {job.error ? (
                  <p
                    className={
                      job.state === 'failed'
                        ? 'text-2xs text-destructive'
                        : 'text-2xs text-muted-foreground'
                    }
                  >
                    {job.error}
                  </p>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}

      {active ? (
        <QuickStartDialog
          key={active.id}
          card={QUICK_START_CARDS.find((card) => card.id === active.id) ?? active}
          studio={studio}
          pool={pool.assets ?? []}
          onClose={() => setActive(null)}
          onStart={async (input) => {
            const started = await runOp.current('generate', input);
            const { jobId, state } = started;
            if (state === 'priced' || !jobId?.trim())
              throw new LocalizedUiError(uiText('m_aa69543610'));
            // A replay may already be terminal. Only generate_status carries the media or failure.
            setJobs((current) =>
              current.some((job) => job.jobId === jobId)
                ? current
                : [
                    {
                      jobId,
                      card: active,
                      startedAt: Date.now(),
                      state: state === 'queued' ? 'queued' : 'running',
                    },
                    ...current,
                  ],
            );
            setActive(null);
          }}
        />
      ) : null}
    </div>
  );
}

function QuickStartDialog({
  card,
  studio,
  pool,
  onClose,
  onStart,
}: {
  card: QuickStartCard;
  studio: VideoStudioContext;
  pool: readonly VideoEditorPoolAsset[];
  onClose: () => void;
  onStart: (
    input: Extract<ReturnType<typeof generateRequest>, { ok: true }>['input'],
  ) => Promise<void>;
}): React.ReactNode {
  const registryText = useStudioMetadata();

  const translateUi = useUiTranslations('studio');

  const uiErrorText = useUiErrorMessage();

  const uiText = useTranslations('common');
  const stills = referenceImages(pool);
  const projectPreset = studio.project.exportSettings.presetId;
  const timelineSec = studio.project.durationSec;
  const [refs, setRefs] = useState<QuickStartForm['refs']>(() =>
    refsFromSelection(card, studio.project, studio.selection, pool),
  );
  const [prompt, setPrompt] = useState('');
  const [format, setFormat] = useState<string>(
    projectPreset && projectPreset in PLATFORM_EXPORT_PRESETS ? projectPreset : PROJECT_FORMAT,
  );
  const [place, setPlace] = useState(true);
  const [voice, setVoice] = useState('');
  // The field shows the timeline's length; left as shown, the bed follows the timeline.
  const [timelineLength] = useState(() =>
    timelineSec >= 1 ? String(Math.round(timelineSec * 10) / 10) : '',
  );
  const [length, setLength] = useState(timelineLength);
  const [duck, setDuck] = useState(true);
  const [concept, setConcept] = useState<HeadlessGrammar | undefined>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosenConcept = conceptById(concept);
  const upperUsd = chosenConcept ? conceptUpperUsd(chosenConcept) : null;
  const placeAtSec = place ? (card.placeFrom === 'start' ? 0 : studio.playheadSec) : null;

  const request = useMemo(
    () =>
      generateRequest(
        card,
        {
          refs,
          prompt,
          ...(format === PROJECT_FORMAT ? {} : { preset: format as PlatformExportPresetId }),
          placeAtSec,
          voice,
          ...(length.trim() && length !== timelineLength ? { durationSec: Number(length) } : {}),
          duck,
          ...(concept ? { concept } : {}),
        },
        translateUi,
      ),
    [
      card,
      refs,
      prompt,
      format,
      placeAtSec,
      voice,
      length,
      timelineLength,
      duck,
      concept,
      translateUi,
    ],
  );
  const titles: Record<string, string> = Object.fromEntries([
    [NONE, registryText('None')],
    ...stills.map((asset) => [asset.assetId, asset.title]),
  ]);
  const formats: Record<string, string> = Object.fromEntries([
    [
      PROJECT_FORMAT,
      translateUi('projectFormatDimensions', {
        width: studio.project.canvas.width,
        height: studio.project.canvas.height,
      }),
    ],
    ...Object.values(PLATFORM_EXPORT_PRESETS).map((preset) => [
      preset.id,
      `${registryText(preset.label)} (${preset.width}×${preset.height})`,
    ]),
  ]);
  const paid = card.id === 'headless_concept';
  const start = () => {
    if (!request.ok || busy) return;
    if (paid && !confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError(null);
    onStart(request.input).catch((cause: unknown) => {
      setError(uiErrorText(cause));
      setConfirming(false);
      setBusy(false);
    });
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        className="max-h-[90vh] max-w-md overflow-y-auto"
        data-testid="quick-start-dialog"
      >
        <DialogHeader>
          <DialogTitle>{card.label}</DialogTitle>
          <DialogDescription>{card.description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {card.slots.length > 0 && stills.length === 0 ? (
            <p className="rounded-md border border-dashed p-2 text-2xs text-muted-foreground">
              {translateUi('no_stills_in_this_edit_s_pool_yet_w_ad6899cf')}
            </p>
          ) : null}
          {card.slots.map((slot) => (
            <div key={slot.role} className="grid grid-cols-[7rem_1fr] items-center gap-2">
              <Label className="text-xs">
                {slot.label}
                {slot.required ? <span className="text-destructive"> *</span> : null}
              </Label>
              <Select
                value={refs[slot.role] ?? NONE}
                onValueChange={(value) =>
                  setRefs((current) => ({
                    ...current,
                    [slot.role]: value === NONE ? undefined : value,
                  }))
                }
              >
                <SelectTrigger size="sm" className="w-full text-xs" aria-label={slot.label}>
                  <SelectValue items={titles} />
                </SelectTrigger>
                <SelectContent>
                  {slot.required ? null : (
                    <SelectItem value={NONE} className="text-xs">
                      {uiText('none_dc937b5')}
                    </SelectItem>
                  )}
                  {stills.map((asset) => (
                    <SelectItem key={asset.assetId} value={asset.assetId} className="text-xs">
                      {asset.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
          {card.id === 'headless_concept' ? (
            <ConceptPicker
              value={concept}
              onChange={(next) => {
                setConcept(next);
                setConfirming(false);
              }}
            />
          ) : null}
          {card.id === 'music_bed' ? (
            <PresetChips
              label={translateUi('moods_6bae2b46')}
              presets={MUSIC_MOODS.map((mood) => ({
                key: mood.id,
                label: mood.label,
                value: mood.prompt,
              }))}
              current={prompt}
              onPick={setPrompt}
              dataAttribute="data-music-mood"
            />
          ) : null}
          <div className="space-y-1">
            <Label htmlFor="quick-start-prompt" className="text-xs">
              {card.promptLabel ?? uiText('prompt_5c39123')}
              {card.promptRequired ? <span className="text-destructive"> *</span> : null}
            </Label>
            <Textarea
              id="quick-start-prompt"
              value={prompt}
              rows={card.id === 'voiceover' ? 4 : 3}
              placeholder={card.promptPlaceholder}
              className="text-xs"
              onChange={(event) => setPrompt(event.target.value)}
            />
          </div>
          {card.id === 'voiceover' ? (
            <div className="space-y-1.5">
              <Label htmlFor="quick-start-voice" className="text-xs">
                {translateUi('voice_and_delivery_28742da1')}
              </Label>
              <Input
                id="quick-start-voice"
                inputSize="sm"
                value={voice}
                placeholder={translateUi('warm_confident_mexican_spanish_413323a4')}
                className="text-xs"
                onChange={(event) => setVoice(event.target.value)}
              />
              <PresetChips
                label={translateUi('voices_8ead6df9')}
                presets={VOICE_PRESETS.map((preset) => ({
                  key: preset,
                  label: preset,
                  value: preset,
                }))}
                current={voice}
                onPick={setVoice}
                dataAttribute="data-voice-preset"
              />
            </div>
          ) : null}
          {card.id === 'music_bed' ? (
            <>
              <div className="grid grid-cols-[7rem_1fr] items-center gap-2">
                <Label htmlFor="quick-start-length" className="text-xs">
                  {translateUi('length_s_ce044674')}
                </Label>
                <Input
                  id="quick-start-length"
                  type="number"
                  inputSize="sm"
                  min={1}
                  max={600}
                  step={0.5}
                  value={length}
                  placeholder={translateUi('timeline_length_24af9f9b')}
                  className="text-xs"
                  onChange={(event) => setLength(event.target.value)}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="quick-start-duck" className="text-xs">
                  {translateUi('duck_under_speech_ba8ca61b')}
                </Label>
                <Switch id="quick-start-duck" size="sm" checked={duck} onCheckedChange={setDuck} />
              </div>
            </>
          ) : null}
          {card.output === 'audio' ? null : (
            <div className="grid grid-cols-[7rem_1fr] items-center gap-2">
              <Label className="text-xs">{uiText('format_2f34366')}</Label>
              <Select value={format} onValueChange={setFormat}>
                <SelectTrigger
                  size="sm"
                  className="w-full text-xs"
                  aria-label={uiText('format_2f34366')}
                >
                  <SelectValue items={formats} />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(formats).map(([id, label]) => (
                    <SelectItem key={id} value={id} className="text-xs">
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="quick-start-place" className="text-xs">
              {card.placeFrom === 'start'
                ? translateUi('lay_it_under_the_edit_from_0_00_4f4698e3')
                : translateUi('place_at_playhead_value0_551b6f76', {
                    value0: String(formatDuration(studio.playheadSec)),
                  })}
            </Label>
            <Switch id="quick-start-place" size="sm" checked={place} onCheckedChange={setPlace} />
          </div>
          {paid ? (
            <p
              className="flex gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-2xs"
              data-testid="concept-cost"
            >
              <CircleDollarSign className="size-3.5 shrink-0 text-amber-600" />
              {chosenConcept && upperUsd !== null
                ? translateUi('up_to_value0_value1_generated_shots_977d96bf', {
                    value0: String(upperUsd),
                    value1: String(chosenConcept.beats.length),
                    value2: String(upperUsd / chosenConcept.beats.length),
                  })
                : translateUi('a_concept_reel_generates_several_vi_f0fd419f')}
            </p>
          ) : null}
          {error ? <p className="text-2xs text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          {request.ok ? null : (
            <p className="mr-auto self-center text-2xs text-muted-foreground">{request.reason}</p>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>
            {uiText('cancel_19766ed')}
          </Button>
          <Button size="sm" disabled={!request.ok || busy} onClick={start}>
            {busy ? <Spinner className="mr-1 size-3" /> : null}
            {paid
              ? confirming
                ? translateUi('confirm_spend_up_to_value0_aae41634', { value0: String(upperUsd) })
                : translateUi('generate_reel_3a62efd0')
              : uiText('generate_49e49bb')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PresetChips({
  label,
  presets,
  current,
  onPick,
  dataAttribute,
}: {
  label: string;
  presets: { key: string; label: string; value: string }[];
  current: string;
  onPick: (value: string) => void;
  dataAttribute: 'data-music-mood' | 'data-voice-preset';
}): React.ReactNode {
  const registryText = useStudioMetadata();

  return (
    <fieldset className="flex flex-wrap gap-1" aria-label={label}>
      {presets.map((preset) => (
        <Button
          key={preset.key}
          type="button"
          size="xs"
          variant={current === preset.value ? 'secondary' : 'outline'}
          aria-pressed={current === preset.value}
          className="text-2xs"
          {...{ [dataAttribute]: preset.key }}
          onClick={() => onPick(preset.value)}
        >
          {registryText(preset.label)}
        </Button>
      ))}
    </fieldset>
  );
}

/** The headless concept catalog: what each reel is, and when it is the right one. */
function ConceptPicker({
  value,
  onChange,
}: {
  value: HeadlessGrammar | undefined;
  onChange: (value: HeadlessGrammar) => void;
}): React.ReactNode {
  const translateUi = useUiTranslations('studio');

  return (
    <div className="space-y-1">
      <Label className="text-xs">
        {translateUi('concept_54287be8')}
        <span className="text-destructive"> *</span>
      </Label>
      <RadioGroup
        aria-label={translateUi('concept_54287be8')}
        value={value ?? null}
        onValueChange={(next) => onChange(next as HeadlessGrammar)}
        className="max-h-72 gap-1.5 overflow-y-auto pr-1"
        data-testid="concept-catalog"
      >
        {HEADLESS_CONCEPTS.map((concept) => (
          <Label
            key={concept.id}
            data-concept={concept.id}
            className="flex cursor-pointer items-start gap-2 rounded-md border border-border/60 p-2 font-normal has-data-checked:border-primary/60 has-data-checked:bg-primary/5"
          >
            <RadioGroupItem value={concept.id} className="mt-0.5" />
            <span className="min-w-0 space-y-0.5">
              <span className="flex items-baseline justify-between gap-2 text-xs font-medium">
                {concept.label}
                <span className="text-3xs font-normal text-muted-foreground">
                  {conceptLengthRule(concept)}
                </span>
              </span>
              <span className="block text-2xs text-muted-foreground">{concept.summary}</span>
              <span className="block text-2xs">
                <span className="font-medium">{translateUi('when_4bff21fc')} </span>
                {concept.whenToUse}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}

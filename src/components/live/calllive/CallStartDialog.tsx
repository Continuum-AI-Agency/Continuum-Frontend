'use client';

// «Escuchar llamada» (screens 1b and 11): the call's name, the call's tab (Chrome's own picker,
// «Cambiar» opens it again) and the microphone, each with its level; where the cards go — a board
// kept from an earlier call first, marked «Conservado» and read again on start, then the board
// open now, then a new «En vivo · …» board —, the one-line amber reminder to tell everyone, and
// when a kept board is chosen, «Lo que quedó la vez pasada» with each thing's state in Ejecutar.

import type { CallBoardsResponse, CallLeftover } from '@continuum/contracts';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  CircleAlert,
  Info,
  LayoutGrid,
  Megaphone,
  Mic,
  Radio,
  RefreshCw,
  Video,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { CALL_PRIMARY } from './CallCards';
import { LevelBars } from './CallBanner';
import {
  type CallMic,
  type CallTab,
  type LevelMeter,
  levelMeter,
  listMics,
  type MicDevice,
  openMic,
  pickCallTab,
  stopStream,
} from './capture';
import { type CallLiveCopy, callDayOf } from './copy';
import type { StartInput } from './session';

export type CallDestination =
  | { kind: 'new' }
  | { kind: 'open'; canvasId: string; name: string }
  | { kind: 'kept'; canvasId: string };

export type CallStartDevices = {
  pickTab: () => Promise<CallTab | null>;
  openMic: (deviceId?: string) => Promise<CallMic | null>;
  listMics: () => Promise<MicDevice[]>;
  meter: (track: MediaStreamTrack | null) => LevelMeter;
};

const REAL_DEVICES: CallStartDevices = {
  pickTab: () => pickCallTab(),
  openMic: (deviceId) => openMic(deviceId),
  listMics: () => listMics(),
  meter: levelMeter,
};

export type CallStartDialogProps = {
  copy: CallLiveCopy;
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The boards kept from earlier calls (newest first). */
  boards: CallBoardsResponse['boards'];
  /** The board open on the page (a saved canvas), offered as «El tablero abierto». */
  openBoard: { canvasId: string; name: string } | null;
  /** «Lo que quedó la vez pasada» of a kept board (its view's leftover); null while it loads. */
  leftoverOf(canvasId: string): CallLeftover[] | null;
  /** Told which kept board is chosen, so its «Lo que quedó» can be read. */
  onKeptChosen?(canvasId: string | null): void;
  /** Whether this browser transcribes at all (Chrome or Edge on a computer). */
  transcribes: boolean;
  problem: string | null;
  starting: boolean;
  onStart(input: Omit<StartInput, 'brandId' | 'locale' | 'lang'>): void;
  devices?: CallStartDevices;
  /** A tab and microphone already chosen (the dev harness's screenshots). */
  initial?: { tab?: CallTab | null; mic?: CallMic | null; mics?: MicDevice[] };
};

const SECTION_LABEL = 'text-[13px] font-semibold text-[var(--live-ink)]';
const STEP_NUMBER =
  'inline-flex size-4 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--live-primary)_12%,transparent)] text-[10px] font-semibold text-[var(--live-primary)]';
const ROW = 'flex min-h-12 items-center gap-3 rounded-[var(--live-radius-md)] border border-[var(--live-line)] bg-[var(--live-surface)] px-3 py-2.5';

function useLevel(meterOf: CallStartDevices['meter'], track: MediaStreamTrack | null): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!track) {
      setLevel(0);
      return;
    }
    const meter = meterOf(track);
    const timer = setInterval(() => setLevel(meter.level()), 250);
    return () => {
      clearInterval(timer);
      meter.stop();
    };
  }, [meterOf, track]);
  return level;
}

const LEFT_DOT: Record<CallLeftover['state'], string> = {
  done: 'bg-[var(--live-good)]',
  in_progress: 'bg-[var(--live-primary)]',
  not_yet: 'bg-[var(--live-ink-faint)]',
  none: 'bg-[var(--live-ink-faint)]',
};
const LEFT_CHIP: Record<CallLeftover['state'], string> = {
  done: 'bg-[color-mix(in_oklab,var(--live-good)_14%,transparent)] text-[var(--live-good-ink)]',
  in_progress: 'bg-[color-mix(in_oklab,var(--live-primary)_10%,transparent)] text-[var(--live-primary)]',
  not_yet: 'bg-[var(--live-sunken)] text-[var(--live-ink-muted)]',
  none: 'bg-[var(--live-sunken)] text-[var(--live-ink-muted)]',
};

export function LeftoverChip({ state, copy, short = false }: { state: CallLeftover['state']; copy: CallLiveCopy; short?: boolean }) {
  return (
    <span
      className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium', LEFT_CHIP[state])}
      data-testid="call-leftover-state"
      data-state={state}
    >
      <span aria-hidden="true" className={cn('size-1.5 rounded-full', LEFT_DOT[state])} />
      {short ? copy.leftoverShort[state] : copy.leftoverState[state]}
    </span>
  );
}

export function leftoverLine(item: CallLeftover, copy: CallLiveCopy): string {
  const parts: string[] = [];
  if (item.kind === 'decision') parts.push(copy.leftoverDecision);
  if (item.kind === 'task' && item.owner) parts.push(copy.leftoverTask(item.owner.name, item.owner.side === 'client'));
  if (item.kind === 'platform') parts.push(copy.leftoverPlatform);
  return parts.join(' · ');
}

export function LeftoverList({ items, copy }: { items: readonly CallLeftover[]; copy: CallLiveCopy }) {
  return (
    <ul className="flex flex-col divide-y divide-[var(--live-line-soft)] rounded-[var(--live-radius-lg)] border border-[var(--live-line)] bg-[var(--live-surface)]">
      {items.map((item, index) => (
        <li className="grid grid-cols-[96px_1fr] gap-3 px-3 py-3" data-testid="call-leftover" key={`${item.title}-${index}`}>
          <span>
            <LeftoverChip state={item.state} copy={copy} />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold text-[var(--live-ink)]">{item.title}</span>
            <span className="text-[12px] text-[var(--live-ink-muted)]">
              {leftoverLine(item, copy)}
              {item.overdue && item.dueAt ? (
                <>
                  {' · '}
                  <span className="font-medium text-[var(--live-chrome-warn)]">
                    {copy.overdue(callDayOf(item.dueAt, copy.locale))}
                  </span>
                </>
              ) : null}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function leftoverCounts(items: readonly CallLeftover[]) {
  return {
    done: items.filter((item) => item.state === 'done').length,
    in_progress: items.filter((item) => item.state === 'in_progress').length,
    not_yet: items.filter((item) => item.state === 'not_yet').length,
  };
}

export function LeftoverCounts({ items, copy }: { items: readonly CallLeftover[]; copy: CallLiveCopy }) {
  const counts = leftoverCounts(items);
  return (
    <span className="flex flex-wrap gap-1.5">
      {(['done', 'in_progress', 'not_yet'] as const)
        .filter((state) => counts[state] > 0)
        .map((state) => (
          <span
            className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium', LEFT_CHIP[state])}
            key={state}
          >
            <span aria-hidden="true" className={cn('size-1.5 rounded-full', LEFT_DOT[state])} />
            {copy.leftoverCounts[state].replace('#', String(counts[state]))}
          </span>
        ))}
    </span>
  );
}

function sameDestination(a: CallDestination, b: CallDestination): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind === 'new' || ('canvasId' in a && 'canvasId' in b && a.canvasId === b.canvasId);
}

export function CallStartDialog(props: CallStartDialogProps) {
  const { copy, boards, openBoard } = props;
  const devices = props.devices ?? REAL_DEVICES;
  const nameId = useId();
  const [title, setTitle] = useState('');
  const [tab, setTab] = useState<CallTab | null>(props.initial?.tab ?? null);
  const [mic, setMic] = useState<CallMic | null>(props.initial?.mic ?? null);
  const [mics, setMics] = useState<MicDevice[]>(props.initial?.mics ?? []);
  const handedOver = useRef(false);
  const choices = useMemo<CallDestination[]>(() => {
    const kept = boards.map((board) => ({ kind: 'kept', canvasId: board.canvasId }) as const);
    const open =
      openBoard && !boards.some((board) => board.canvasId === openBoard.canvasId)
        ? [{ kind: 'open', canvasId: openBoard.canvasId, name: openBoard.name } as const]
        : [];
    return [...kept, ...open, { kind: 'new' } as const];
  }, [boards, openBoard]);
  const [where, setWhere] = useState<CallDestination>(choices[0] ?? { kind: 'new' });
  useEffect(() => {
    if (!choices.some((choice) => sameDestination(choice, where))) setWhere(choices[0] ?? { kind: 'new' });
  }, [choices, where]);

  const keptId = where.kind === 'kept' ? where.canvasId : null;
  const { onKeptChosen } = props;
  useEffect(() => onKeptChosen?.(keptId), [keptId, onKeptChosen]);

  const tabLevel = useLevel(devices.meter, tab?.track ?? null);
  const micLevel = useLevel(devices.meter, mic?.track ?? null);

  // The microphone opens with the dialog (its level shows it hears you); its list needs that
  // permission to carry names.
  useEffect(() => {
    if (!props.open || mic || props.initial?.mic) return;
    let live = true;
    void devices.openMic().then(async (opened) => {
      if (!live) {
        stopStream(opened?.stream);
        return;
      }
      setMic(opened);
      setMics(await devices.listMics());
    });
    return () => {
      live = false;
    };
  }, [props.open, mic, devices, props.initial?.mic]);

  // Closing without starting lets go of the tab and the microphone.
  useEffect(() => {
    if (props.open) {
      handedOver.current = false;
      return;
    }
    if (!handedOver.current) {
      if (!props.initial?.tab) stopStream(tab?.stream);
      if (!props.initial?.mic) stopStream(mic?.stream);
    }
    setTab(props.initial?.tab ?? null);
    setMic(props.initial?.mic ?? null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the dialog closes.
  }, [props.open]);

  const keptChosen = where.kind === 'kept' ? boards.find((board) => board.canvasId === where.canvasId) : undefined;
  const leftover = keptChosen ? props.leftoverOf(keptChosen.canvasId) : null;
  const wide = keptChosen !== undefined && (leftover?.length ?? 0) > 0;
  const shownTitle = title.trim() || copy.namePlaceholder;

  const chooseTab = async () => {
    const picked = await devices.pickTab();
    if (!picked) return;
    if (tab && tab.stream !== picked.stream) stopStream(tab.stream);
    setTab(picked);
  };
  const chooseMic = async (deviceId: string) => {
    const opened = await devices.openMic(deviceId);
    if (!opened) return;
    if (mic && mic.stream !== opened.stream) stopStream(mic.stream);
    setMic(opened);
  };
  const start = () => {
    handedOver.current = true;
    props.onStart({
      title: shownTitle,
      canvasId: where.kind === 'new' ? null : where.canvasId,
      tab,
      mic,
    });
  };

  const whereLabel = (choice: CallDestination) =>
    choice.kind === 'new'
      ? copy.whereNew(shownTitle)
      : choice.kind === 'open'
        ? copy.whereCurrent(choice.name)
        : (boards.find((board) => board.canvasId === choice.canvasId)?.name ?? '');

  const form = (
    <div className="flex min-w-0 flex-col gap-4 p-5">
      <div className="flex flex-col gap-2">
        <label className={SECTION_LABEL} htmlFor={nameId}>
          {copy.name}
        </label>
        <Input
          id={nameId}
          value={title}
          placeholder={copy.namePlaceholder}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={120}
          data-testid="call-start-name"
          className="h-10"
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className={cn(SECTION_LABEL, 'flex items-center gap-2')}>
          <span className={STEP_NUMBER}>1</span>
          {copy.tabStep}
        </span>
        <div className={ROW} data-testid="call-start-tab">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-[var(--live-radius-sm)] bg-[color-mix(in_oklab,var(--live-good)_14%,transparent)] text-[var(--live-good-ink)]"
          >
            <Video className="size-4" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm text-[var(--live-ink)]">{tab ? tab.label : copy.tabNone}</span>
            {tab ? (
              <span className={cn('text-[11px]', tab.track ? 'text-[var(--live-ink-muted)]' : 'text-[var(--live-chrome-warn)]')}>
                {tab.track ? copy.tabWithSound : copy.tabNoSound}
              </span>
            ) : null}
          </span>
          {tab ? <LevelBars level={tabLevel} quiet={!tab.track} /> : null}
          <Button size="sm" variant="link" onClick={() => void chooseTab()} data-testid="call-start-pick-tab">
            {tab ? copy.tabChange : copy.tabPick}
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className={cn(SECTION_LABEL, 'flex items-center gap-2')}>
          <span className={STEP_NUMBER}>2</span>
          {copy.micStep}
        </span>
        <div className={cn(ROW, 'relative')}>
          <Mic className="size-4 shrink-0 text-[var(--live-good-ink)]" aria-hidden="true" />
          <select
            aria-label={copy.micStep}
            className="min-w-0 flex-1 appearance-none bg-transparent pr-14 text-sm text-[var(--live-ink)] outline-none"
            value={mic?.deviceId ?? ''}
            onChange={(event) => void chooseMic(event.target.value)}
            data-testid="call-start-mic"
          >
            {mic && !mics.some((device) => device.deviceId === mic.deviceId) ? (
              <option value={mic.deviceId}>{mic.label || copy.micDefault}</option>
            ) : null}
            {mics.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || copy.micDefault}
              </option>
            ))}
            {!mic && mics.length === 0 ? <option value="">{copy.micNone}</option> : null}
          </select>
          <span className="pointer-events-none absolute right-3 flex items-center gap-3">
            <LevelBars level={micLevel} quiet={!mic} />
            <ChevronDown className="size-4 text-[var(--live-ink-muted)]" aria-hidden="true" />
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className={SECTION_LABEL}>{copy.where}</span>
        {choices.length > 1 && boards.length > 0 ? (
          <fieldset className="flex flex-col gap-2" aria-label={copy.where}>
            {choices.map((choice) => {
              const kept = choice.kind === 'kept' ? boards.find((board) => board.canvasId === choice.canvasId) : undefined;
              const chosen = sameDestination(choice, where);
              return (
                <label
                  className={cn(
                    'flex cursor-pointer flex-col gap-1 rounded-[var(--live-radius-md)] border px-3 py-3 text-left has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--live-primary)]',
                    chosen
                      ? 'border-[var(--live-primary)] bg-[color-mix(in_oklab,var(--live-primary)_5%,var(--live-surface))]'
                      : 'border-[var(--live-line)] bg-[var(--live-surface)]',
                  )}
                  data-testid="call-start-where"
                  data-kind={choice.kind}
                  key={choice.kind === 'new' ? 'new' : choice.canvasId}
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name={`${nameId}-where`}
                    checked={chosen}
                    onChange={() => setWhere(choice)}
                  />
                  <span className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex size-4 shrink-0 items-center justify-center rounded-full border',
                        chosen ? 'border-[var(--live-primary)]' : 'border-[var(--live-ink-faint)]',
                      )}
                    >
                      {chosen ? <span className="size-2 rounded-full bg-[var(--live-primary)]" /> : null}
                    </span>
                    {choice.kind === 'kept' ? (
                      <Bookmark className="size-4 text-[var(--live-ink-muted)]" aria-hidden="true" />
                    ) : (
                      <LayoutGrid className="size-4 text-[var(--live-ink-muted)]" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--live-ink)]">{whereLabel(choice)}</span>
                    {kept ? (
                      <span className="shrink-0 rounded-full bg-[color-mix(in_oklab,var(--live-primary)_10%,transparent)] px-2 py-0.5 text-[11px] font-medium text-[var(--live-primary)]">
                        {copy.kept}
                      </span>
                    ) : null}
                  </span>
                  {kept ? (
                    <>
                      <span className="pl-[52px] text-[12px] text-[var(--live-ink-muted)]">
                        {copy.keptFrom(
                          callDayOf(kept.lastCallAt ?? kept.keptAt, copy.locale),
                          kept.moduleCount,
                          kept.notes.length,
                        )}
                      </span>
                      <span className="flex items-center gap-1.5 pl-[52px] text-[12px] text-[var(--live-primary)]">
                        <RefreshCw className="size-3" aria-hidden="true" />
                        {copy.keptRereads(kept.moduleCount)}
                      </span>
                    </>
                  ) : null}
                </label>
              );
            })}
          </fieldset>
        ) : (
          <div className={cn(ROW, 'relative')}>
            <LayoutGrid className="size-4 shrink-0 text-[var(--live-ink-muted)]" aria-hidden="true" />
            <select
              aria-label={copy.where}
              className="min-w-0 flex-1 appearance-none truncate bg-transparent pr-6 text-sm text-[var(--live-ink)] outline-none"
              value={where.kind === 'new' ? 'new' : where.canvasId}
              onChange={(event) =>
                setWhere(choices.find((choice) => (choice.kind === 'new' ? 'new' : choice.canvasId) === event.target.value) ?? { kind: 'new' })
              }
              data-testid="call-start-where-select"
            >
              {choices.map((choice) => (
                <option key={choice.kind === 'new' ? 'new' : choice.canvasId} value={choice.kind === 'new' ? 'new' : choice.canvasId}>
                  {whereLabel(choice)}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 size-4 text-[var(--live-ink-muted)]" aria-hidden="true" />
          </div>
        )}
      </div>
      <p className="flex items-center gap-2.5 rounded-[var(--live-radius-md)] bg-[var(--live-chrome-warn-soft)] px-3 py-2.5 text-[13px] font-medium text-[var(--live-chrome-warn)]">
        <Megaphone className="size-4 shrink-0" aria-hidden="true" />
        {copy.warnEveryone}
      </p>
      {props.problem ? (
        <p className="flex items-center gap-2 text-[13px] text-[var(--live-bad-ink)]" role="alert" data-testid="call-start-problem">
          <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
          {props.problem}
        </p>
      ) : null}
    </div>
  );

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        className={cn('gap-0 p-0', wide ? 'sm:max-w-[1020px]' : 'sm:max-w-[560px]')}
        data-testid="call-start-dialog"
        showCloseButton={false}
      >
        <header className="flex flex-col gap-1.5 border-b border-[var(--live-line-soft)] px-5 pt-5 pb-4">
          <DialogTitle className="flex items-center gap-2.5 text-lg font-semibold text-[var(--live-ink)]">
            <Radio className="size-5 text-[var(--live-bad)]" aria-hidden="true" />
            {copy.dialogTitle}
          </DialogTitle>
          <DialogDescription className="text-[13px] text-[var(--live-ink-muted)]">{copy.dialogLead}</DialogDescription>
        </header>
        {wide && leftover && keptChosen ? (
          <div className="grid min-w-0 grid-cols-1 md:grid-cols-[1.25fr_1fr]">
            {form}
            <aside
              className="flex min-w-0 flex-col gap-3 border-[var(--live-line-soft)] bg-[var(--live-sunken)] p-5 max-md:border-t md:border-l"
              data-testid="call-start-leftover"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--live-ink-muted)]">{copy.leftoverTitle}</p>
              <p className="text-[13px] text-[var(--live-ink-muted)]">
                {copy.leftoverLead(callDayOf(keptChosen.lastCallAt ?? keptChosen.keptAt, copy.locale))}
              </p>
              <LeftoverCounts items={leftover} copy={copy} />
              <LeftoverList items={leftover} copy={copy} />
              <p className="flex items-center gap-1.5 text-[12px] text-[var(--live-ink-muted)]">
                <Info className="size-3.5" aria-hidden="true" />
                {copy.leftoverAlsoTop}
              </p>
            </aside>
          </div>
        ) : (
          form
        )}
        <footer className="flex flex-wrap items-center gap-3 border-t border-[var(--live-line-soft)] px-5 py-4">
          <p className="min-w-0 flex-1 text-[12px] text-[var(--live-ink-muted)]">
            {props.transcribes ? copy.onlyChrome : copy.problem.noTranscriber}
          </p>
          <Button variant="ghost" onClick={() => props.onOpenChange(false)} data-testid="call-start-cancel">
            {copy.cancel}
          </Button>
          <Button variant="cta" className={CALL_PRIMARY} onClick={start} disabled={props.starting || !props.transcribes} data-testid="call-start-go">
            <Radio aria-hidden="true" />
            {props.starting ? copy.starting : copy.startListening}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

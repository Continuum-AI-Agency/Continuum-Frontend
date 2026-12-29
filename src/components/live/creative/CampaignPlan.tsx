'use client';

// After "Subir a la campaña": the ads the project's plan created, each with the state the platform
// last gave, and "Activar", a separate approval with its own confirmation because from there the
// campaign's budget is spent. What may be said comes from campaignStateOf (lib/live/projectCampaign):
// an ad is only called on or paused when the plan finished and the platform said so. Approving and
// undoing a plan stay in Ejecutar, which this opens.

import type { LiveProjectAd } from '@continuum/contracts';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Power, Spinner, SquareArrowOutUpRight } from '@/components/icons';
import type { CampaignState } from '@/lib/live/projectCampaign';
import { openExecute } from '../execute/events';
import { EX_LINK, exButton, exStatus, type StatusTone } from '../execute/styles';
import type { CreativeCopy } from './copy';
import type { CreativeFichaCampaign } from './ficha';

const AD_TONE: Record<LiveProjectAd['state'], StatusTone> = {
  paused: 'pend',
  on: 'hecho',
  unverified: 'curso',
};
const BUTTON = 'h-[28px] px-[11px] text-[12px]';
const MUTED = 'm-0 text-[11.5px] leading-[1.45] text-[var(--live-chrome-ink-muted)]';

export function CampaignPlan({
  state,
  destination,
  copy,
  pending,
  disabled,
  failed,
  onTurnOn,
}: {
  state: CampaignState;
  destination: CreativeFichaCampaign | null;
  copy: CreativeCopy;
  /** "Activar" was sent and has not answered. */
  pending: boolean;
  disabled: boolean;
  /** The last "Activar" could not be confirmed. */
  failed: boolean | string;
  onTurnOn?: () => void;
}) {
  const words = copy.campaign;
  const { ads, counts, executionId } = state;
  const allOn = ads.length > 0 && counts.on === ads.length;
  const turning = state.turnOn && words.turnOnStatus(state.turnOn, allOn);
  const adSetName = (id: string) => destination?.adSets.find((set) => set.id === id)?.name;
  return (
    <div className="grid gap-[8px]" data-testid="creative-card-campaign" data-plan={state.phase}>
      <div className="grid gap-[4px]" role="status">
        <p className={MUTED} data-testid="creative-card-campaign-status">
          {words.status(state)}
        </p>
        {turning ? (
          <p className={MUTED} data-testid="creative-card-turn-on-status">
            {turning}
          </p>
        ) : null}
      </div>
      {ads.length ? (
        <ul className="m-0 grid list-none gap-[6px] p-0">
          {ads.map((ad) => (
            <li
              key={ad.adId}
              className="flex min-w-0 items-center gap-[7px] text-[12px]"
              data-testid="creative-card-ad"
              data-state={ad.state}
            >
              <span className={exStatus(AD_TONE[ad.state])}>{words.state[ad.state]}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate" title={ad.name}>
                  {ad.name}
                </span>
                {(destination?.adSets.length ?? 0) > 1 && adSetName(ad.adSetId) ? (
                  <span className="block truncate text-[11px] text-[var(--live-chrome-ink-muted)]">
                    {adSetName(ad.adSetId)}
                  </span>
                ) : null}
              </span>
              <a
                className={EX_LINK}
                href={ad.reviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={words.reviewAd(ad.name)}
              >
                {words.review}
                <SquareArrowOutUpRight aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {failed ? (
        <p
          className="m-0 text-[11.5px] leading-[1.45] text-[var(--live-chrome-bad)]"
          role="alert"
          data-testid="creative-card-turn-on-failed"
        >
          {typeof failed === 'string' ? failed : words.turnOnFailed}
        </p>
      ) : null}
      {state.canTurnOn ? (
        <TurnOn
          copy={copy}
          count={ads.length - counts.on}
          destination={destination}
          pending={pending}
          disabled={disabled || !onTurnOn}
          onConfirm={() => onTurnOn?.()}
        />
      ) : null}
      {executionId ? (
        <button
          type="button"
          className={`${EX_LINK} justify-self-start`}
          onClick={() => openExecute(executionId)}
          data-testid="creative-card-open-plan"
        >
          {state.phase === 'done' ? words.undoPlan : words.openPlan}
        </button>
      ) : null}
    </div>
  );
}

function TurnOn({
  copy,
  count,
  destination,
  pending,
  disabled,
  onConfirm,
}: {
  copy: CreativeCopy;
  /** Ads that are not on yet: the plan turns on every one it created. */
  count: number;
  destination: CreativeFichaCampaign | null;
  pending: boolean;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const words = copy.campaign;
  const titleId = useId();
  const bodyId = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  // The question takes the focus on its safe answer; leaving it hands the focus back.
  useEffect(() => {
    if (open) cancel.current?.focus();
    else if (cancelled.current) trigger.current?.focus();
    cancelled.current = false;
  }, [open]);
  const close = () => {
    cancelled.current = true;
    setOpen(false);
  };

  if (!open)
    return (
      <button
        ref={trigger}
        type="button"
        className={exButton('pri', `${BUTTON} justify-self-start`)}
        onClick={() => setOpen(true)}
        disabled={disabled}
        data-testid="creative-card-turn-on"
      >
        {pending ? <Spinner aria-hidden="true" className="animate-spin" /> : <Power aria-hidden="true" />}
        {words.turnOn}
      </button>
    );
  const replaced = destination?.replaces.length ?? 0;
  return (
    <div
      role="alertdialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      className="grid gap-[7px] rounded-[8px] border border-[var(--live-chrome-line)] px-[10px] py-[9px]"
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      data-testid="creative-card-turn-on-confirm"
    >
      <p id={titleId} className="m-0 text-[12.5px] font-semibold">
        {words.confirmTitle(count)}
      </p>
      <p id={bodyId} className="m-0 text-[12px] leading-[1.45]">
        {words.confirmBody(destination?.name ?? null)}
        {replaced ? ` ${words.confirmReplaces(replaced)}` : null}
      </p>
      <div className="flex flex-wrap gap-[6px]">
        <button
          type="button"
          className={exButton('pri', BUTTON)}
          onClick={() => {
            setOpen(false);
            onConfirm();
          }}
          disabled={disabled}
          data-testid="creative-card-turn-on-yes"
        >
          {words.confirm}
        </button>
        <button
          ref={cancel}
          type="button"
          className={exButton('plain', BUTTON)}
          onClick={close}
          data-testid="creative-card-turn-on-no"
        >
          {words.cancel}
        </button>
      </div>
    </div>
  );
}

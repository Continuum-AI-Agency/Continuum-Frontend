'use client';

// "Generate plan" asks before it hands anything to the agent: which week (never one already
// over), which connected accounts, and the exact dates and times that follows from both, in
// the brand's zone. Confirming only writes the chat brief; the agent proposes and nothing is
// generated until that proposal is approved.

import { PUBLISH_PLATFORM_LABELS } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import {
  buildPlanSlots,
  connectedPlanDestinations,
  firstPlannableWeekStart,
  formatPlanInstant,
  formatPlanWeek,
  initialPlanWeekStart,
  type PlanDestination,
  type PlanPlaceholder,
  type PlanSlot,
  todayInZone,
} from '@/lib/organic/planSlots';
import { usePublishAccountsState } from '@/lib/organic/publishTargets';
import { timezoneLabel } from '@/lib/time/timezoneLabel';
import {
  choosePostingAccounts,
  preferChosenAccounts,
  useStoredAccountScope,
} from '../hooks/useOrganicAccountScope';
import { WeekPicker } from '../primitives/WeekPicker';
import { buildCalendarPlanRequest, MAX_PLAN_PLACEMENTS } from './buildCalendarPlanRequest';
import { useCalendarPlan } from './useCalendarPlan';

const INTEGRATIONS_HREF = '/settings/integrations';

export type CalendarPlanDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brandId: string;
  /** The brand's IANA zone; every date and time here is read in it. */
  timeZone: string;
  /** The day the user is looking at: the focused day, the visible week or the visible month. */
  anchorDayId: string | null;
  /** The Planner's account per platform, ticked where "Publish to" has no usable choice. */
  plannerAccountIds: Partial<Record<string, string>>;
  placeholders: readonly PlanPlaceholder[];
  selectedTrendIds: readonly string[];
  /** The clock, for tests. Read once when the dialog opens. */
  now?: () => number;
};

export function CalendarPlanDialog(props: CalendarPlanDialogProps) {
  // Mounted per open, so the clock, the week and the ticks start fresh every time.
  if (!props.open) return null;
  return <CalendarPlanDialogBody {...props} />;
}

function groupByInstant(slots: readonly PlanSlot[]): PlanSlot[][] {
  const groups = new Map<string, PlanSlot[]>();
  for (const slot of slots) {
    const group = groups.get(slot.scheduledAt);
    if (group) group.push(slot);
    else groups.set(slot.scheduledAt, [slot]);
  }
  return [...groups.values()];
}

function CalendarPlanDialogBody({
  onOpenChange,
  brandId,
  timeZone,
  anchorDayId,
  plannerAccountIds,
  placeholders,
  selectedTrendIds,
  now = Date.now,
}: CalendarPlanDialogProps) {
  const t = useTranslations('organic');
  const locale = useLocale();
  const [nowMs] = React.useState(now);
  const clock = { nowMs, timeZone };
  const todayId = todayInZone(nowMs, timeZone);
  const minWeekStartId = firstPlannableWeekStart(clock);
  const [weekStartId, setWeekStartId] = React.useState(() =>
    initialPlanWeekStart(anchorDayId, clock),
  );

  const { accounts, isLoading, retryAccounts } = usePublishAccountsState(brandId);
  const posting = useStoredAccountScope(brandId)?.postingAccountIds;
  const { destinations, initialSelection, needsReconnect } = React.useMemo(
    () =>
      connectedPlanDestinations(
        accounts,
        preferChosenAccounts(accounts, posting ?? {}, plannerAccountIds),
      ),
    [accounts, posting, plannerAccountIds],
  );
  // null until the person ticks something: until then the initial pick applies, which arrives
  // with the accounts.
  const [ticked, setTicked] = React.useState<string[] | null>(null);
  const chosenIds = ticked ?? initialSelection;
  const chosen = destinations.filter((d) => chosenIds.includes(d.accountId));
  // One account per network, as "Publish to" holds: ticking another replaces it, so every post
  // the plan lists is one the agent is allowed to place.
  const toggle = ({ accountId, platform }: PlanDestination, checked: boolean) => {
    const others = chosen.filter((d) =>
      checked ? d.platform !== platform : d.accountId !== accountId,
    );
    setTicked([...others.map((d) => d.accountId), ...(checked ? [accountId] : [])]);
  };

  const plan = buildPlanSlots({ ...clock, weekStartId, destinations: chosen, placeholders });
  const tooMany = plan.slots.length > MAX_PLAN_PLACEMENTS;
  const zoneName = timezoneLabel(timeZone, locale);
  const weekRange = formatPlanWeek(weekStartId, locale);
  const proposePlan = useCalendarPlan();

  const confirm = () => {
    if (plan.slots.length === 0 || tooMany) return;
    choosePostingAccounts(
      brandId,
      Object.fromEntries(chosen.map((d) => [d.platform, d.accountId])),
      accounts,
    );
    proposePlan(
      buildCalendarPlanRequest({ brandId, weekStartId, slots: plan.slots, selectedTrendIds }),
      {
        timeZone,
        weekLine: t('weekChoice.briefWeek', { range: weekRange, zone: zoneName }),
        accountLabels: Object.fromEntries(destinations.map((d) => [d.accountId, d.label])),
      },
    );
    onOpenChange(false);
  };

  const accountsUnavailable = !isLoading && destinations.length === 0;
  const notes = [
    plan.fromPlaceholders ? t('weekChoice.usingPlaceholders', { count: plan.slots.length }) : null,
    plan.elapsed > 0
      ? plan.fromPlaceholders
        ? t('weekChoice.placeholdersPast', { count: plan.elapsed })
        : t('weekChoice.pastDaysSkipped', { count: plan.elapsed })
      : null,
    plan.unconnected > 0
      ? t('weekChoice.placeholdersUnconnected', { count: plan.unconnected })
      : null,
  ].filter((note): note is string => note !== null);

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl" data-testid="calendar-plan-dialog">
        <DialogHeader>
          <DialogTitle>{t('weekChoice.title')}</DialogTitle>
          <DialogDescription>{t('weekChoice.description')}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
          <section aria-labelledby="plan-week-heading" className="space-y-1.5">
            <h3 id="plan-week-heading" className="text-xs font-medium text-muted-foreground">
              {t('weekChoice.week')}
            </h3>
            <WeekPicker
              weekStartId={weekStartId}
              minWeekStartId={minWeekStartId}
              todayId={todayId}
              onWeekChange={setWeekStartId}
              className="rounded-lg border p-2"
            />
          </section>

          <div className="min-w-0 space-y-5">
            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-xs font-medium text-muted-foreground">
                {t('weekChoice.destinations')}
              </legend>
              {isLoading ? (
                <div className="space-y-2" aria-busy="true">
                  <span className="sr-only">{t('loadingAccounts')}</span>
                  <Skeleton className="h-5 w-48 bg-muted/70" />
                  <Skeleton className="h-5 w-40 bg-muted/70" />
                </div>
              ) : retryAccounts && destinations.length === 0 ? (
                <div role="alert" className="space-y-2 text-sm">
                  <p>{t('weekChoice.accountsError')}</p>
                  <Button type="button" size="sm" variant="outline" onClick={retryAccounts}>
                    {t('retry_942087c')}
                  </Button>
                </div>
              ) : accountsUnavailable ? (
                <div className="space-y-2 text-sm">
                  <p>
                    {needsReconnect.length > 0
                      ? t('weekChoice.reconnectNeeded', {
                          platforms: needsReconnect
                            .map((platform) => PUBLISH_PLATFORM_LABELS[platform])
                            .join(', '),
                        })
                      : t('weekChoice.noDestinations')}
                  </p>
                  <Link
                    href={INTEGRATIONS_HREF}
                    className={buttonVariants({ size: 'sm', variant: 'outline' })}
                  >
                    {needsReconnect.length > 0
                      ? t('weekChoice.reconnect')
                      : t('weekChoice.connect')}
                  </Link>
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {destinations.map((destination) => {
                    const id = `plan-destination-${destination.accountId}`;
                    return (
                      <li key={destination.accountId} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          id={id}
                          checked={chosenIds.includes(destination.accountId)}
                          onCheckedChange={(checked) => toggle(destination, checked === true)}
                        />
                        <label htmlFor={id} className="min-w-0 truncate">
                          {PUBLISH_PLATFORM_LABELS[destination.platform]}{' '}
                          <span className="text-muted-foreground">{destination.label}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>

            <section aria-labelledby="plan-dates-heading" className="space-y-1.5">
              <h3 id="plan-dates-heading" className="text-xs font-medium text-muted-foreground">
                {t('weekChoice.dates', { range: weekRange, zone: zoneName })}
              </h3>
              {plan.slots.length > 0 ? (
                <ul className="max-h-56 space-y-1 overflow-y-auto text-sm" data-testid="plan-dates">
                  {groupByInstant(plan.slots).map((group) => (
                    <li key={group[0].scheduledAt} className="flex gap-2">
                      <span className="shrink-0 tabular-nums">
                        {formatPlanInstant(group[0].scheduledAt, locale, timeZone)}
                      </span>
                      <span className="min-w-0 truncate text-muted-foreground">
                        {group.map((slot) => PUBLISH_PLATFORM_LABELS[slot.platform]).join(', ')}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {chosen.length === 0
                    ? t('weekChoice.pickDestination')
                    : t('weekChoice.noTimesLeft')}
                </p>
              )}
              {notes.map((note) => (
                <p key={note} className="text-xs text-muted-foreground">
                  {note}
                </p>
              ))}
              {tooMany ? (
                <p role="alert" className="text-xs text-destructive">
                  {t('weekChoice.tooMany', { max: MAX_PLAN_PLACEMENTS })}
                </p>
              ) : null}
            </section>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('cancel_19766ed')}
          </Button>
          <Button
            type="button"
            data-testid="calendar-plan-confirm"
            disabled={plan.slots.length === 0 || tooMany}
            onClick={confirm}
          >
            {t('weekChoice.confirm', { count: plan.slots.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

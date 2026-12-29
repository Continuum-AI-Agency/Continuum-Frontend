'use client';

/**
 * Runs the one action a failed post offers, from wherever its button sits (card chip, wide card,
 * hover card, preview). Context, because it is a planner-wide modal concern: one reschedule
 * popover, anchored to the card that asked for it.
 *
 *   reconnect, reconnect_facebook, integrations   the integrations page
 *   support                                       the support page
 *   reschedule                                    the popover, then `useRescheduleFailedDraft`
 *   edit, replace_media                           back to draft (unschedule), then the editor
 *   check_account, choose_format                  open the post: the preview carries the flow
 */
import * as React from 'react';
import { useRescheduleFailedDraft } from '@/components/organic/hooks/useRescheduleFailedDraft';
import { useUnscheduleDraft } from '@/components/organic/hooks/useUnscheduleDraft';
import { Popover, PopoverContent } from '@/components/ui/popover';
import type { CalendarDestination } from '@/lib/organic/calendarDestinations';
import {
  type PlannerFailure,
  type PlannerFailureAction,
  suggestRescheduleDay,
} from '@/lib/organic/plannerFailure';
import { todayInZone } from '@/lib/organic/planSlots';
import { useCalendarStore } from '@/lib/organic/store';
import { UNSCHEDULED_DAY_ID } from './calendar-utils';
import { INTEGRATIONS_SETTINGS_HREF } from './DraftReviewChrome';
import { RescheduleFailedPanel } from './RescheduleFailedPanel';

export const FAILURE_ACTION_HREF: Partial<Record<PlannerFailureAction, string>> = {
  reconnect: INTEGRATIONS_SETTINGS_HREF,
  reconnect_facebook: INTEGRATIONS_SETTINGS_HREF,
  integrations: INTEGRATIONS_SETTINGS_HREF,
  support: '/support',
};

type PlannerFailureActionsValue = {
  run: (draft: CalendarDestination, failure: PlannerFailure, anchor: Element | null) => void;
  /** Platforms whose expired connection has a banner above the calendar. */
  bannerPlatforms: ReadonlySet<string>;
};

const PlannerFailureActionsContext = React.createContext<PlannerFailureActionsValue | null>(null);

export function usePlannerFailureActions(): PlannerFailureActionsValue | null {
  return React.useContext(PlannerFailureActionsContext);
}

type RescheduleTarget = {
  draft: CalendarDestination;
  failure: PlannerFailure;
  anchor: Element | null;
  dayId: string | null;
};

const dayOfDraft = (draftId: string): string | null => {
  const day = useCalendarStore
    .getState()
    .days.find((item) => item.slots.some((slot) => slot.id === draftId));
  return day && day.id !== UNSCHEDULED_DAY_ID ? day.id : null;
};

export function PlannerFailureActionsProvider({
  children,
  onSelectDraft,
  onEditDraft,
  bannerPlatforms,
  navigate = (href) => window.location.assign(href),
}: {
  children: React.ReactNode;
  onSelectDraft: (id: string, platform?: string) => void;
  onEditDraft: (id: string) => void;
  bannerPlatforms: ReadonlySet<string>;
  /** Page navigation; injectable for tests. */
  navigate?: (href: string) => void;
}) {
  const [target, setTarget] = React.useState<RescheduleTarget | null>(null);
  const { unschedule } = useUnscheduleDraft();
  const { reschedule, isRescheduling } = useRescheduleFailedDraft();
  const timeZone = useCalendarStore((state) => state.accountContext.timeZone ?? null);

  const run = React.useCallback(
    (draft: CalendarDestination, failure: PlannerFailure, anchor: Element | null) => {
      const action = failure.action;
      if (!action) return;
      const href = FAILURE_ACTION_HREF[action];
      if (href) {
        navigate(href);
        return;
      }
      if (action === 'reschedule') {
        setTarget({ draft, failure, anchor, dayId: dayOfDraft(draft.id) });
        return;
      }
      onSelectDraft(draft.id, draft.platforms[0]);
      if (action === 'edit' || action === 'replace_media') {
        const card = draft.sourceCard ?? draft;
        // A failed row takes no edit: it goes back to draft first, keeping its content.
        void (card.status === 'failed' ? unschedule(card) : Promise.resolve(true)).then((ok) => {
          if (ok) onEditDraft(draft.id);
        });
      }
    },
    [navigate, onEditDraft, onSelectDraft, unschedule],
  );

  const value = React.useMemo(() => ({ run, bannerPlatforms }), [run, bannerPlatforms]);
  const todayDayId = todayInZone(Date.now(), timeZone);

  return (
    <PlannerFailureActionsContext.Provider value={value}>
      {children}
      <Popover
        open={target !== null}
        onOpenChange={(open) => {
          if (!open && !isRescheduling) setTarget(null);
        }}
      >
        {target ? (
          <PopoverContent anchor={target.anchor} side="right" align="start" className="w-auto p-3">
            <RescheduleFailedPanel
              title={target.draft.title}
              failure={target.failure}
              todayDayId={todayDayId}
              suggestedDayId={suggestRescheduleDay(todayDayId, target.dayId)}
              timeLabel={target.draft.timeLabel}
              busy={isRescheduling}
              onCancel={() => setTarget(null)}
              onConfirm={(dayId, timeLabel, whenLabel) => {
                const card = target.draft.sourceCard ?? target.draft;
                void reschedule(card, dayId, timeLabel, whenLabel).then((ok) => {
                  if (ok) setTarget(null);
                });
              }}
            />
          </PopoverContent>
        ) : null}
      </Popover>
    </PlannerFailureActionsContext.Provider>
  );
}

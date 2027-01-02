'use client';

// The one bell in the app's top bar, over two feeds: work in flight right now, and the recipient's
// durable notifications — Scout's alerts among them (the Backend writes them as bell
// notifications). Drawn with the Live top bars' measured icon button and count.

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Bell, Spinner } from '@/components/icons';
import { TOPBAR_COUNT_DOT, topbarIconButton } from '@/components/live/header/topbarStyles';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { onBellOpenRequest, publishBellCount } from './bellBridge';
import { NotificationsPanel } from './NotificationsPanel';
import { useInFlightJobs } from './useInFlightJobs';
import { useNotifications } from './useNotifications';

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const { notifications, unreadCount, loading, markAllRead, markRead } = useNotifications();
  const { activeBrandId } = useActiveBrandContext();
  const inFlight = useInFlightJobs(activeBrandId || null, open);
  useEffect(() => {
    publishBellCount(unreadCount);
  }, [unreadCount]);
  useEffect(() => {
    const stop = onBellOpenRequest(() => setOpen(true));
    return () => {
      stop();
      publishBellCount(0);
    };
  }, []);

  return (
    <NotificationsBellView
      open={open}
      onOpenChange={setOpen}
      unreadCount={unreadCount}
      running={inFlight.runningCount}
    >
      <NotificationsPanel
        inFlight={inFlight}
        notifications={notifications}
        unreadCount={unreadCount}
        loading={loading}
        onMarkAllRead={() => void markAllRead()}
        onMarkRead={(notificationId) => void markRead(notificationId)}
        onNavigate={() => setOpen(false)}
      />
    </NotificationsBellView>
  );
}

/** The bell and its popover, drawn from what the feeds say (the dev top-bar harness draws it too). */
export function NotificationsBellView({
  open,
  onOpenChange,
  unreadCount,
  running,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unreadCount: number;
  running: number;
  children: ReactNode;
}) {
  const t = useTranslations('common');
  const trigger = useRef<HTMLButtonElement>(null);
  // A phone's Live bar hides the bell (its «…» opens it): the panel then hangs from the bar.
  const anchor = () => {
    const button = trigger.current;
    if (!button || button.getClientRects().length > 0) return button;
    return button.closest('header');
  };
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        ref={trigger}
        data-testid="notifications-trigger"
        className={topbarIconButton(false, 'self-center')}
        aria-label={
          running > 0
            ? t('notificationsInFlight', { running, unread: unreadCount })
            : unreadCount > 0
              ? t('notificationsUnread', { count: unreadCount })
              : t('notificationsTitle')
        }
      >
        {/* Work in flight replaces the bell outright: a spinner is the one thing that reads as
            "still happening" without a number to interpret. */}
        {running > 0 ? (
          <Spinner className="animate-spin text-amber-500" aria-hidden="true" />
        ) : (
          <Bell aria-hidden="true" />
        )}
        {unreadCount > 0 ? (
          <span className={TOPBAR_COUNT_DOT} data-testid="notifications-count">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" anchor={anchor} className="w-80 p-2">
        {children}
      </PopoverContent>
    </Popover>
  );
}

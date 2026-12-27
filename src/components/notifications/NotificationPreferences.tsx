'use client';

import { useTranslations } from 'next-intl';
import { useUiErrorMessage } from '@/i18n/errors';

// Kind × channel × frequency. A cell nobody has touched shows the default
// (DEFAULT_NOTIFICATION_FREQUENCY) — that is what the DB resolves for a missing row,
// so what this grid shows is what the delivery worker will do. Each change saves on
// its own, so a half-edited grid is never a half-saved one.

import {
  DEFAULT_NOTIFICATION_FREQUENCY,
  type NotificationChannel,
  type NotificationFrequency,
  type NotificationPreference,
} from '@continuum/contracts';
import { useEffect, useState } from 'react';
import { BellRing, Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/components/ui/toast-imperative';
import { subscribeThisBrowser } from '@/lib/notifications/pushSubscribe';
import { trackSettingsChange } from '@/lib/settings/telemetry';
import { cn } from '@/lib/utils';

const getKINDS = (
  tUi: ReturnType<typeof useTranslations<'common'>>,
): { kind: string; label: string }[] => [
  { kind: 'asset_assigned', label: tUi('m_5db35296ea') },
  { kind: 'review_request', label: tUi('m_86a9586cc4') },
  { kind: 'review_reminder', label: tUi('m_b022181b6d') },
  { kind: 'review_escalation', label: tUi('m_19d4b60f74') },
  { kind: 'review_status_change', label: tUi('m_4f623e1c45') },
  { kind: 'comment_mention', label: tUi('m_1cdcaa02df') },
  { kind: 'comment_reply', label: tUi('m_66628888b1') },
  { kind: 'prepayment_claimed', label: tUi('pre_payment_claimed_02fbdd6') },
];

const getCHANNELS = (
  tUi: ReturnType<typeof useTranslations<'common'>>,
): { channel: NotificationChannel; label: string }[] => [
  { channel: 'in_app', label: tUi('m_11478953f5') },
  { channel: 'email', label: tUi('m_84add5b295') },
  { channel: 'slack', label: tUi('m_430b38bf6d') },
  { channel: 'web_push', label: tUi('m_8f7f57b519') },
];

const getFREQUENCY_LABEL = (
  tUi: ReturnType<typeof useTranslations<'common'>>,
): Record<NotificationFrequency, string> => ({
  immediate: tUi('m_21b60a9549'),
  hourly: tUi('m_41cf4a8943'),
  daily: tUi('m_b0a92efc30'),
  never: tUi('m_e3de5ab0ca'),
});

type Grid = Map<string, NotificationFrequency>;
const cellKey = (kind: string, channel: NotificationChannel) => `${kind}:${channel}`;

export function NotificationPreferences() {
  const getUiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('common');
  const FREQUENCY_LABEL = getFREQUENCY_LABEL(tUi);

  const CHANNELS = getCHANNELS(tUi);

  const KINDS = getKINDS(tUi);

  const [grid, setGrid] = useState<Grid | null>(null);

  useEffect(() => {
    fetch('/api/notifications/preferences')
      .then(async (response) => {
        if (!response.ok) throw new Error(`Loading preferences failed (${response.status})`);
        const body = (await response.json()) as { preferences: NotificationPreference[] };
        setGrid(
          new Map(body.preferences.map((row) => [cellKey(row.kind, row.channel), row.frequency])),
        );
      })
      .catch((error: unknown) => {
        setGrid(new Map());
        toast.error(getUiErrorMessage(error as Error));
      });
  }, []);

  const save = async (
    kind: string,
    channel: NotificationChannel,
    frequency: NotificationFrequency,
  ) => {
    const key = cellKey(kind, channel);
    const previous = grid?.get(key);
    setGrid((current) => new Map(current ?? []).set(key, frequency));
    const response = await fetch('/api/notifications/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferences: [{ kind, channel, frequency }] }),
    });
    if (!response.ok) {
      setGrid((current) => {
        const next = new Map(current ?? []);
        if (previous) next.set(key, previous);
        else next.delete(key);
        return next;
      });
      toast.error(tUi('m_672128c9fc'));
      return;
    }
    trackSettingsChange('notification_preference_changed', { kind, channel, frequency });
  };

  if (!grid) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner className="size-4 animate-spin" />
        {tUi('m_e41958acfe')}
      </div>
    );
  }

  const frequencySelect = (
    row: (typeof KINDS)[number],
    column: (typeof CHANNELS)[number],
    triggerClassName: string,
  ) => {
    const value =
      grid.get(cellKey(row.kind, column.channel)) ?? DEFAULT_NOTIFICATION_FREQUENCY[column.channel];
    return (
      <Select
        value={value}
        onValueChange={(next) => void save(row.kind, column.channel, next as NotificationFrequency)}
      >
        <SelectTrigger
          size="sm"
          className={cn('h-8 text-xs', triggerClassName)}
          aria-label={tUi('m_063bf82872', {
            v0: String(row.label),
            v1: String(column.label),
          })}
        >
          <SelectValue items={FREQUENCY_LABEL} />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(FREQUENCY_LABEL) as NotificationFrequency[]).map((frequency) => (
            <SelectItem key={frequency} value={frequency} className="text-xs">
              {FREQUENCY_LABEL[frequency]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  };

  // A narrow card stacks each update over its channels; the matrix needs about 40rem.
  return (
    <div className="space-y-6">
      <ul className="space-y-4 @[40rem]/settings-section:hidden">
        {KINDS.map((row) => (
          <li key={row.kind} className="space-y-2">
            <p className="text-xs font-medium">{row.label}</p>
            <div className="grid grid-cols-2 gap-2">
              {CHANNELS.map((column) => (
                <div key={column.channel} className="space-y-1">
                  <p className="text-2xs text-muted-foreground">{column.label}</p>
                  {frequencySelect(row, column, 'w-full')}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden @[40rem]/settings-section:block">
        <Table className="min-w-[640px]">
          <TableHeader>
            <TableRow>
              <TableHead className="text-xs">{tUi('m_fb91e24fa5')}</TableHead>
              {CHANNELS.map((column) => (
                <TableHead key={column.channel} className="text-xs">
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {KINDS.map((row) => (
              <TableRow key={row.kind}>
                <TableCell className="text-xs font-medium">{row.label}</TableCell>
                {CHANNELS.map((column) => (
                  <TableCell key={column.channel}>{frequencySelect(row, column, 'w-36')}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">{tUi('m_ef2bf56c6c')}</p>
      <PushOnThisBrowser />
    </div>
  );
}

// Push needs a service worker and the VAPID public key the Backend signs with. A deployment
// with no key has no push at all, so the row is left out; a browser without service workers
// is told so instead of offering a button that silently fails.
function PushOnThisBrowser() {
  const getUiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('common');

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const supported =
    typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;
  const [state, setState] = useState<'idle' | 'working' | 'on'>('idle');

  useEffect(() => {
    if (!supported) return;
    navigator.serviceWorker
      .getRegistration('/push-sw.js')
      .then((registration) => registration?.pushManager.getSubscription())
      .then((subscription) => {
        if (subscription) setState('on');
      })
      .catch(() => undefined);
  }, [supported]);

  const enable = async () => {
    if (!publicKey) return;
    setState('working');
    try {
      await subscribeThisBrowser({
        publicKey,
        requestPermission: () => Notification.requestPermission(),
        serviceWorker: navigator.serviceWorker,
        fetch: (input, init) => fetch(input, init),
      });
      setState('on');
      toast.success(tUi('m_4d3fa746ef'));
    } catch (error) {
      setState('idle');
      toast.error(getUiErrorMessage(error as Error));
    }
  };

  if (!publicKey) return null;

  return (
    <Item variant="outline" size="sm">
      <ItemContent>
        <ItemTitle>{tUi('m_ec73d164ea')}</ItemTitle>
        <ItemDescription className="text-xs">
          {!supported
            ? tUi('m_612e6c577c')
            : state === 'on'
              ? tUi('m_fe517537ae')
              : tUi('m_e016f292f1')}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!supported || state !== 'idle'}
          onClick={() => void enable()}
        >
          {state === 'working' ? (
            <Spinner className="size-3.5 animate-spin" />
          ) : (
            <BellRing className="size-3.5" />
          )}
          {state === 'on' ? tUi('m_e70a874e14') : tUi('m_e96e05ed3d')}
        </Button>
      </ItemActions>
    </Item>
  );
}
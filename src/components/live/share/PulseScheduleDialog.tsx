'use client';

// F39 — "Un Canvas fijado se puede convertir en el reporte periódico por email."
//
// Reads and sets THIS canvas's pulse (the Backend's /api/live/canvases/:id/pulse): on each send
// the Backend freezes the canvas's client view and emails its reading sentences with the snapshot
// link. Only a fixed canvas (saved and locked) takes one, and only an operator, admin or owner
// sets it (the Backend decides; the dialog says so when it refuses).

import type { LiveCanvas, LiveCanvasPulseCadence } from '@continuum/contracts';
import { liveCanvasIsFixed } from '@continuum/contracts';
import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useCancelCanvasPulse, useCanvasPulse, useSetCanvasPulse } from './api';
import { formatWhen, useShareCopy, useShareLocale } from './copy';
import { backendCode } from './ShareDialog';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const DAYS_OF_MONTH = Array.from({ length: 28 }, (_, day) => day + 1);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The external recipients typed as a comma list: trimmed, valid, unique, at most 20. */
export function parseEmails(text: string): { emails: string[]; invalid: string[] } {
  const parts = text
    .split(/[,;\s]+/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  const emails = [...new Set(parts.filter((part) => EMAIL.test(part)))].slice(0, 20);
  return { emails, invalid: parts.filter((part) => !EMAIL.test(part)) };
}

export type PulseScheduleDialogProps = {
  brandId: string;
  canvas: LiveCanvas;
  /** The signed-in person, offered as a recipient. */
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function PulseScheduleDialog({
  brandId,
  canvas,
  userId,
  open,
  onOpenChange,
}: PulseScheduleDialogProps) {
  const copy = useShareCopy();
  const locale = useShareLocale();
  const ids = { hour: useId(), day: useId(), zone: useId(), emails: useId(), me: useId() };
  const fixed = liveCanvasIsFixed(canvas);
  const current = useCanvasPulse(brandId, canvas.id, open);
  const save = useSetCanvasPulse(brandId, canvas.id);
  const cancel = useCancelCanvasPulse(brandId, canvas.id);
  const [cadence, setCadence] = useState<LiveCanvasPulseCadence>('weekly');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [hour, setHour] = useState(9);
  const [timezone, setTimezone] = useState('America/Mexico_City');
  const [emails, setEmails] = useState('');
  const [includeMe, setIncludeMe] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const schedule = current.data?.schedule ?? null;
  // Opening the dialog clears the last message; a saved schedule landing must not (it would wipe
  // "saved" the moment the answer arrives).
  useEffect(() => {
    if (open) setMessage(null);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    if (typeof Intl !== 'undefined' && !schedule) {
      setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Mexico_City');
    }
    if (!schedule) return;
    setCadence(schedule.cadence);
    if (schedule.dayOfWeek !== null) setDayOfWeek(schedule.dayOfWeek);
    if (schedule.dayOfMonth !== null) setDayOfMonth(schedule.dayOfMonth);
    setHour(schedule.hour);
    setTimezone(schedule.timezone);
    setEmails(schedule.recipients.externalEmails.join(', '));
    setIncludeMe(schedule.recipients.memberUserIds.includes(userId));
  }, [open, schedule, userId]);

  const parsed = parseEmails(emails);
  const memberUserIds = includeMe
    ? [...new Set([...(schedule?.recipients.memberUserIds ?? []), userId])]
    : (schedule?.recipients.memberUserIds ?? []).filter((id) => id !== userId);
  const canManage = current.data?.canManageSchedule ?? true;
  const failed = (err: unknown) =>
    setMessage(backendCode(err) === 'read_only' ? copy.pulseForbidden : copy.pulseFailed);

  const submit = () => {
    setMessage(null);
    save.mutate(
      {
        cadence,
        dayOfWeek: cadence === 'monthly' ? null : dayOfWeek,
        dayOfMonth: cadence === 'monthly' ? dayOfMonth : null,
        hour,
        timezone,
        recipients: { memberUserIds, externalEmails: parsed.emails },
      },
      { onSuccess: () => setMessage(copy.pulseSaved), onError: failed },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="live-pulse-dialog">
        <DialogHeader>
          <DialogTitle>{copy.pulseTitle}</DialogTitle>
          <DialogDescription>
            {canvas.name} — {copy.pulseDescription}
          </DialogDescription>
        </DialogHeader>

        <p className="text-xs text-muted-foreground" data-testid="live-pulse-current">
          {schedule?.enabled
            ? copy.pulseCurrent(formatWhen(schedule.nextRunAt, locale))
            : copy.pulseNone}
        </p>
        {!fixed ? (
          <p
            className="rounded-md bg-muted/60 px-3 py-2 text-xs"
            role="note"
            data-testid="live-pulse-not-fixed"
          >
            {copy.pulseNotFixed}
          </p>
        ) : null}
        {!canManage ? <p className="text-xs text-muted-foreground">{copy.pulseForbidden}</p> : null}

        <fieldset className="grid grid-cols-2 gap-3" disabled={!fixed || !canManage}>
          <div className="col-span-2 flex flex-col gap-1.5">
            <span className="text-xs font-medium">{copy.pulseCadence}</span>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              aria-label={copy.pulseCadence}
              value={cadence}
              onValueChange={(value) => {
                const next: string = value;
                if (next === 'weekly' || next === 'biweekly' || next === 'monthly')
                  setCadence(next);
              }}
            >
              <ToggleGroupItem value="weekly">{copy.pulseWeekly}</ToggleGroupItem>
              <ToggleGroupItem value="biweekly">{copy.pulseBiweekly}</ToggleGroupItem>
              <ToggleGroupItem value="monthly">{copy.pulseMonthly}</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={ids.day} className="text-xs">
              {cadence === 'monthly' ? copy.pulseDayOfMonth : copy.pulseDay}
            </Label>
            {cadence !== 'monthly' ? (
              <Select
                value={String(dayOfWeek)}
                onValueChange={(value) => setDayOfWeek(Number(value))}
              >
                <SelectTrigger id={ids.day} className="w-full">
                  <SelectValue
                    items={Object.fromEntries(
                      copy.weekdays.map((name, index) => [String(index), name]),
                    )}
                  />
                </SelectTrigger>
                <SelectContent>
                  {copy.weekdays.map((name, index) => (
                    <SelectItem key={name} value={String(index)}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Select
                value={String(dayOfMonth)}
                onValueChange={(value) => setDayOfMonth(Number(value))}
              >
                <SelectTrigger id={ids.day} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DAYS_OF_MONTH.map((day) => (
                    <SelectItem key={day} value={String(day)}>
                      {day}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={ids.hour} className="text-xs">
              {copy.pulseHour}
            </Label>
            <Select value={String(hour)} onValueChange={(value) => setHour(Number(value))}>
              <SelectTrigger id={ids.hour} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOURS.map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {`${String(value).padStart(2, '0')}:00`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2 flex flex-col gap-1.5">
            <Label htmlFor={ids.zone} className="text-xs">
              {copy.pulseTimezone}
            </Label>
            <Input
              id={ids.zone}
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
            />
          </div>
          <div className="col-span-2 flex flex-col gap-1.5">
            <Label htmlFor={ids.emails} className="text-xs">
              {copy.pulseExternal}
            </Label>
            <Input
              id={ids.emails}
              value={emails}
              onChange={(event) => setEmails(event.target.value)}
              placeholder={copy.pulseExternalPlaceholder}
            />
            <p className="text-[11px] text-muted-foreground">{copy.pulseExternalHint}</p>
          </div>
          <div className="col-span-2 flex items-center gap-2">
            <Switch id={ids.me} size="sm" checked={includeMe} onCheckedChange={setIncludeMe} />
            <Label htmlFor={ids.me} className="text-xs font-normal">
              {copy.pulseIncludeMe}
            </Label>
          </div>
        </fieldset>
        {message ? (
          <p className="text-xs" role="status" data-testid="live-pulse-message">
            {message}
          </p>
        ) : null}

        <DialogFooter className="gap-2">
          {schedule?.enabled ? (
            <Button
              variant="outline"
              disabled={!canManage || cancel.isPending}
              onClick={() => cancel.mutate(undefined, { onError: failed })}
            >
              {copy.pulseCancel}
            </Button>
          ) : null}
          <Button
            onClick={submit}
            disabled={
              !fixed ||
              !canManage ||
              save.isPending ||
              (memberUserIds.length === 0 && parsed.emails.length === 0)
            }
            data-testid="live-pulse-save"
          >
            {copy.pulseSave}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

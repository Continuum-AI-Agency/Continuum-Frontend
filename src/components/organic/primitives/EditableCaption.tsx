'use client';

import {
  captionLimits,
  findCaptionViolations,
  type HashtagTiers,
  platformCaptionLength,
  toPublishPlatform,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import { Textarea } from '@/components/ui/textarea';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import { cn } from '@/lib/utils';

// All user-supplied text is HTML-escaped before being inserted into the HTML
// string, so dangerouslySetInnerHTML on the mirror div is XSS-safe.
function buildCaptionMirrorHtml(text: string): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped
    .replace(/@[^\s\n@&]+/g, '<mark class="mention-token">$&</mark>')
    .replace(/\n/g, '<br>');
}

// A textarea whose @mentions are highlighted by a synced mirror layer behind a
// transparent input. Used only while a caption is actively being edited.
export function InlinePreviewTextarea({
  className,
  value,
  onScroll,
  ...props
}: React.ComponentProps<typeof Textarea>) {
  const mirrorRef = React.useRef<HTMLDivElement>(null);
  const mirrorHtml = React.useMemo(() => buildCaptionMirrorHtml(String(value ?? '')), [value]);

  const handleScroll = React.useCallback(
    (e: React.UIEvent<HTMLTextAreaElement>) => {
      if (mirrorRef.current) mirrorRef.current.scrollTop = e.currentTarget.scrollTop;
      onScroll?.(e);
    },
    [onScroll],
  );

  const layoutClass = cn('px-3 py-2', className);

  return (
    <div className="relative">
      <div
        ref={mirrorRef}
        aria-hidden
        className={cn(
          layoutClass,
          'pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words text-transparent',
        )}
        dangerouslySetInnerHTML={{ __html: mirrorHtml }}
      />
      <Textarea
        value={value}
        onScroll={handleScroll}
        {...props}
        className={cn(
          'relative resize-none border-border/60 bg-transparent text-foreground placeholder:text-muted-foreground shadow-none focus-visible:ring-1 focus-visible:ring-ring/40',
          className,
        )}
      />
    </div>
  );
}

// The counter reads the SAME capability block the publisher clamps against, so a caption
// the counter shows as in-bounds is one that publishes whole. They used to be two maps and
// a LinkedIn draft at 2,600 chars counted green while publishing truncated at 2200.
// It counts the caption AS SENT — body plus the hashtags the platform takes — because that is
// what the limit (and the publish gate) is measured against.
export function CaptionCharCount({
  caption,
  platform,
  hashtags,
}: {
  caption: string;
  platform: string;
  hashtags?: HashtagTiers | string[] | null;
}) {
  const uiLocale = useLocale();
  const publishPlatform = toPublishPlatform(platform) ?? 'instagram';
  const limit = captionLimits(publishPlatform).maxLength;
  const len = platformCaptionLength(publishPlatform, caption, hashtags);
  return (
    <div className="mt-1 flex justify-end">
      <span
        className={cn(
          'text-2xs tabular-nums',
          len > limit
            ? 'text-destructive'
            : len > limit * 0.9
              ? 'text-amber-600'
              : 'text-muted-foreground/50',
        )}
      >
        {len.toLocaleString(intlNumberLocale(uiLocale))} /{' '}
        {limit.toLocaleString(intlNumberLocale(uiLocale))}
      </span>
    </div>
  );
}

const quoted = (labels: readonly string[]) => labels.map((label) => `"${label}:"`).join(', ');

/**
 * Says, while the person edits, what the server's caption guard will say on save: a line that
 * starts with a field heading ("TÍTULO:", "CAPTION:") or a production note ("Lámina 2:") would
 * post as written. Same parser as the server, so the two never disagree. The caption is saved as
 * typed either way; this only points at the lines.
 */
export function CaptionGuardNotice({ caption }: { caption: string }) {
  const uiText = useTranslations('organic.captionGuard');
  const violations = React.useMemo(() => findCaptionViolations(caption), [caption]);
  if (violations.length === 0) return null;
  const labelsOf = (kind: (typeof violations)[number]['kind']) => [
    ...new Set(violations.filter((v) => v.kind === kind).map((v) => v.label)),
  ];
  const framing = labelsOf('framing_label');
  const brief = labelsOf('production_brief');
  return (
    <div role="status" className="mt-1 space-y-0.5 text-2xs text-amber-600">
      {framing.length > 0 && <p>{uiText('framing', { labels: quoted(framing) })}</p>}
      {brief.length > 0 && <p>{uiText('brief', { labels: quoted(brief) })}</p>}
    </div>
  );
}

// Read-mode caption: faithful render (mentions highlighted, line breaks kept) so
// what you see is what posts. Visible mirror of the edit layer.
function CaptionReadout({ value }: { value: string }) {
  const html = React.useMemo(() => buildCaptionMirrorHtml(value), [value]);
  return (
    <span
      className="whitespace-pre-wrap break-words [&_.mention-token]:bg-transparent [&_.mention-token]:font-semibold [&_.mention-token]:text-primary"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/**
 * Caption that reads as text in its true position inside the platform frame and
 * turns editable in place on click — no always-on textarea. One caption per
 * draft; the platform mock decides the surrounding chrome (brand name, layout).
 */
export function EditableCaption({
  value,
  onChange,
  platform,
  placeholder: providedPlaceholder,
  className,
  editClassName,
  ariaLabel: providedAriaLabel,
  editable = true,
  editing: controlledEditing,
  onEditingChange,
  displayValue,
  lead,
  readoutClassName,
  hashtags,
}: {
  /** Counted with the caption: the limit is the caption as sent. */
  hashtags?: HashtagTiers | string[] | null;
  value: string;
  onChange: (next: string) => void;
  platform: string;
  placeholder?: string;
  className?: string;
  editClassName?: string;
  ariaLabel?: string;
  // When false the caption is a locked, read-only readout with no edit affordance
  // (the preview's "final look" view mode). Editing is gated behind the pencil.
  editable?: boolean;
  // Controlled open state, for a caller that opens the field from elsewhere (a readiness
  // "Add a caption" jump). Uncontrolled when omitted.
  editing?: boolean;
  onEditingChange?: (next: boolean) => void;
  // What the readout shows when it differs from the editable text: the caption exactly as
  // it will be sent (hashtags appended, cut at the platform limit).
  displayValue?: string;
  /** Text that leads the readout on its first line (a feed caption's account name). */
  lead?: React.ReactNode;
  // Classes for the readout's text box. A line clamp goes HERE: a <button> is never a true
  // inline box, so a clamp on its parent cannot reach the text inside it.
  readoutClassName?: string;
}) {
  const uiText = useTranslations('organic');
  const fieldLabel = providedAriaLabel ?? uiText('captionField');
  const inputLabel = providedAriaLabel ?? uiText('caption_87d296e');
  const placeholder = providedPlaceholder ?? uiText('captionPlaceholder');
  const [uncontrolledEditing, setUncontrolledEditing] = React.useState(false);
  const editing = controlledEditing ?? uncontrolledEditing;
  const setEditing = (next: boolean) => {
    if (controlledEditing === undefined) setUncontrolledEditing(next);
    onEditingChange?.(next);
  };
  const readoutValue = displayValue ?? value;
  // Leaving the field by keyboard unmounts it, which drops focus to <body>: the next Escape
  // then reached nothing, and Tab started over from the top of the page. Focus lands back on
  // the readout that opened the field instead. A click away keeps focus where it went.
  const readoutRef = React.useRef<HTMLButtonElement>(null);
  const refocusReadoutRef = React.useRef(false);
  React.useEffect(() => {
    if (editing || !refocusReadoutRef.current) return;
    refocusReadoutRef.current = false;
    readoutRef.current?.focus();
  }, [editing]);

  // Read-only view mode: faithful text, no click-to-edit button or textarea.
  if (!editable) {
    const hasText = readoutValue.trim().length > 0;
    return (
      <div className={cn('block w-full px-2 py-1.5 text-left text-foreground', className)}>
        {hasText ? (
          <CaptionReadout value={readoutValue} />
        ) : (
          <span className="text-muted-foreground/50">{placeholder}</span>
        )}
      </div>
    );
  }

  if (!editing) {
    const hasText = readoutValue.trim().length > 0;
    const readout = (
      <button
        ref={readoutRef}
        type="button"
        onClick={() => setEditing(true)}
        aria-label={
          // Platform names keep their case ("Edit TikTok caption"); only the bare default lowers.
          hasText
            ? uiText('editCaptionField', { field: fieldLabel })
            : uiText('addCaptionField', { field: fieldLabel })
        }
        className={cn(
          'block w-full rounded-md px-2 py-1.5 text-left text-foreground transition-colors duration-150 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring/50',
          className,
        )}
      >
        <span className={cn('block', readoutClassName)}>
          {lead}
          {hasText ? (
            <CaptionReadout value={readoutValue} />
          ) : (
            <span className="text-muted-foreground/50">{placeholder}</span>
          )}
        </span>
      </button>
    );
    // The warning sits beside the readout, never inside the button: it is not part of its name.
    return (
      <>
        {readout}
        <CaptionGuardNotice caption={value} />
      </>
    );
  }

  return (
    <div>
      <InlinePreviewTextarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            refocusReadoutRef.current = true;
            setEditing(false);
          }
        }}
        autoFocus
        aria-label={inputLabel}
        placeholder={placeholder}
        className={cn(
          'min-h-[6rem] border-0 bg-transparent p-0 text-sm leading-relaxed focus-visible:ring-0',
          editClassName,
        )}
      />
      <CaptionGuardNotice caption={value} />
      <CaptionCharCount caption={value} platform={platform} hashtags={hashtags} />
    </div>
  );
}

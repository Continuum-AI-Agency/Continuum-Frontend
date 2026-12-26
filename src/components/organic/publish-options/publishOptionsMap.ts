import type {
  PublishOptions,
  PublishOptionsByPlatform,
  PublishPlatform,
} from '@continuum/contracts';
import type { UiLocale } from '@/i18n/config';
import { formatDecimal } from '@/lib/format/decimal';

/**
 * The saved map with `platform`'s block replaced. Undefined fields are dropped and an
 * emptied block removes the platform key, so "no choice" is stored as nothing at all
 * rather than as a `{}` the next reader has to interpret.
 */
export function withPlatformOptions(
  saved: PublishOptionsByPlatform | undefined,
  platform: PublishPlatform,
  block: PublishOptions,
): PublishOptionsByPlatform {
  const cleaned = Object.fromEntries(
    Object.entries(block).filter(([, value]) => value !== undefined),
  ) as PublishOptions;
  const next: PublishOptionsByPlatform = { ...saved };
  if (Object.keys(cleaned).length === 0) delete next[platform];
  else next[platform] = cleaned;
  return next;
}

export function formatOffset(offsetMs: number, locale: UiLocale = 'en'): string {
  const totalSeconds = offsetMs / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = formatDecimal(totalSeconds % 60, 1, locale).padStart(4, '0');
  return `${minutes}:${seconds}`;
}

import { redirect } from 'next/navigation';
import { resolveSection, settingsHref } from '@/components/settings/shell/sections';

// /settings has no page of its own: it opens General, or the section a ?section= link names.
// Backend return URLs (Slack install, Live fix actions) and sent emails still use that form, so
// this stays, and keeps every other parameter (need, from, brand, platform, status, checkout).
export default async function SettingsIndex({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rest = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'section' || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) rest.append(key, item);
  }
  const query = rest.toString();
  const { section, anchor } = resolveSection(params.section);
  redirect(`${settingsHref(section)}${query && `?${query}`}${anchor ? `#${anchor}` : ''}`);
}

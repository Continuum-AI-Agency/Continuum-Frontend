import {
  type OnboardingIdentityCandidate,
  type OnboardingIntake,
  onboardingIntakeSchema,
} from '@continuum/contracts';
import { type DetectedIntake, detectIntakeKind } from './detectIntakeKind';

/** Anything the customer gave us: a name, links, a description, files, in any mix. */
export type UniversalIntakeInput = {
  text: string;
  /** Only when they were asked for it; otherwise the name is worked out. */
  brandName?: string;
  hasDocuments?: boolean;
  /** Names the draft when nothing given says what the business is called. */
  fallbackName: string;
};

export type UniversalIntakeResult =
  | {
      ok: true;
      intake: OnboardingIntake;
      /** The name is a guess from the input, so the evidence may improve on it. */
      nameIsGuess: boolean;
      /** Links past the six a run can read. Say so rather than dropping them quietly. */
      unusedLinks: string[];
    }
  | { ok: false; reason: 'empty' | 'unsupported_social' | 'too_long' };

type LinkKind = 'website' | 'instagram' | 'facebook';
type Link = { kind: LinkKind; url: string };

const MAX_DESCRIPTION_LENGTH = 8000;
const MAX_NAME_WORDS = 5;
const MAX_NAME_LENGTH = 80;
const LINK_ORDER: LinkKind[] = ['website', 'instagram', 'facebook'];

// Inside a sentence "Node.js" and "e.g." look like hosts too, so a bare one counts only with
// an ending businesses really use. A link with a scheme, "www." or a path needs no such proof.
const COMMON_HOST =
  /^(?:[a-z0-9-]+\.)+(?:com|net|org|info|biz|shop|store|app|io|ai|co|mx|ar|br|cl|pe|uy|py|bo|ec|ve|cr|gt|hn|sv|ni|pa|do|pr|es|pt|fr|it|de|nl|uk|ie|us|ca|au|nz)$/i;
const EXPLICIT_LINK = /^(?:https?:\/\/|www\.|@[a-z0-9._]+$)|^[^\s/@]+\.[a-z]{2,}\//i;

const trimPunctuation = (word: string) => word.replace(/^[("'<¿¡[]+|[)"'>,;:!?\].]+$/g, '');

function isLink(detected: DetectedIntake | null): detected is Link {
  return (
    detected?.kind === 'website' || detected?.kind === 'instagram' || detected?.kind === 'facebook'
  );
}

function readText(text: string): { links: Link[]; prose: string; unsupportedSocial: boolean } {
  const links: Link[] = [];
  const prose: string[] = [];
  let unsupportedSocial = false;
  const words = text.split(/\s+/).filter(Boolean);
  for (const raw of words) {
    const word = trimPunctuation(raw);
    const canBeLink = words.length === 1 || EXPLICIT_LINK.test(word) || COMMON_HOST.test(word);
    const detected = canBeLink ? detectIntakeKind(word) : null;
    if (isLink(detected)) {
      if (!links.some((link) => link.url === detected.url)) links.push(detected);
      continue;
    }
    if (detected?.kind === 'unsupported_social') {
      unsupportedSocial = true;
      continue;
    }
    prose.push(raw);
  }
  return { links, prose: prose.join(' '), unsupportedSocial };
}

function nameFromLink({ kind, url }: Link): string | null {
  const parsed = new URL(url);
  const handle = parsed.pathname.split('/').filter(Boolean)[0];
  const label =
    kind === 'website' ? parsed.hostname.replace(/^www\./, '').split('.')[0] : (handle ?? '');
  if (!label || label === 'profile.php') return null;
  const words = label.replace(/[._-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : null;
}

/** "Café Luna" is a name; a sentence about it is not. */
function nameFromProse(prose: string): string | null {
  const looksLikeName =
    prose.length <= MAX_NAME_LENGTH &&
    prose.split(/\s+/).length <= MAX_NAME_WORDS &&
    !/[.,;:!?]\s|[.!?]$/.test(prose);
  return looksLikeName && prose ? prose : null;
}

/**
 * Turns whatever was given into the one intake the analysis takes. The strongest source leads
 * and a second link rides along as the reference; the customer's own words are always kept.
 */
export function buildUniversalIntake(input: UniversalIntakeInput): UniversalIntakeResult {
  const text = input.text.trim();
  if (text.length > MAX_DESCRIPTION_LENGTH) return { ok: false, reason: 'too_long' };
  const { links, prose, unsupportedSocial } = readText(text);
  // Keep one link of each kind ahead of extra pages so a long site list cannot displace Instagram.
  const first = LINK_ORDER.flatMap((kind) => links.find((link) => link.kind === kind) ?? []);
  const [primary, reference, ...extra] = [
    ...first,
    ...links.filter((link) => !first.includes(link)),
  ];
  const sources = extra.slice(0, 4).map((link) => link.url);
  if (!primary && !prose && !input.hasDocuments) {
    return { ok: false, reason: unsupportedSocial ? 'unsupported_social' : 'empty' };
  }

  const givenName = input.brandName?.trim();
  const guess = nameFromProse(prose) ?? (primary ? nameFromLink(primary) : null);
  const intake = onboardingIntakeSchema.safeParse({
    kind: primary?.kind ?? (input.hasDocuments ? 'documents' : 'description'),
    brand_name: givenName || guess || input.fallbackName,
    url: primary?.url ?? null,
    description: prose || null,
    ...(reference ? { reference_url: reference.url } : {}),
    ...(sources.length ? { source_urls: sources } : {}),
  });
  if (!intake.success) return { ok: false, reason: 'too_long' };
  return {
    ok: true,
    intake: intake.data,
    nameIsGuess: !givenName,
    unusedLinks: extra.slice(4).map((link) => link.url),
  };
}

/** Everything given so far plus something new, read again as one input. */
export function addToIntake(
  current: OnboardingIntake | null | undefined,
  addition: UniversalIntakeInput,
): UniversalIntakeResult {
  if (!current) return buildUniversalIntake(addition);
  // Checked alone first, so nothing added is an empty answer and not a silent second run.
  const alone = buildUniversalIntake(addition);
  if (!alone.ok) return alone;
  const built = buildUniversalIntake({
    ...addition,
    brandName: addition.brandName ?? current.brand_name,
    hasDocuments: addition.hasDocuments || current.kind === 'documents',
    text: [
      current.url,
      current.reference_url,
      ...(current.source_urls ?? []),
      current.description,
      addition.text,
    ]
      .filter(Boolean)
      .join('\n'),
  });
  return built.ok ? { ...built, nameIsGuess: !addition.brandName?.trim() } : built;
}

/** The intake once the customer has said which of the businesses we found is theirs. */
export function intakeForCandidate(
  intake: OnboardingIntake,
  candidate: OnboardingIdentityCandidate,
): OnboardingIntake {
  // Older drafts stored all the links inside the prose as well. Discard rejected links there too.
  const named = {
    ...intake,
    brand_name: candidate.name,
    description: intake.description ? readText(intake.description).prose || null : null,
  };
  const detected = candidate.url ? detectIntakeKind(candidate.url) : null;
  if (!isLink(detected)) return named;
  // The link they did not pick belongs to somebody else, so it stops being evidence.
  return onboardingIntakeSchema.parse({
    ...named,
    kind: detected.kind,
    url: detected.url,
    reference_url: undefined,
    source_urls: undefined,
  });
}

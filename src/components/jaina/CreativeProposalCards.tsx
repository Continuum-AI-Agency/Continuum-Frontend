'use client';

// A Canvas proposal Jaina filed, as a small card in a chat that is not the Organic studio (the
// /jaina page and the Live chat). The studio shows the proposal itself in its Canvas pane; here the
// card only says what it is: its title, how many posts it fills, the most it may cost, and a link
// that opens the conversation in the studio with its Canvas room ("Abrir en Canvas"), where the
// person reviews, approves or rejects it.
//
// The `ui.creative_proposal` frame is a pointer to the proposal as it was filed: the price on the
// card is the one quoted then, and the Canvas re-reads the proposal before anything runs or is
// charged. A proposal re-filed in the same turn shows once, at its latest revision.

import {
  type CreativeProposalFrameData,
  creativeProposalFrameDataSchema,
  ORGANIC_CREATIVE_PROPOSAL_FRAME,
} from '@continuum/contracts';
import { ArrowUpRight, Sparkles } from '@/components/icons';
import { type ChatLocale, useChatLocale } from '@/components/live/composer/copy';
import { buildStudioSearch } from '@/components/organic/workspace/workspaceLayout';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import { cn } from '@/lib/utils';

type CardCopy = {
  eyebrow: string;
  untitled: string;
  posts: (count: number) => string;
  /** Credits are the quote's minor units (1 credit = 1 USD cent). */
  upToCredits: (credits: string, count: number) => string;
  upTo: (amount: string) => string;
  unpriced: string;
  open: string;
};

const COPY: Record<ChatLocale, CardCopy> = {
  es: {
    eyebrow: 'Propuesta creativa',
    untitled: 'Propuesta sin título',
    posts: (count) => (count === 1 ? '1 publicación' : `${count} publicaciones`),
    upToCredits: (credits, count) => `Hasta ${credits} ${count === 1 ? 'crédito' : 'créditos'}`,
    upTo: (amount) => `Hasta ${amount}`,
    unpriced: 'El precio se confirma en el Canvas',
    open: 'Abrir en Canvas',
  },
  en: {
    eyebrow: 'Creative proposal',
    untitled: 'Untitled proposal',
    posts: (count) => (count === 1 ? '1 post' : `${count} posts`),
    upToCredits: (credits, count) => `Up to ${credits} ${count === 1 ? 'credit' : 'credits'}`,
    upTo: (amount) => `Up to ${amount}`,
    unpriced: 'The price is confirmed in the Canvas',
    open: 'Open in Canvas',
  },
};

/** The proposals a turn's organic frames name, each once at its latest revision, in order. */
export function creativeProposalsOf(
  frames: readonly { type: string; data?: unknown }[],
): CreativeProposalFrameData[] {
  const latest = new Map<string, CreativeProposalFrameData>();
  for (const frame of frames) {
    if (frame.type !== ORGANIC_CREATIVE_PROPOSAL_FRAME) continue;
    const parsed = creativeProposalFrameDataSchema.safeParse(frame.data);
    if (!parsed.success) continue;
    const prior = latest.get(parsed.data.proposalId);
    if (!prior || parsed.data.revision >= prior.revision) {
      latest.set(parsed.data.proposalId, parsed.data);
    }
  }
  return [...latest.values()];
}

/** The studio with this conversation and its Canvas room open beside the chat. */
export function canvasHrefOf(proposal: Pick<CreativeProposalFrameData, 'roomId' | 'sessionId'>) {
  const search = buildStudioSearch('', {
    layout: { panes: ['chat', 'canvas'], expanded: null },
    roomId: proposal.roomId,
    sessionId: proposal.sessionId,
  });
  return `/organic?${search}`;
}

/** What the card says about the price: credits for a USD quote, else the amount. */
export function costLineOf(
  proposal: Pick<CreativeProposalFrameData, 'worstCaseMinor' | 'currency'>,
  locale: ChatLocale,
): string {
  const copy = COPY[locale];
  const minor = proposal.worstCaseMinor;
  if (minor === undefined) return copy.unpriced;
  const currency = proposal.currency?.toUpperCase() ?? 'USD';
  if (currency === 'USD') {
    return copy.upToCredits(new Intl.NumberFormat(intlNumberLocale(locale)).format(minor), minor);
  }
  try {
    const amount = new Intl.NumberFormat(intlNumberLocale(locale), {
      style: 'currency',
      currency,
    }).format(minor / 100);
    return copy.upTo(amount);
  } catch {
    // A currency code Intl does not know: the figure with its code.
    return copy.upTo(
      `${new Intl.NumberFormat(intlNumberLocale(locale)).format(minor / 100)} ${currency}`,
    );
  }
}

function CreativeProposalCard({
  proposal,
  locale,
}: {
  proposal: CreativeProposalFrameData;
  locale: ChatLocale;
}) {
  const copy = COPY[locale];
  const title = proposal.title?.trim() || copy.untitled;
  const facts = [
    ...(proposal.slots !== undefined && proposal.slots > 0 ? [copy.posts(proposal.slots)] : []),
    costLineOf(proposal, locale),
  ];
  return (
    <article
      className="flex max-w-md flex-col gap-1.5 rounded-lg border border-border bg-card px-3 py-2.5 text-card-foreground"
      aria-label={`${copy.eyebrow}: ${title}`}
      data-testid="creative-proposal-card"
      data-proposal-id={proposal.proposalId}
    >
      <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        <Sparkles className="size-3" aria-hidden="true" />
        {copy.eyebrow}
      </p>
      <p className="text-sm font-semibold leading-snug">{title}</p>
      <p className="text-xs text-muted-foreground" data-testid="creative-proposal-facts">
        {facts.join(' · ')}
      </p>
      <Link
        href={canvasHrefOf(proposal)}
        className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'mt-0.5 w-fit gap-1.5')}
        data-testid="creative-proposal-open"
      >
        {copy.open}
        <ArrowUpRight className="size-3.5" aria-hidden="true" />
      </Link>
    </article>
  );
}

/** The turn's proposals as small cards; nothing when it filed none. */
export function CreativeProposalCards({
  proposals,
}: {
  proposals: readonly CreativeProposalFrameData[];
}) {
  const locale = useChatLocale();
  if (proposals.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="creative-proposal-cards">
      {proposals.map((proposal) => (
        <CreativeProposalCard key={proposal.proposalId} proposal={proposal} locale={locale} />
      ))}
    </div>
  );
}

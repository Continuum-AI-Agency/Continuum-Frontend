'use client';

// Optional examples of what other brands post. Read only: nothing here can be picked, so another
// brand's post is never mistaken for one of the customer's own photos or references.

import type { InspirationPost, OnboardingExampleFailure } from '@continuum/contracts';
import { motion, useReducedMotion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { ArrowUpRight, ChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { observedPatterns, SHORT_CAPTION_LENGTH } from './observedPatterns';
import { type ExampleBrand, useCompetitorExamples } from './useCompetitorExamples';

const FAILURE_KEYS = {
  unreadable: 'examplesBrandUnreadable',
  busy: 'examplesBrandBusy',
  unavailable: 'examplesBrandUnavailable',
} as const satisfies Record<OnboardingExampleFailure, string>;

export function CompetitorExamples({ brandId }: { brandId: string }) {
  const tUi = useTranslations('competitor');
  const { phase, brands, load, stop } = useCompetitorExamples(brandId);
  const [open, setOpen] = useState(false);
  const hintId = useId();
  const panelId = useId();
  const reduceMotion = useReducedMotion();

  const withPosts = brands.filter((brand) => brand.status === 'ready' && brand.posts.length > 0);
  // An account we cannot read stays that way, so asking again is offered for the rest only.
  const canRetry =
    phase === 'failed' ||
    (phase === 'done' &&
      brands.some((brand) => brand.status === 'failed' && brand.reason !== 'unreadable'));

  const toggle = () => {
    if (open) {
      stop();
      setOpen(false);
      return;
    }
    setOpen(true);
    if (phase === 'idle' || phase === 'failed') void load();
  };

  const status =
    phase === 'loading'
      ? tUi('examplesLoading')
      : phase === 'done' && brands.length === 0
        ? tUi('examplesNone')
        : phase === 'done' && withPosts.length > 0
          ? tUi('examplesFound', { count: withPosts.length })
          : null;

  return (
    <div className="space-y-2 border-t border-border pt-4">
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={panelId}
        aria-describedby={hintId}
        onClick={toggle}
        className="-ml-2 h-auto min-h-11 max-w-full justify-start whitespace-normal text-left"
      >
        {tUi('examplesOpen')}
        <ChevronDown
          aria-hidden
          className={cn('size-4 shrink-0 motion-safe:transition-transform', open && 'rotate-180')}
        />
      </Button>
      <p id={hintId} className="max-w-[60ch] text-sm text-muted-foreground">
        {tUi('examplesOpenHint')}
      </p>

      {open ? (
        <motion.section
          id={panelId}
          aria-label={tUi('examplesTitle')}
          initial={reduceMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="space-y-4 rounded-xl border border-border bg-muted/15 p-4 sm:p-5"
        >
          <p className="text-sm text-muted-foreground">{tUi('examplesNotice')}</p>
          <p role="status" className="text-sm text-muted-foreground empty:hidden">
            {status}
          </p>
          {phase === 'failed' ? (
            <p role="alert" className="text-sm text-foreground">
              {tUi('m_4f0da9474b')}
            </p>
          ) : null}
          {brands.map((brand) => (
            <BrandExamples key={brand.name} brand={brand} />
          ))}
          {canRetry ? (
            <Button variant="outline" className="h-auto min-h-11" onClick={() => void load()}>
              {tUi('try_again_d8b8392')}
            </Button>
          ) : null}
        </motion.section>
      ) : (
        <div id={panelId} hidden />
      )}
    </div>
  );
}

function BrandExamples({ brand }: { brand: ExampleBrand }) {
  const tUi = useTranslations('competitor');
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-3 border-t border-border pt-4">
      <h4 id={headingId} className="break-words text-base font-medium text-foreground">
        {brand.name}
      </h4>
      {brand.status === 'ready' && brand.posts.length > 0 ? (
        <>
          <PatternSummary posts={brand.posts} />
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
            {brand.posts.map((post) => (
              <ExamplePost key={post.id} post={post} brandName={brand.name} />
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {brand.status === 'loading'
            ? tUi('examplesBrandLoading')
            : brand.status === 'failed'
              ? tUi(FAILURE_KEYS[brand.reason])
              : tUi('examplesBrandEmpty')}
        </p>
      )}
    </section>
  );
}

function PatternSummary({ posts }: { posts: InspirationPost[] }) {
  const tUi = useTranslations('competitor');
  const patterns = observedPatterns(posts);
  if (!patterns) return null;
  const { total, reels, questions, shortCaptions } = patterns;
  const seen = [
    reels === null ? null : tUi('examplesPatternReels', { count: reels }),
    questions === null ? null : tUi('examplesPatternQuestions', { count: questions }),
    shortCaptions === null
      ? null
      : tUi('examplesPatternShortCaptions', { count: shortCaptions, limit: SHORT_CAPTION_LENGTH }),
  ].filter((pattern) => pattern !== null);
  return (
    <p className="text-sm text-muted-foreground">
      {tUi('examplesPatterns', { total, patterns: seen.join(' · ') })}
    </p>
  );
}

function ExamplePost({ post, brandName }: { post: InspirationPost; brandName: string }) {
  const tUi = useTranslations('competitor');
  const locale = useLocale();
  const reduceMotion = useReducedMotion();
  const id = useId();
  const [imageFailed, setImageFailed] = useState(false);

  const postedAt = post.postedAt ? new Date(post.postedAt) : null;
  const date = postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null;
  const amount = (count: number) =>
    new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(count);
  // A count Instagram did not give is left out: it is unknown, not zero.
  const likes = post.metrics?.likes;
  const comments = post.metrics?.comments;
  const counts = [
    typeof likes === 'number' ? tUi('m_e272abed60', { count: likes, amount: amount(likes) }) : null,
    typeof comments === 'number'
      ? tUi('m_49e5499419', { count: comments, amount: amount(comments) })
      : null,
  ].filter((count) => count !== null);

  return (
    <motion.li
      initial={reduceMotion ? false : { opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="min-w-0 space-y-3"
    >
      {post.imageUrl && !imageFailed ? (
        // biome-ignore lint/performance/noImgElement: a signed copy that expires cannot be optimized
        <img
          src={post.imageUrl}
          alt={tUi('examplesPostBy', { name: brandName })}
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
          className="aspect-[4/5] w-full rounded-lg bg-muted object-cover"
        />
      ) : (
        <span className="flex aspect-[4/5] w-full items-center justify-center rounded-md bg-muted p-2 text-center text-xs text-muted-foreground">
          {tUi('no_preview_4b8bacd')}
        </span>
      )}
      <div className="min-w-0 space-y-1.5">
        <p id={`${id}-by`} className="break-words text-xs text-muted-foreground">
          {tUi('examplesPostBy', { name: brandName })}
          {date ? (
            <>
              {' · '}
              <time dateTime={date.toISOString()}>
                {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date)}
              </time>
            </>
          ) : null}
        </p>
        {post.caption ? (
          <p className="line-clamp-3 break-words text-sm text-foreground">{post.caption}</p>
        ) : null}
        <p className="text-xs tabular-nums text-muted-foreground">
          {counts.length > 0 ? counts.join(' · ') : tUi('examplesNoCounts')}
        </p>
        {post.permalink ? (
          <a
            id={`${id}-link`}
            href={post.permalink}
            target="_blank"
            rel="noopener noreferrer"
            aria-labelledby={`${id}-link ${id}-by`}
            className="inline-flex min-h-11 items-center gap-1 rounded-sm text-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {tUi('open_on_instagram_f0672e7')}
            <ArrowUpRight className="size-4 shrink-0" aria-hidden />
          </a>
        ) : null}
      </div>
    </motion.li>
  );
}

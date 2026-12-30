// What a set of example posts has in common, read only from what came with them.

import type { InspirationPost } from '@continuum/contracts';

export const SHORT_CAPTION_LENGTH = 100;

export type ObservedPatterns = {
  total: number;
  /** Each is a number of posts, or null when too few share it to call it a pattern. */
  reels: number | null;
  questions: number | null;
  shortCaptions: number | null;
};

// Only a Reel says what it is in its link: "/p/" can be a photo, a carousel or a video.
const isReel = ({ permalink }: InspirationPost) =>
  Boolean(permalink && /\/reels?\//.test(new URL(permalink).pathname));

const captionOf = ({ caption }: InspirationPost) => caption?.trim() ?? '';

// A "?" that leads into more characters is part of a link.
const asksQuestion = (post: InspirationPost) => /\?(?![\w=&])/.test(captionOf(post));

const hasShortCaption = (post: InspirationPost) => {
  const { length } = [...captionOf(post)];
  return length > 0 && length < SHORT_CAPTION_LENGTH;
};

/** Null when nothing is shared by at least two posts and half of them. */
export function observedPatterns(posts: InspirationPost[]): ObservedPatterns | null {
  const shared = (matches: (post: InspirationPost) => boolean) => {
    const count = posts.filter(matches).length;
    return count >= 2 && count * 2 >= posts.length ? count : null;
  };
  const reels = shared(isReel);
  const questions = shared(asksQuestion);
  const shortCaptions = shared(hasShortCaption);
  if (reels === null && questions === null && shortCaptions === null) return null;
  return { total: posts.length, reels, questions, shortCaptions };
}

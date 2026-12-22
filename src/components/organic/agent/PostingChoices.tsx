import { PUBLISH_PLATFORM_ORDER, type PublishPlatform } from '@continuum/contracts';

// Older replies have a question but no option lines. Keep that fallback specific to posting.
const whereToPost =
  /\b(?:where|dónde|donde|onde)\b.{0,48}\b(?:post|publish|share|schedule|publicar|publicamos|postar|compartir|compartilhar)\b/iu;
const whichPlatforms =
  /\b(?:which|what|qué|cuáles|quais|qual) (?:social )?(?:platforms?|channels?|networks?|redes|plataformas?|canais|canales)(?:\s*\?| (?:should|do you want|are you targeting|prefieres|você prefere|quieres|vamos))/iu;
const postTo = /\b(?:post|publish|share|publicar|postar)\b/iu;

/**
 * The networks a posting question offers, or null when it is not a posting question.
 * With option lines, every option must be a network; without, the question itself must ask
 * where to post, and the networks it names (or all of them) are offered.
 */
export function postingPlatforms(
  question: string,
  options: readonly string[],
): PublishPlatform[] | null {
  if (options.length) {
    const offered = new Set(options.map((option) => option.toLowerCase()));
    const platforms = PUBLISH_PLATFORM_ORDER.filter((platform) => offered.has(platform));
    return platforms.length === offered.size ? platforms : null;
  }
  const named = PUBLISH_PLATFORM_ORDER.filter((platform) =>
    new RegExp(`\\b${platform}\\b`, 'i').test(question),
  );
  const asksWhere =
    whereToPost.test(question) ||
    whichPlatforms.test(question) ||
    (named.length > 1 && postTo.test(question));
  if (!asksWhere) return null;
  return named.length ? named : [...PUBLISH_PLATFORM_ORDER];
}

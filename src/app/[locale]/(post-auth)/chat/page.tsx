import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ProductGate } from '@/components/billing/ProductGate';
import { JainaPage } from '@/components/jaina/JainaPage';
import { CAD_PROMPT } from '@/components/navigation/chatRoute';
import { jainaPlansOf } from '@/lib/billing/productAccess';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { jainaAdAccountParam } from '@/lib/jaina/deepLink';

// /chat — one chat for paid and organic (owner, 2026-12-20; named «Chat» 2026-12-31, Jaina is only
// the engine's internal name and /jaina redirects here). Either plan opens it; a skill the brand
// lacks is answered inside the chat with the plan that adds it. Reads nothing before the first
// paint beyond the brand context the shell already holds: the conversation list and a thread's
// history load from the browser, in parallel, so the chat is usable at once.
//
// `?prompt=cad` (the menu's Modelos 3D) opens it with a 3D-model request written in the person's
// language, waiting in the composer.

type ChatRouteProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const one = (value: string | string[] | undefined): string | null => {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = typeof first === 'string' ? first.trim() : '';
  return trimmed.length > 0 ? trimmed : null;
};

export default async function ChatRoute({ searchParams }: ChatRouteProps) {
  const [{ activeBrandId, brandSummaries, brandAccess, user }, params] = await Promise.all([
    getActiveBrandContext(),
    searchParams ?? Promise.resolve({} as Record<string, string | string[] | undefined>),
  ]);
  if (!activeBrandId) redirect('/onboarding');

  const denied = await ProductGate('jaina');
  if (denied) return denied;

  const brand = brandSummaries.find((summary) => summary.id === activeBrandId);
  // `new=1` asks for a fresh conversation: no thread is reopened for it.
  const fresh = one(params.new) === '1';
  // A slash-prefixed prompt is a Goal command, not a question for the chat.
  const asked = one(params.prompt);
  const prompt =
    asked === CAD_PROMPT ? (await getTranslations('navigation'))('navChatPromptCad') : asked;
  // A brand the context does not list yet still gets a name, in the reader's language.
  const brandName = brand?.name ?? (await getTranslations('scale'))('jainaUntitledBrand');

  return (
    <JainaPage
      brandId={activeBrandId}
      brandName={brandName}
      userId={user?.id ?? null}
      plans={jainaPlansOf(brandAccess)}
      sessionId={fresh ? null : one(params.sessionId)}
      prompt={prompt && !prompt.startsWith('/') ? prompt : null}
      adAccountId={jainaAdAccountParam(one(params.adAccountId))}
    />
  );
}

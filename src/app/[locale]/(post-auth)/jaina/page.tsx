import { redirect } from 'next/navigation';
import { chatRedirectHref } from '@/components/navigation/chatRoute';

// /jaina is /chat now (owner, 2026-12-31): Jaina is only the engine's internal name. Every link
// already sent (a thread, an «ask in chat» chip, a deep link from another page) lands on the chat
// with its query intact. Nothing is read first: the chat page runs its own gate.

type JainaRedirectProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function JainaRedirect({ searchParams }: JainaRedirectProps) {
  redirect(chatRedirectHref((await searchParams) ?? {}));
}

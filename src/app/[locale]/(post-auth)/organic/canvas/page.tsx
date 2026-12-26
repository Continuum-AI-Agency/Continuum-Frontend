import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ProductGate } from '@/components/billing/ProductGate';
import { resolveInitialCanvasRoomId } from '@/lib/ai-studio/canvas-room.server.ts';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { OrganicCanvasWindow } from './OrganicCanvasWindow';

// The Organic canvas in a window of its own: the target of the studio's pop-out, and a
// standalone entry anyone can bookmark. It shares the one-writer lease with the studio, so
// opening it moves the canvas here (after a confirmed save) instead of copying it.

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: 'Canvas | Organic | Continuum AI',
};

type OrganicCanvasPageProps = {
  searchParams: Promise<{ roomId?: string; detached?: string }>;
};

export default async function OrganicCanvasPage({ searchParams }: OrganicCanvasPageProps) {
  const { activeBrandId } = await getActiveBrandContext();
  if (!activeBrandId) redirect('/onboarding');

  const deniedOrganic = await ProductGate('organic');
  if (deniedOrganic) return deniedOrganic;
  const deniedCanvas = await ProductGate('ai-studio');
  if (deniedCanvas) return deniedCanvas;

  const { roomId, detached } = await searchParams;
  // Proven against this brand's rooms; a stale or foreign id falls back to the last room.
  const initialRoomId = await resolveInitialCanvasRoomId(activeBrandId, roomId);

  return (
    <OrganicCanvasWindow
      brandId={activeBrandId}
      initialRoomId={initialRoomId}
      detached={detached === '1'}
    />
  );
}

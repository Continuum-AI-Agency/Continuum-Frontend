import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LivePrintCanvas } from '@/components/live/share/LivePrintCanvas';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { LiveMessages } from '../LiveMessages';

// /dashboard/print — "PDF del tablero" (stage 7): the brand's Now canvas, or the saved one named by
// `?canvasId=`, laid out for paper (cover with Jaina's brief, one page per section, sources at the
// foot of each page). It prints itself once every chart is drawn (`?print=0` only shows it);
// `?view=client` keeps only the client's modules. Speaks the reader's Live language.

type SearchValue = string | string[] | undefined;

type LivePrintPageProps = {
  searchParams?: Promise<{ canvasId?: SearchValue; view?: SearchValue; print?: SearchValue }>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const single = (value: SearchValue): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function LivePrintPage({ searchParams }: LivePrintPageProps) {
  const [params, { activeBrandId, brandSummaries }] = await Promise.all([
    searchParams,
    getActiveBrandContext(),
  ]);
  if (!activeBrandId) redirect('/onboarding');
  const brandName = brandSummaries.find((brand) => brand.id === activeBrandId)?.name ?? '';
  const canvasParam = single(params?.canvasId);
  return (
    <LiveMessages>
      <LivePrintCanvas
        brandId={activeBrandId}
        brandName={brandName}
        canvasId={canvasParam && UUID.test(canvasParam) ? canvasParam : null}
        view={single(params?.view) === 'client' ? 'client' : 'agency'}
        autoPrint={single(params?.print) !== '0'}
      />
    </LiveMessages>
  );
}

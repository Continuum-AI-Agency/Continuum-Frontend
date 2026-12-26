import { redirect } from 'next/navigation';
import { ProductGate } from '@/components/billing/ProductGate';

export default async function PaidMediaClientRedirectPage() {
  // Every /scale page gates itself (productGate.guard.test.ts), this old address included: a brand
  // without the plan goes straight to Billing instead of through /scale.
  const denied = await ProductGate('scale');
  if (denied) return denied;
  redirect('/scale');
}

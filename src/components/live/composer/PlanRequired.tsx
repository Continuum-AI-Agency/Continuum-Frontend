'use client';

// A question Jaina answered with the plan it needs (contracts `data-jaina-plan-required`). The
// polite sentence is the answer's own text, drawn like any answer above this; here is only the way
// to act on it: one button per missing plan, to Settings → Billing with that plan highlighted and
// the page the person asked from as the way back. Never an error, never a raw 402.

import type { JainaPlanRequiredPart } from '@continuum/contracts';
import { Lock } from '@/components/icons';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { billingHref } from '@/lib/billing/productAccess';
import { cn } from '@/lib/utils';
import { useChatCopy } from './copy';

export function PlanRequired({
  plans,
  from,
}: {
  plans: readonly JainaPlanRequiredPart[];
  /** The page the person asked from, offered back after buying. */
  from: string;
}) {
  const copy = useChatCopy();
  if (plans.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1.5" aria-label={copy.planRequired.label}>
      {plans.map((plan) => (
        <li key={plan.product}>
          <Link
            href={billingHref(plan.product, from)}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}
            data-testid="live-chat-plan-required"
            data-product={plan.product}
          >
            <Lock aria-hidden="true" className="size-3.5" />
            {copy.planRequired.subscribe(plan.planName)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

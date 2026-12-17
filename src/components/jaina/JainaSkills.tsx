'use client';

// What Jaina can do for the brand, by the plans it has (owner, 2026-12-20: either plan opens Jaina;
// a skill the brand lacks is answered with the plan that adds it, never an error). Shown on the
// page before the first question. A plan the brand has reads as included; one it lacks offers its
// plan, the same Billing link the chat's polite answer carries.

import { Check, Lock } from '@/components/icons';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { billingHref, PLAN_NAME_FOR_PRODUCT } from '@/lib/billing/productAccess';
import { cn } from '@/lib/utils';
import { useChatCopy } from '../live/composer/copy';
import { type JainaSkillArea, useJainaPageCopy } from './copy';

export type JainaPlans = { paid: boolean; organic: boolean };

const PRODUCT = { paid: 'paid_media', organic: 'organic_agent' } as const;
const AREAS: readonly JainaSkillArea[] = ['paid', 'organic'];

export function JainaSkills({ plans }: { plans: JainaPlans }) {
  const copy = useJainaPageCopy();
  const chat = useChatCopy();
  return (
    <section
      className="flex flex-col gap-2"
      aria-label={copy.skillsTitle}
      data-testid="jaina-skills"
    >
      <h2 className="text-xs font-medium text-muted-foreground">{copy.skillsTitle}</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {AREAS.map((area) => {
          const held = plans[area];
          const product = PRODUCT[area];
          const plan = PLAN_NAME_FOR_PRODUCT[product] ?? '';
          return (
            <li
              key={area}
              className={cn(
                'flex flex-col gap-2 rounded-lg border border-border bg-card p-3',
                held ? '' : 'bg-muted/40',
              )}
              data-testid="jaina-skill"
              data-area={area}
              data-held={held ? 'true' : 'false'}
            >
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                {held ? (
                  <Check aria-hidden="true" className="size-3.5 text-primary" />
                ) : (
                  <Lock aria-hidden="true" className="size-3.5 text-muted-foreground" />
                )}
                {copy.skills[area].title}
              </p>
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                {copy.skills[area].items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {held ? (
                <p className="text-[11px] text-muted-foreground">{copy.included}</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[11px] text-muted-foreground">{copy.locked(plan)}</p>
                  <Link
                    href={billingHref(product, '/jaina')}
                    className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'self-start')}
                    data-testid="jaina-skill-subscribe"
                    data-product={product}
                  >
                    {chat.planRequired.subscribe(plan)}
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

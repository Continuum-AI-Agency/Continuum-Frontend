'use client';

import type { LinkedInPagesRefresh, LinkedInPagesRefreshError } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { Spinner } from '@/components/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useUiErrorMessage } from '@/i18n/errors';
import { Link, useRouter } from '@/i18n/navigation';
import { linkedInPagesFailure, refreshLinkedInPages } from '@/lib/integrations/linkedinPages';

type Lookup =
  | { state: 'searching' }
  | { state: 'answered'; result: LinkedInPagesRefresh }
  | { state: 'failed'; message: string };

const FAILURE_KEY = {
  connection_not_found: 'linkedinPagesLoginGone',
  linkedin_organic_login_required: 'linkedinPagesNeedOrganic',
  linkedin_reconnect_required: 'linkedinPagesReconnect',
  linkedin_unavailable: 'linkedinPagesUnavailable',
} as const satisfies Record<LinkedInPagesRefreshError, string>;

const ROLE_KEY = {
  ADMINISTRATOR: 'linkedinRoleSuperAdmin',
  CONTENT_ADMINISTRATOR: 'linkedinRoleContentAdmin',
} as const;

/**
 * Pages are read when a login connects. This asks again on the saved login, for a role LinkedIn
 * granted since, and when there is still no Page it says which role is missing and who gives it.
 */
export function LinkedInPagesButton({ integrationId }: { integrationId: string }) {
  const t = useTranslations('settings');
  const getUiErrorMessage = useUiErrorMessage();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [lookup, setLookup] = React.useState<Lookup>({ state: 'searching' });
  const searching = lookup.state === 'searching';
  const found = lookup.state === 'answered' && lookup.result.outcome === 'pages_found';

  const look = async () => {
    setLookup({ state: 'searching' });
    try {
      const result = await refreshLinkedInPages(integrationId);
      setLookup({ state: 'answered', result });
      if (result.outcome === 'pages_found') router.refresh();
    } catch (error) {
      const failure = linkedInPagesFailure(error);
      setLookup({
        state: 'failed',
        message: failure ? t(FAILURE_KEY[failure]) : getUiErrorMessage(error),
      });
    }
  };

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="text-muted-foreground"
        disabled={open && searching}
        onClick={() => {
          setOpen(true);
          void look();
        }}
      >
        {t('linkedinPagesFind')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('linkedinPagesTitle')}</DialogTitle>
            <DialogDescription>{t('linkedinPagesDescription')}</DialogDescription>
          </DialogHeader>
          <div aria-live="polite" className="space-y-2 text-sm">
            {lookup.state === 'searching' ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Spinner className="size-3.5 animate-spin" />
                {t('linkedinPagesSearching')}
              </p>
            ) : lookup.state === 'failed' ? (
              <p className="text-destructive">{lookup.message}</p>
            ) : (
              <PagesAnswer result={lookup.result} />
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={searching}
              onClick={() => void look()}
            >
              {t('linkedinPagesLookAgain')}
            </Button>
            {found ? (
              <Link href="/settings/integrations" className={buttonVariants()}>
                {t('linkedinPagesChoose')}
              </Link>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PagesAnswer({ result }: { result: LinkedInPagesRefresh }) {
  const t = useTranslations('settings');
  const pageName = (page: { organizationId: string; name: string | null }) =>
    page.name ?? t('linkedinPagesUnnamed', { id: page.organizationId });

  if (result.outcome === 'pages_found') {
    return (
      <>
        <p className="font-medium">{t('linkedinPagesFound', { count: result.pages.length })}</p>
        <ul className="divide-y divide-border/60 rounded-md border border-border/60">
          {result.pages.map((page) => (
            <li
              key={page.organizationId}
              className="flex items-baseline justify-between gap-3 px-3 py-2"
            >
              <span className="truncate">{pageName(page)}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {t(ROLE_KEY[page.role])}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">{t('linkedinPagesFoundNext')}</p>
      </>
    );
  }

  const profile = result.profileName ?? t('linkedinPagesThisProfile');
  return (
    <>
      <p className="font-medium">
        {result.outcome === 'no_posting_role'
          ? t('linkedinPagesWrongRole', { profile })
          : t('linkedinPagesNoRole', { profile })}
      </p>
      {result.pagesWithoutPostingRole.length > 0 ? (
        <ul className="list-disc pl-5">
          {result.pagesWithoutPostingRole.map((page) => (
            <li key={page.organizationId}>{pageName(page)}</li>
          ))}
        </ul>
      ) : null}
      <p className="text-muted-foreground">{t('linkedinPagesFix')}</p>
    </>
  );
}

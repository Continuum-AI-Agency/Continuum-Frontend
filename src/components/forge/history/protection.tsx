'use client';

// Family "protect-reflog-search", L24 (protected refs and permissions): which versions move only by an
// approved proposal, changed by the brand's owner; anyone else is told why and pointed at a proposal.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { HistoryRefusal, type RefusalMeaning } from './release';
import { type HistoryScope, useHistoryKeys } from './shared';

/**
 * The template's protection (`GET …/protection`): the refs (or `<prefix>.*`) only an approved
 * proposal moves, whether that is forge-store's default, and whether this user may change it (the
 * brand's owner); a Backend that does not say leaves the server to decide.
 */
type ForgeProtection = { protect: string[]; defaulted?: boolean; canChange?: boolean };

const PUBLISHED = 'published';
/** What an owner can protect: published and everything under it, besides what is protected now. */
const OFFERED = [PUBLISHED, `${PUBLISHED}.*`];
// A non-owner waits on the owner, so the way is Refresh; a protected published also offers a proposal.
const owner: RefusalMeaning = {
  key: 'only_the_brand_s_owner_can_change_w_e488275e',
  way: 'refresh',
};
const PROTECTION_REFUSALS: Record<string, RefusalMeaning> = {
  FORBIDDEN: owner,
  template_forbidden: owner,
  INVALID_REF: { key: 'protection_names_branches_not_relea_0fbbe268', way: 'refresh' },
};

export function ProtectionPanel({
  brandId,
  assetId,
  ready,
  onPropose,
}: HistoryScope & { ready: boolean; onPropose: () => void }) {
  const translateUi = useUiTranslations('forge');
  const { key, refresh } = useHistoryKeys({ brandId, assetId });
  const protection = useQuery({
    queryKey: key('protection'),
    queryFn: () => readForgeHistory<ForgeProtection>(brandId, assetId, 'protection'),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
  });
  // The owner's edit, until saved; the server's set otherwise.
  const [edited, setEdited] = useState<string[] | null>(null);
  const protect = protection.data?.protect ?? [];
  const checked = edited ?? protect;
  const save = useMutation({
    mutationFn: () => writeForgeHistory(brandId, assetId, 'PUT', 'protection', { refs: checked }),
    onSuccess: () => setEdited(null),
    onSettled: refresh,
  });
  const notOwner = protection.data?.canChange === false;
  const toggle = (ref: string) =>
    setEdited(checked.includes(ref) ? checked.filter((r) => r !== ref) : [...checked, ref]);
  const label = (ref: string) =>
    ref === PUBLISHED
      ? translateUi('published_2ef42ec2')
      : ref.endsWith('.*')
        ? translateUi('everything_under_value0_97f69f9b', { value0: ref.slice(0, -2) })
        : ref;

  if (!protection.data) return null;
  return (
    <section aria-label={translateUi('protection_0e97ad02')} className="flex flex-col gap-1">
      <h3 className="font-medium text-sm">{translateUi('protection_0e97ad02')}</h3>
      <p className="text-muted-foreground text-xs">
        {translateUi('only_an_approved_proposal_moves_the_0a936712')}
      </p>
      <ul className="flex flex-col gap-1 text-sm">
        {[...new Set([...OFFERED, ...protect])].map((ref) => (
          <li key={ref}>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={checked.includes(ref)}
                disabled={notOwner || save.isPending}
                onChange={() => toggle(ref)}
              />
              {label(ref)}
            </label>
          </li>
        ))}
      </ul>
      {protect.includes(PUBLISHED) ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="flex-1">
            {translateUi('published_is_protected_a_change_rea_2622aa45')}
          </span>
          <Button size="sm" variant="outline" onClick={onPropose}>
            {translateUi('propose_instead_02384657')}
          </Button>
        </div>
      ) : null}
      {notOwner ? (
        <p className="text-muted-foreground text-xs">
          {translateUi('only_the_brand_s_owner_can_change_w_e488275e')}
        </p>
      ) : (
        <Button
          size="sm"
          className="self-start"
          disabled={!edited || save.isPending}
          onClick={() => save.mutate()}
        >
          {translateUi('save_1509f561')}
        </Button>
      )}
      {save.error ? (
        <HistoryRefusal
          error={save.error}
          meanings={PROTECTION_REFUSALS}
          onRefresh={() => {
            save.reset();
            setEdited(null);
            refresh();
          }}
          onPropose={onPropose}
        />
      ) : null}
    </section>
  );
}

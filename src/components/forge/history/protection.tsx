'use client';

// Family "protect-reflog-search", L24 (protected refs and permissions): which versions move only by an
// approved proposal, changed by the brand's owner; anyone else is told why and pointed at a proposal.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { Refusal, type RefusalMeaning } from './refusals';
import { type HistoryScope, useHistoryAccess, useHistoryKeys } from './shared';

/**
 * The template's protection (`GET …/protection`): the refs (or `<prefix>.*`) only an approved
 * proposal moves, whether that is forge-store's default, and whether this user may change it (the
 * brand's owner); a Backend that does not say leaves the server to decide.
 */
type ForgeProtection = { protect: string[]; defaulted?: boolean; canChange?: boolean };

const PUBLISHED = 'published';
/** What an owner can protect: published and everything under it, besides what is protected now. */
const OFFERED = [PUBLISHED, `${PUBLISHED}.*`];
// Who may change protection, said for protection: the owner, or a proposal instead. Every other
// refusal means what refusals.tsx says.
const owner: RefusalMeaning = {
  key: 'only_the_brand_s_owner_can_change_w_e488275e',
  way: 'propose',
};
const PROTECTION_MEANINGS: Record<string, RefusalMeaning> = {
  FORBIDDEN: owner,
  template_forbidden: owner,
};

export function ProtectionPanel({
  brandId,
  assetId,
  ready,
  onPropose,
}: HistoryScope & { ready: boolean; onPropose: () => void }) {
  const { access, canEdit } = useHistoryAccess();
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
  const notOwner = access !== 'owner' || protection.data?.canChange === false;
  const toggle = (ref: string) =>
    setEdited(checked.includes(ref) ? checked.filter((r) => r !== ref) : [...checked, ref]);
  const label = (ref: string) =>
    ref === PUBLISHED
      ? translateUi('published_2ef42ec2')
      : ref.endsWith('.*')
        ? translateUi('everything_under_value0_97f69f9b', { value0: ref.slice(0, -2) })
        : ref;

  if (protection.error)
    return (
      <Refusal error={protection.error} request={null} onRefresh={() => protection.refetch()} />
    );
  if (!protection.data) return null;
  return (
    <div className="flex flex-col gap-1">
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
      {canEdit && protect.includes(PUBLISHED) ? (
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
        <Refusal
          error={save.error}
          meanings={PROTECTION_MEANINGS}
          busy={save.isPending}
          onRetry={() => save.mutate()}
          onRefresh={() => {
            save.reset();
            setEdited(null);
            refresh();
          }}
          onPropose={onPropose}
        />
      ) : null}
    </div>
  );
}

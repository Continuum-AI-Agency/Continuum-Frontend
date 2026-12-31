'use client';

// Family "blame-comments", L22 (comments): what people said on each version, and a comment on a
// version or on one part the version changed.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { useNamedChanges } from './blame';
import { PartName } from './changes';
import { Refusal, type RefusalMeaning } from './refusals';
import {
  type ForgeGraphVersion,
  type HistoryScope,
  short,
  useHistoryAccess,
  useHistoryKeys,
  who,
} from './shared';

/** One comment as forge-store keeps it (`GET …/comments`), oldest first. */
export type ForgeComment = {
  id: string;
  version: string;
  body: string;
  author: unknown;
  at: string;
  target?: string;
};

const WHOLE = '';
// Who may comment, said for a comment; every other refusal means what refusals.tsx says.
const COMMENT_MEANINGS: Record<string, RefusalMeaning> = {
  FORBIDDEN: { key: 'only_people_on_this_brand_can_comme_f94a832a', way: 'refresh' },
};

export function CommentList({
  brandId,
  assetId,
  ready,
  versions,
}: HistoryScope & { ready: boolean; versions: ForgeGraphVersion[] }) {
  const { canComment } = useHistoryAccess();
  const translateUi = useUiTranslations('forge');
  const scope = { brandId, assetId };
  const { key, refresh } = useHistoryKeys(scope);
  const comments = useQuery({
    queryKey: key('comments'),
    queryFn: () => readForgeHistory<{ comments: ForgeComment[] }>(brandId, assetId, 'comments'),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
  });
  const publishedHead = versions.find((v) => v.refs.includes('published'))?.id ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const version = picked ?? publishedHead ?? versions[0]?.id ?? null;
  const parent = versions.find((v) => v.id === version)?.parent ?? null;
  // The parts the version changed, each a place a comment can point at.
  const parts = useNamedChanges(scope, parent, version).filter((c) => c.target);
  const [target, setTarget] = useState(WHOLE);
  const [body, setBody] = useState('');
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const send = useMutation({
    mutationFn: () =>
      writeForgeHistory(brandId, assetId, 'POST', 'comments', {
        version,
        body: body.trim(),
        ...(target ? { target } : {}),
      }),
    onSuccess: () => {
      setBody('');
      setTarget(WHOLE);
    },
    onSettled: refresh,
  });
  const listed = comments.data?.comments ?? [];
  const partName = (address: string | undefined) => {
    const part = parts.find((c) => c.target === address);
    return part ? <PartName part={part} /> : <code>{address}</code>;
  };

  return (
    <div className="flex flex-col gap-1">
      {listed.length ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {listed.map((c) => (
            <li key={c.id} className="flex flex-col gap-0.5 px-3 py-2 text-sm">
              <span className="text-muted-foreground text-xs">
                {translateUi('value0_on_value1_7ab3f674', {
                  value0: who(c.author),
                  value1: short(c.version),
                })}
                {c.target ? <> · {partName(c.target)}</> : null}
              </span>
              <span className="whitespace-pre-line">{c.body}</span>
            </li>
          ))}
        </ul>
      ) : comments.isSuccess ? (
        <p className="text-muted-foreground text-xs">{translateUi('no_comments_yet_b7cba957')}</p>
      ) : null}
      {canComment && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            send.mutate();
          }}
        >
          <Textarea
            ref={bodyInput}
            rows={2}
            aria-label={translateUi('write_a_comment_134e8c4a')}
            placeholder={translateUi('write_a_comment_134e8c4a')}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-xs">
              {translateUi('version_dd167905')}
              <select
                className="rounded-md border bg-background px-2 py-1 text-xs"
                value={version ?? ''}
                onChange={(event) => {
                  setPicked(event.target.value);
                  setTarget(WHOLE);
                }}
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id === publishedHead
                      ? `${translateUi('published_2ef42ec2')} · ${short(v.id)}`
                      : short(v.id)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1 text-xs">
              {translateUi('on')}
              <select
                className="rounded-md border bg-background px-2 py-1 text-xs"
                value={target}
                onChange={(event) => setTarget(event.target.value)}
              >
                <option value={WHOLE}>{translateUi('the_whole_version_5c6261b4')}</option>
                {parts.map((c) => (
                  <option key={c.target} value={c.target}>
                    {c.layer ? `${c.layer} › ${c.property ?? c.target}` : c.target}
                  </option>
                ))}
              </select>
            </label>
            <Button size="sm" type="submit" disabled={!version || !body.trim() || send.isPending}>
              {translateUi('comment_44f5e3fb')}
            </Button>
          </div>
        </form>
      )}
      {comments.error ? (
        <Refusal error={comments.error} request={null} onRefresh={() => comments.refetch()} />
      ) : null}
      {send.error ? (
        <Refusal
          error={send.error}
          meanings={COMMENT_MEANINGS}
          busy={send.isPending}
          retypeLabel="edit_the_comment_745be817"
          onRefresh={() => {
            send.reset();
            refresh();
          }}
          onRetry={() => send.mutate()}
          onRetype={() => {
            send.reset();
            bodyInput.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}

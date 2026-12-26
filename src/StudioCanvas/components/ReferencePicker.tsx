'use client';

import { type MediaAsset, STUDIO_NODE_REGISTRY, type StudioNodeType } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Workflow } from '@/components/icons';
import { AssetStill } from '@/components/media/AssetStill';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useElements } from '@/lib/ai-studio/elements';
import { buildStudioAssetDropPayload } from '@/lib/creative-assets/studioAssetDrop';
import { useStudioLibraryBrowser } from '@/lib/creative-assets/useStudioLibraryBrowser';
import { useStudioMetadata } from '../hooks/useStudioMetadata';
import { portKindKey } from '../nodes/PortHandle';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { assetReferenceNode, elementReferenceNode } from '../utils/referenceNodes';
import { drawnPorts, referenceConnection, referencePosition } from '../utils/referenceWiring';
import { resolveCanvasDropBase64 } from '../utils/resolveCanvasDropBase64';
import { resolveCreativeAssetDrop } from '../utils/resolveCreativeAssetDrop';

const PAGE_SIZE = 40;

export default function ReferencePicker({
  nodeId,
  inline,
  onDone,
}: {
  nodeId: string;
  inline?: boolean;
  onDone: (label?: string) => void;
}) {
  const t = useTranslations('studio');
  const locale = useLocale();
  const metadata = useStudioMetadata();
  const nodes = useStudioStore((s) => s.nodes);
  const edges = useStudioStore((s) => s.edges);
  const brandId = useStudioStore((s) => s.brandId);
  const room = useStudioStore((s) => s.activeRoomId);
  const [tab, setTab] = useState('canvas');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const elements = useElements(tab === 'elements' ? brandId : undefined);
  const library = useStudioLibraryBrowser(brandId ?? '', { enabled: !!brandId && tab === 'media' });
  const search = tab === 'media' ? library.query : query;
  const filter = search.trim().toLowerCase();
  const options = useMemo(() => {
    if (tab !== 'canvas') return [];
    const target = nodes.find((n) => n.id === nodeId);
    if (!target) return [];
    const matches = [];
    for (const node of nodes) {
      if (node.id === nodeId || node.hidden) continue;
      const fallback = metadata(
        STUDIO_NODE_REGISTRY[node.type as StudioNodeType]?.label ?? node.type ?? '',
      );
      const title = [
        node.data.label,
        node.data.elementName,
        node.data.fileName,
        node.data.value,
      ].find((v) => typeof v === 'string' && v.trim());
      const label = typeof title === 'string' ? title.slice(0, 70) : fallback;
      if (![label, fallback, node.id].join(' ').toLowerCase().includes(filter)) continue;
      const ports = drawnPorts(node, 'output');
      for (const port of ports) {
        // A text wire overrides the entire local draft. Only offer that in
        // the inspector, where there is no prompt in the middle of an edit.
        if (inline && port.dataType === 'text') continue;
        const wire = referenceConnection(node, target, nodes, edges, port.id);
        if (!wire) continue;
        matches.push({ node, label, port, wire, multiple: ports.length > 1 });
        // A large MCP canvas can contain hundreds of valid choices. Keep search
        // over every name, but validate and mount only the requested page.
        if (matches.length > limit) return matches;
      }
    }
    return matches;
  }, [nodes, edges, nodeId, tab, filter, metadata, inline, limit]);

  function connect(source: StudioNode, label: string, existingPort?: string) {
    const state = useStudioStore.getState();
    if (!active.current || state.brandId !== brandId || state.activeRoomId !== room) return;
    const target = state.nodes.find((n) => n.id === nodeId);
    if (!target) return;
    const reference = existingPort
      ? undefined
      : { ...source, position: referencePosition(target, state.nodes) };
    const graph = reference ? [...state.nodes, reference] : state.nodes;
    const wire = referenceConnection(source, target, graph, state.edges, existingPort);
    if (!wire || !state.connectBatch([wire], reference)) {
      setError(t('wireMentionUnavailable'));
      return;
    }
    onDone(label);
  }
  async function pickAsset(asset: MediaAsset) {
    if (busy || asset.brandId !== brandId) return;
    setBusy(true);
    setError('');
    try {
      const resolved = await resolveCreativeAssetDrop(
        JSON.stringify(buildStudioAssetDropPayload(asset)),
        resolveCanvasDropBase64,
        undefined,
        { t, locale },
      );
      if (resolved.status === 'error') return setError(resolved.title);
      connect(assetReferenceNode(resolved, { x: 0, y: 0 }), asset.title ?? asset.fileName);
    } catch {
      setError(t('wireMentionUnavailable'));
    } finally {
      setBusy(false);
    }
  }
  const loading =
    busy || (tab === 'media' ? library.loading : tab === 'elements' && elements.isLoading);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          active.current = false;
          onDone();
        }
      }}
    >
      <DialogContent
        className="nodrag nopan nowheel gap-3 sm:max-w-lg"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            active.current = false;
            onDone();
          }
        }}
      >
        <DialogTitle>{t('wireMentionTitle')}</DialogTitle>
        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(String(v));
            setLimit(PAGE_SIZE);
            setQuery('');
            setError('');
          }}
        >
          <TabsList>
            <TabsTrigger value="canvas">{t('wireMentionSources')}</TabsTrigger>
            <TabsTrigger disabled={!brandId} value="media">
              {t('wireMentionLibrary')}
            </TabsTrigger>
            <TabsTrigger disabled={!brandId} value="elements">
              {t('wireMentionElements')}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <Command shouldFilter={false} key={tab} className="h-auto p-0">
          <CommandInput
            autoFocus
            placeholder={t('wireMentionSearch')}
            value={search}
            onValueChange={
              tab === 'media'
                ? library.setQuery
                : (value) => {
                    setQuery(value);
                    setLimit(PAGE_SIZE);
                  }
            }
          />
          <CommandList className="min-h-28">
            <CommandEmpty>{loading ? t('loading_ba3bbbe1') : t('wireMentionEmpty')}</CommandEmpty>
            {options.slice(0, limit).map(({ node, label, port, wire, multiple }) => (
              <CommandItem
                key={`${node.id}:${port.id}`}
                value={`${node.id}:${port.id}`}
                disabled={busy}
                onSelect={() => connect(node, label, port.id)}
              >
                <Workflow />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {multiple ? port.id : t(portKindKey(port.id, port.dataType))} →{' '}
                  {wire.targetHandle}
                </span>
              </CommandItem>
            ))}
            {tab === 'elements' &&
              elements.elements
                .filter((e) => e.name.toLowerCase().includes(filter))
                .map((e) => (
                  <CommandItem
                    key={e.id}
                    value={e.id}
                    disabled={busy}
                    onSelect={() =>
                      connect(
                        elementReferenceNode(
                          { elementId: e.id, name: e.name, category: e.category },
                          { x: 0, y: 0 },
                        ),
                        e.name,
                      )
                    }
                  >
                    <Box />
                    <span className="truncate">{e.name}</span>
                    <span className="text-xs text-muted-foreground">{e.category}</span>
                  </CommandItem>
                ))}
            {tab === 'media' &&
              library.assets.map((asset) => (
                <CommandItem
                  key={asset.id}
                  value={asset.id}
                  disabled={busy}
                  onSelect={() => void pickAsset(asset)}
                >
                  <AssetStill asset={asset} alt="" className="size-9 rounded-md object-cover" />
                  <span className="truncate">{asset.title ?? asset.fileName}</span>
                  <span className="text-xs text-muted-foreground">{asset.kind}</span>
                </CommandItem>
              ))}
          </CommandList>
        </Command>
        {options.length > limit && (
          <Button variant="ghost" onClick={() => setLimit((count) => count + PAGE_SIZE)}>
            {t('load_more_ac8991ef')}
          </Button>
        )}
        {tab === 'media' && library.hasMore && (
          <Button variant="ghost" disabled={loading} onClick={library.loadMore}>
            {t('load_more_ac8991ef')}
          </Button>
        )}
        {busy && (
          <p role="status" className="text-xs">
            {t('loading_ba3bbbe1')}
          </p>
        )}
        <p role="alert" className="text-xs text-destructive empty:hidden">
          {error ||
            (tab === 'media'
              ? library.error
              : tab === 'elements' && elements.isError
                ? t('wireMentionUnavailable')
                : null)}
        </p>
      </DialogContent>
    </Dialog>
  );
}

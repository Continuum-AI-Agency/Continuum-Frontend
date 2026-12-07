'use client';

// F23 — "Las miniaturas de los anuncios activos como fondo vivo de un Canvas de creativos. El tamaño
// es el gasto y el color del borde el rendimiento (hook rate o CPA contra el promedio). Las piezas
// que se fatigan se desaturan. Los videos se reproducen sin sonido al pasar el cursor. Tocar una
// pieza abre su ficha con métricas y 'Preguntar sobre esto'. Aceptación: carga progresiva sin
// bloquear, hasta 100 piezas."
//
// Progressive: the first page (the biggest spenders) draws the moment it lands; the next pages are
// asked for one after another and appended (the packing is prefix-stable, so nothing already drawn
// moves). Virtualized: the wall is packed into shelves (./pack.ts) and only the shelves near the
// viewport mount, so their thumbnails and videos are the only ones the browser loads.

import type { CreativeColorBy, CreativePiece, LiveModule } from '@continuum/contracts';
import { useVirtualizer } from '@tanstack/react-virtual';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { useCreativeWall } from './api';
import { CreativeCard } from './CreativeCard';
import { CreativeTile } from './CreativeTile';
import { useCreativesCopy, useCreativesLocale } from './copy';
import { columnsFor, packWall } from './pack';

const GAP = 6;
const FALLBACK_WIDTH = 720;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(element.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export type CreativeWallProps = {
  module: LiveModule;
  brandId: string;
  /** The wall's own height before it scrolls (default 70 % of the viewport). */
  className?: string;
};

export function CreativeWall({ module, brandId, className }: CreativeWallProps) {
  const copy = useCreativesCopy();
  const locale = useCreativesLocale();
  const initial: CreativeColorBy = module.params.colorBy === 'hook_rate' ? 'hook_rate' : 'cpa';
  const [colorBy, setColorBy] = useState<CreativeColorBy>(initial);
  const wall = useCreativeWall(brandId, colorBy, locale);
  const [open, setOpen] = useState<CreativePiece | null>(null);
  const [frame, measured] = useWidth<HTMLDivElement>();
  const scroller = useRef<HTMLDivElement | null>(null);

  const pages = wall.data?.pages ?? [];
  const first = pages[0];
  const ready = first?.status === 'ready' ? first : null;
  const pieces = useMemo(
    () => pages.flatMap((page) => (page.status === 'ready' ? page.pieces : [])),
    [pages],
  );
  const width = measured > 0 ? measured : FALLBACK_WIDTH;
  const columns = columnsFor(width);
  const cell = (width - GAP * (columns - 1)) / columns;
  const shelves = useMemo(
    () =>
      packWall(
        pieces.map((piece) => ({ key: piece.adId, spend: piece.spend.value ?? 0 })),
        columns,
      ),
    [pieces, columns],
  );
  const byKey = useMemo(() => new Map(pieces.map((piece) => [piece.adId, piece])), [pieces]);
  const virtualizer = useVirtualizer({
    count: shelves.length,
    getScrollElement: () => scroller.current,
    estimateSize: (index) => (shelves[index]?.height ?? 1) * (cell + GAP),
    overscan: 3,
    initialRect: { width, height: 640 },
  });

  if (wall.isPending)
    return (
      <div
        className="grid grid-cols-4 gap-1.5"
        data-testid="creative-wall-loading"
        aria-busy="true"
      >
        {Array.from({ length: 8 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
          <Skeleton
            key={i}
            className={cn('aspect-square rounded-md', i === 0 && 'col-span-2 row-span-2')}
          />
        ))}
      </div>
    );
  if (wall.isError && !first)
    return (
      <div className="flex flex-col items-start gap-2 text-sm text-muted-foreground" role="alert">
        <span className="flex items-center gap-1.5">
          <AlertCircle className="size-4" aria-hidden />
          {copy.readFailed}
        </span>
        <Button size="sm" variant="outline" onClick={() => void wall.refetch()}>
          {copy.retry}
        </Button>
      </div>
    );
  if (first && first.status !== 'ready')
    return (
      <p className="text-sm text-muted-foreground" data-testid="creative-wall-missing">
        {first.reason}
      </p>
    );
  if (!ready) return null;

  const loading = wall.hasNextPage || wall.isFetchingNextPage;
  return (
    <div
      className="flex min-w-0 flex-col gap-2"
      data-testid="creative-wall"
      data-color-by={colorBy}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{copy.window(ready.window.since, ready.window.until)}</span>
        <ToggleGroup
          value={colorBy}
          onValueChange={(next) => {
            const value = String(next);
            if (value === 'cpa' || value === 'hook_rate') setColorBy(value);
          }}
          size="sm"
          variant="outline"
          aria-label={copy.colorBy}
        >
          <ToggleGroupItem value="cpa">{copy.colorByCpa}</ToggleGroupItem>
          <ToggleGroupItem value="hook_rate">{copy.colorByHook}</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div ref={frame} className="min-w-0">
        <div
          ref={scroller}
          className={cn('relative max-h-[70vh] overflow-y-auto overscroll-contain', className)}
          data-testid="creative-wall-scroll"
        >
          <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((item) => {
              const shelf = shelves[item.index];
              if (!shelf) return null;
              return (
                <div
                  key={item.key}
                  className="absolute inset-x-0 grid"
                  data-testid="creative-shelf"
                  style={{
                    top: item.start,
                    height: shelf.height * cell + (shelf.height - 1) * GAP,
                    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${shelf.height}, ${cell}px)`,
                    gap: GAP,
                  }}
                >
                  {shelf.tiles.map((tile) => {
                    const piece = byKey.get(tile.key);
                    if (!piece) return null;
                    return (
                      <div
                        key={tile.key}
                        className="min-h-0 min-w-0"
                        style={{
                          gridColumn: `${tile.column + 1} / span ${tile.span}`,
                          gridRow: `${tile.row + 1} / span ${tile.span}`,
                        }}
                      >
                        <CreativeTile
                          piece={piece}
                          brandId={brandId}
                          locale={locale}
                          onOpen={setOpen}
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span
          className="flex items-center gap-1.5"
          role="status"
          data-testid="creative-wall-status"
        >
          {loading ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
          {loading
            ? copy.loadingMore(pieces.length, ready.total)
            : copy.shown(pieces.length, ready.total)}
        </span>
        <span>
          {copy.sizeLegend} · {copy.colorLegend} · {copy.fatiguedLegend}
        </span>
      </div>
      {ready.note ? <p className="text-[11px] text-muted-foreground">{ready.note}</p> : null}
      <CreativeCard
        piece={open}
        module={module}
        brandId={brandId}
        locale={locale}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}

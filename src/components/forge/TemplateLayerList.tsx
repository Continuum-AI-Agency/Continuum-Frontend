'use client';

// One layer stack, front first the way every layers panel reads, shared by the layer editor and the
// arrangements panel. Drag a row by its grip, use its forward/backward buttons, or lift it with the
// keyboard (space, arrows, space). The list owns no order: it reports the new front-first order and
// the caller keeps it.

import type { TemplateOperationOrigin } from '@continuum/contracts';
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Shapes,
  Type,
} from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type StackRow = {
  id: number | string;
  label: string;
  detail?: string;
  kind: 'text' | 'shape' | 'composition' | 'artwork' | 'group';
  hidden?: boolean;
  /** Visibility is fixed (a guide or control layer): the eye shows the state but cannot change it. */
  visibilityLocked?: boolean;
  edited?: boolean;
  groupable?: boolean;
};

export function TemplateLayerList({
  label,
  rows,
  selectedId,
  onSelect,
  onReorder,
  onToggleVisible,
  groupSelectionIds,
  onToggleGroupSelection,
}: {
  label: string;
  /** Front first. */
  rows: readonly StackRow[];
  selectedId?: number | string | null;
  onSelect?: (id: number | string) => void;
  /** Omit to show the stack read-only. Receives the whole new order, front first. */
  onReorder?: (order: Array<number | string>, origin: TemplateOperationOrigin) => void;
  onToggleVisible?: (id: number | string, origin: TemplateOperationOrigin) => void;
  groupSelectionIds?: readonly (number | string)[];
  onToggleGroupSelection?: (id: number | string) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = rows.map((row) => row.id);
  const move = (from: number, to: number, origin: TemplateOperationOrigin) => {
    if (onReorder && from !== to && to >= 0 && to < ids.length)
      onReorder(arrayMove(ids, from, to), origin);
  };
  const onDragEnd = ({ active, over, activatorEvent }: DragEndEvent) => {
    if (over)
      move(ids.indexOf(active.id as number | string), ids.indexOf(over.id as number | string), {
        tool: 'Forge layer list',
        gesture: activatorEvent.type === 'keydown' ? 'Keyboard layer reorder' : 'Reorder layers',
      });
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy} disabled={!onReorder}>
        <ol aria-label={label} className="flex flex-col gap-px">
          {rows.map((row, index) => (
            <LayerRow
              key={row.id}
              row={row}
              first={index === 0}
              last={index === rows.length - 1}
              selected={row.id === selectedId}
              movable={!!onReorder}
              onSelect={onSelect}
              onStep={(step) =>
                move(index, index + step, {
                  tool: 'Forge layer list',
                  button: step < 0 ? 'Bring layer forward' : 'Send layer backward',
                })
              }
              onToggleVisible={onToggleVisible}
              groupSelected={groupSelectionIds?.includes(row.id) ?? false}
              onToggleGroupSelection={onToggleGroupSelection}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function LayerRow({
  row,
  first,
  last,
  selected,
  movable,
  onSelect,
  onStep,
  onToggleVisible,
  groupSelected,
  onToggleGroupSelection,
}: {
  row: StackRow;
  first: boolean;
  last: boolean;
  selected: boolean;
  movable: boolean;
  onSelect?: (id: number | string) => void;
  onStep: (step: 1 | -1) => void;
  onToggleVisible?: (id: number | string, origin: TemplateOperationOrigin) => void;
  groupSelected: boolean;
  onToggleGroupSelection?: (id: number | string) => void;
}) {
  const translateUi = useUiTranslations('forge');

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: row.id,
    disabled: !movable,
  });
  const Icon =
    row.kind === 'text'
      ? Type
      : row.kind === 'shape'
        ? Shapes
        : row.kind === 'composition' || row.kind === 'group'
          ? Layers
          : ImageIcon;
  const name = (
    <>
      <span className={cn('block truncate', row.hidden && 'text-muted-foreground')}>
        {row.label}
      </span>
      {row.detail ? (
        <span className="block truncate text-2xs text-muted-foreground">{row.detail}</span>
      ) : null}
    </>
  );
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      data-selected={selected}
      className={cn(
        'group flex min-h-8 items-center gap-1.5 rounded-md px-1 text-xs',
        selected ? 'bg-primary/10 ring-1 ring-primary/30 ring-inset' : 'hover:bg-muted/60',
        isDragging && 'relative z-10 bg-background shadow-md ring-1 ring-border',
      )}
    >
      {movable ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={translateUi('drag_value0_ec7c9477', { value0: String(row.label) })}
          className="h-6 w-4 shrink-0 cursor-grab touch-none p-0 text-muted-foreground hover:text-foreground active:cursor-grabbing"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-3.5" aria-hidden />
        </Button>
      ) : null}
      {row.groupable && onToggleGroupSelection ? (
        <input
          type="checkbox"
          aria-label={translateUi('include_value0_in_group_93f720db', {
            value0: String(row.label),
          })}
          checked={groupSelected}
          onChange={() => onToggleGroupSelection(row.id)}
          className="size-3.5 shrink-0 accent-primary"
        />
      ) : null}
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      {onSelect ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={selected}
          className="h-auto min-w-0 flex-1 justify-start px-1.5 py-1 text-left font-normal hover:bg-transparent focus-visible:ring-1 focus-visible:ring-ring"
          onClick={() => onSelect(row.id)}
        >
          {name}
        </Button>
      ) : (
        <span className="min-w-0 flex-1 py-1">{name}</span>
      )}
      {row.edited ? (
        <span
          className="size-1.5 shrink-0 rounded-full bg-primary"
          role="img"
          aria-label={translateUi('edited_7117f080')}
        />
      ) : null}
      {movable ? (
        <span className="flex shrink-0 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 group-data-[selected=true]:opacity-100">
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={translateUi('bring_value0_forward_f6beb422', { value0: String(row.label) })}
            disabled={first}
            onClick={() => onStep(-1)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={translateUi('send_value0_backward_f0ec2deb', { value0: String(row.label) })}
            disabled={last}
            onClick={() => onStep(1)}
          >
            <ArrowDown aria-hidden />
          </Button>
        </span>
      ) : null}
      {onToggleVisible && !row.visibilityLocked ? (
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={
            row.hidden
              ? translateUi('show_value0_bf682fa5', { value0: String(row.label) })
              : translateUi('hide_value0_e1ddf57b', { value0: String(row.label) })
          }
          onClick={() =>
            onToggleVisible(row.id, {
              tool: 'Forge layer list',
              button: row.hidden ? 'Show layer' : 'Hide layer',
            })
          }
        >
          {row.hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </Button>
      ) : row.hidden ? (
        <EyeOff
          className="size-3.5 shrink-0 text-muted-foreground"
          role="img"
          aria-label={translateUi('hidden_7e6fefff')}
        />
      ) : null}
    </li>
  );
}

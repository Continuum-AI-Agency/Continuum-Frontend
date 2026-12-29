'use client';

// The json-render registry: which component draws each element type a view's spec can name
// (spec.ts). A type missing here cannot be drawn, whatever the JSON says, and json-render keeps each
// element behind its own error boundary, so one piece that fails leaves the others standing.

import type { LiveComposedBlock, LiveComposedBlockKind } from '@continuum/contracts';
import type { ComponentRegistry, ComponentRenderer } from '@json-render/react';
import { useBoundProp } from '@json-render/react';
import { motion, useReducedMotion } from 'motion/react';
import type { ComponentType, ReactNode } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { enterDelay, LIVE_DURATION, LIVE_EASE, LIVE_ENTER_RISE } from '../motion/tokens';
import { CompareBlock, FormBlockView, KpiBlock, Notes, TableBlock, TextBlock } from './blocks';
import { spanOf } from './build';
import {
  ChoicePiece,
  ChoicesPiece,
  FindingsPiece,
  FlowPiece,
  HeatPiece,
  ProgressPiece,
  StepsPiece,
} from './pieces';

/** Grid columns at the width the view actually has (a container query, not the viewport). */
const GRID: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 @xl/view:grid-cols-2',
  3: 'grid-cols-1 @xl/view:grid-cols-2 @4xl/view:grid-cols-3',
};
const SPAN: Record<number, string> = {
  1: '',
  2: '@xl/view:col-span-2',
  3: '@xl/view:col-span-2 @4xl/view:col-span-3',
};
const gridClass = (columns: number) => cn('grid gap-x-6 gap-y-4', GRID[columns]);

/** One grid cell: the block, entering in its place in the reading order. */
function Cell({
  block,
  columns,
  index,
  children,
}: {
  block: LiveComposedBlock;
  columns: number;
  index: number;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        'min-w-0 rounded-lg p-2 transition-colors duration-[var(--live-motion-enter)] hover:bg-[var(--live-surface)]',
        SPAN[spanOf(block, columns)],
      )}
      data-block-id={block.id}
      data-block-kind={block.kind}
      initial={reduce ? false : { opacity: 0, y: LIVE_ENTER_RISE }}
      transition={{
        duration: LIVE_DURATION.enter,
        ease: LIVE_EASE.enter,
        delay: enterDelay(index),
      }}
    >
      {children}
    </motion.div>
  );
}

type Of<K extends LiveComposedBlockKind> = Extract<LiveComposedBlock, { kind: K }>;
type PieceProps<K extends LiveComposedBlockKind> = { block: Of<K>; children?: ReactNode };

/** Every kind the contract allows has a piece: a new kind does not type-check until it is drawn. */
const PIECES: { [K in LiveComposedBlockKind]: ComponentType<PieceProps<K>> } = {
  kpi: KpiBlock,
  form: FormBlockView,
  table: TableBlock,
  compare: CompareBlock,
  text: ({ block }) => <TextBlock body={block.body} />,
  // Its target is not in the view: the note still reads, on its own.
  annotation: ({ block }) => <Notes notes={[block]} testId="live-view-orphan-note" />,
  progress: ProgressPiece,
  heat: HeatPiece,
  flow: FlowPiece,
  steps: StepsPiece,
  findings: FindingsPiece,
  choices: ChoicesPiece,
};

function elementOf<K extends LiveComposedBlockKind>(
  Piece: ComponentType<PieceProps<K>>,
): ComponentRenderer<{ block: Of<K>; index: number; columns: number }> {
  return function ViewElement({ element, children }) {
    const { block, index, columns } = element.props;
    return (
      <Cell block={block} columns={columns} index={index}>
        <Piece block={block}>{children}</Piece>
      </Cell>
    );
  };
}

const View: ComponentRenderer = ({ children }) => (
  <div className="flex min-w-0 flex-col gap-4">{children}</div>
);

const Grid: ComponentRenderer<{ columns: number }> = ({ element, children }) => (
  <div className={gridClass(element.props.columns)} data-columns={element.props.columns}>
    {children}
  </div>
);

const ViewTabs: ComponentRenderer<{ tabs: string[]; value?: string }> = ({
  element,
  bindings,
  children,
}) => {
  const { tabs } = element.props;
  const [value, setValue] = useBoundProp(element.props.value, bindings?.value);
  return (
    <Tabs
      className="min-w-0 gap-3"
      onValueChange={(next) => setValue(String(next))}
      value={value ?? tabs[0]}
    >
      <TabsList className="max-w-full justify-start overflow-x-auto" variant="line">
        {tabs.map((tab) => (
          <TabsTrigger className="flex-none px-2" key={tab} value={tab}>
            {tab}
          </TabsTrigger>
        ))}
      </TabsList>
      {children}
    </Tabs>
  );
};

const Panel: ComponentRenderer<{ label: string; columns: number }> = ({ element, children }) => (
  <div
    aria-label={element.props.label}
    className={gridClass(element.props.columns)}
    data-columns={element.props.columns}
    role="tabpanel"
  >
    {children}
  </div>
);

const Choice: ComponentRenderer<{ label: string }> = ({ element, emit }) => (
  <ChoicePiece label={element.props.label} onPress={() => emit('press')} />
);

export const VIEW_REGISTRY: ComponentRegistry = {
  view: View,
  grid: Grid,
  tabs: ViewTabs,
  panel: Panel,
  choice: Choice,
  kpi: elementOf(PIECES.kpi),
  form: elementOf(PIECES.form),
  table: elementOf(PIECES.table),
  compare: elementOf(PIECES.compare),
  text: elementOf(PIECES.text),
  annotation: elementOf(PIECES.annotation),
  progress: elementOf(PIECES.progress),
  heat: elementOf(PIECES.heat),
  flow: elementOf(PIECES.flow),
  steps: elementOf(PIECES.steps),
  findings: elementOf(PIECES.findings),
  choices: elementOf(PIECES.choices),
} satisfies Record<LiveComposedBlockKind, unknown> & ComponentRegistry;

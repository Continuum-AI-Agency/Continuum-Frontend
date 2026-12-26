import { useTranslations as useUiTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Play, RotateCcwClock, RotateCw, Square } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { type CanvasRunOptions, useCanvasRun } from '../hooks/useCanvasRun';
import { useStudioStore } from '../stores/useStudioStore';
import { RunHistoryDrawer } from './RunHistoryDrawer';
import { RunPriceChip } from './RunPriceChip';

/**
 * Run, Rerun and Abort for the open canvas. Every run executes on the server. With nodes
 * selected, Run runs the selection (and says so); the price chip beside it prices exactly that.
 */
export function Toolbar() {
  const translateUi = useUiTranslations('studio');
  const { run, start, cancel } = useCanvasRun();
  const [starting, setStarting] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const selectedIds = useStudioStore(
    useShallow((state) => state.nodes.filter((node) => node.selected).map((node) => node.id)),
  );
  const runOptions = useMemo<CanvasRunOptions>(
    () => (selectedIds.length > 0 ? { nodeIds: selectedIds } : {}),
    [selectedIds],
  );

  const launch = async (options: CanvasRunOptions = {}) => {
    setStarting(true);
    try {
      await start(options);
    } finally {
      setStarting(false);
    }
  };

  const progressPct = run && run.total > 0 ? (run.done / run.total) * 100 : undefined;

  return (
    <div className="flex gap-2 items-center">
      {!run ? (
        <div className="flex items-center gap-1">
          <Button
            data-tour-id="studio-run-flow"
            variant="default"
            size="sm"
            disabled={starting}
            onClick={() => launch(runOptions)}
          >
            <Play className="w-4 h-4 mr-2" />{' '}
            {selectedIds.length > 0
              ? translateUi('runSelection', { count: selectedIds.length })
              : translateUi('run_flow_63465f6d')}
          </Button>
          <RunPriceChip options={runOptions} />
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-label={translateUi('rerun_all_e3645b88')}
                    variant="destructive"
                    size="icon"
                    className="h-8 w-8"
                    disabled={starting}
                    onClick={() => launch({ rerun: true })}
                  >
                    <RotateCw className="w-4 h-4" />
                  </Button>
                }
              />
              <TooltipContent>
                {translateUi('rerun_all_regenerate_every_node_fro_9dc09be6')}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Button variant="destructive" size="sm" onClick={() => void cancel()}>
            <Square className="w-4 h-4 mr-2" /> {translateUi('abort_7a3a94a8')}
          </Button>
          {progressPct !== undefined && (
            <div className="flex items-center gap-2 w-24">
              <Progress value={progressPct} className="h-2 w-full" />
            </div>
          )}
        </div>
      )}
      <Button
        aria-label={translateUi('history_0e769600')}
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        onClick={() => setHistoryOpen(true)}
      >
        <RotateCcwClock className="w-4 h-4" />
      </Button>
      <RunHistoryDrawer open={historyOpen} onOpenChange={setHistoryOpen} />
    </div>
  );
}

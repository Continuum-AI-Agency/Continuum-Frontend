import { useTranslations as useUiTranslations } from 'next-intl';
import { memo } from 'react';
import { Panel } from '@/components/ai-elements/panel';
import {
  Hand,
  MousePointer2,
  Palette,
  PanelsTopLeft,
  Plus,
  Scissors,
  WandSparkles,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useStartVideoEdit } from '../nodes/timeline/VideoEditMenuItem';
import { useStudioStore } from '../stores/useStudioStore';

export const CanvasTools = memo(function CanvasTools({
  onReview,
  onCreateAction,
  onAdd,
  onConnect,
  onStyles,
  stylesOpen,
}: {
  onReview?: () => void;
  onCreateAction?: () => void;
  onAdd: () => void;
  onConnect?: () => void;
  onStyles: () => void;
  stylesOpen: boolean;
}) {
  const edit = useStartVideoEdit();
  const translateUi = useUiTranslations('studio');

  const interactionMode = useStudioStore((state) => state.interactionMode);
  const setInteractionMode = useStudioStore((state) => state.setInteractionMode);

  return (
    <Panel
      position="top-left"
      className="flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-1 rounded-xl p-1 shadow-sm"
    >
      <ToggleGroup
        spacing={1}
        value={interactionMode}
        onValueChange={(mode: string) => {
          if (mode === 'select' || mode === 'pan') setInteractionMode(mode);
        }}
      >
        <ToggleGroupItem
          value="select"
          className="size-8 p-0"
          aria-label={translateUi('selection_mode_v_3c4db91d')}
          title={translateUi('selection_mode_v_3c4db91d')}
        >
          <MousePointer2 aria-hidden />
        </ToggleGroupItem>
        <ToggleGroupItem
          value="pan"
          className="size-8 p-0"
          aria-label={translateUi('pan_mode_h_2548e741')}
          title={translateUi('pan_mode_h_2548e741')}
        >
          <Hand aria-hidden />
        </ToggleGroupItem>
      </ToggleGroup>
      <Separator orientation="vertical" className="mx-1 data-vertical:h-5" />
      <Button type="button" variant="cta" onClick={onAdd}>
        <Plus aria-hidden />
        {translateUi('addTool')}
      </Button>
      {edit && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => edit()}
          title={translateUi('canvasEditorHint')}
        >
          <Scissors aria-hidden />
          {translateUi('video_editor_d9393765')}
        </Button>
      )}
      {onConnect && (
        <Button type="button" variant="ghost" onClick={onConnect}>
          {translateUi('connectTool')}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        aria-expanded={stylesOpen}
        onClick={onStyles}
        aria-label={translateUi('browse_styles_83e5ad00')}
      >
        <Palette aria-hidden />
        <span className="max-sm:sr-only">{translateUi('styles_3626e7fd')}</span>
      </Button>
      {onReview && (
        <Button variant="ghost" onClick={onReview}>
          <PanelsTopLeft aria-hidden />
          {translateUi('reviewMode')}
        </Button>
      )}
      {onCreateAction && (
        <Button
          variant="ghost"
          title={translateUi('custom_action_title')}
          aria-label={translateUi('custom_action_title')}
          onClick={onCreateAction}
        >
          <WandSparkles aria-hidden />
          <span className="max-xl:sr-only">{translateUi('custom_action_title')}</span>
        </Button>
      )}
    </Panel>
  );
});

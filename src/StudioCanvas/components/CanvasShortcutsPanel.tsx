import { useTranslations as useUiTranslations } from 'next-intl';
import { Panel } from '@/components/ai-elements/panel';
import { Keyboard } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

// The canvas keymap, mirrored from useCanvasKeyboardShortcuts (and React Flow's ⇧F). Static by design —
// there is no shortcut registry to derive it from, so the two are kept in step by hand.
export function CanvasShortcutsPanel() {
  const translateUi = useUiTranslations('studio');

  return (
    <Panel position="bottom-center" className="border-none bg-transparent p-0 shadow-none">
      <Popover>
        <PopoverTrigger
          render={
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-2 bg-background/90 px-2.5 text-xs text-muted-foreground shadow-sm backdrop-blur"
              aria-label={translateUi('show_canvas_keyboard_shortcuts_0433f3ee')}
            >
              <Keyboard className="h-3.5 w-3.5" /> {translateUi('shortcuts_46e978d0')}
            </Button>
          }
        />
        <PopoverContent align="center" side="top" className="w-64 p-3">
          <p className="mb-2 text-xs font-medium text-foreground">
            {translateUi('canvas_shortcuts_263aa1e0')}
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-xs">
            {[
              [translateUi('open_the_add_palette_2c4e6a8b'), 'Tab  /'],
              [translateUi('run_selected_nodes_0a2c4e6f'), 'Enter'],
              [translateUi('run_selected_and_downstream_1b3d5f7a'), '⇧ Enter'],
              [translateUi('copy_selected_nodes_a1c3e5f7'), '⌘ C'],
              [translateUi('paste_nodes_b2d4f6a8'), '⌘ V'],
              [translateUi('cut_selected_nodes_c3e5a7b9'), '⌘ X'],
              [translateUi('duplicate_with_connections_f6b8d0e2'), '⌘ ⇧ D'],
              [translateUi('delete_selected_nodes_d4f6b8c0'), 'Delete'],
              [translateUi('delete_and_keep_the_flow_e5a7c9d1'), '⇧ Delete'],
              [translateUi('undo_a8283ade'), '⌘ Z'],
              [translateUi('redo_74273989'), '⌘ Y'],
              [translateUi('pan_mode_5f7b9d1e'), 'H'],
              [translateUi('select_mode_6a8c0e2f'), 'V'],
              [translateUi('fit_view_7b9d1f3a'), '⇧ F'],
            ].map(([label, shortcut]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>
                  <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-2xs text-foreground">
                    {shortcut}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
        </PopoverContent>
      </Popover>
    </Panel>
  );
}

'use client';

import {
  type CanvasPipelinePort,
  type EditorPipelineConfiguration,
  type EditorProjectSourceSlot,
  ELEMENT_CATEGORIES,
  type ElementCategory,
  isElementPersonCategory,
  type PipelinePortBinding,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { elementCategoryLabel } from '@/components/ai-studio/elements/elementPresentation';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/**
 * What a declared port MEANS to a caller: an input takes a Library asset, an Element or a clip
 * slot of a saved editor project; an image output can come back as an Element candidate.
 * Moved here from the save dialog when publishing became its own view.
 */

export type PipelinePortDirection = 'input' | 'output';
export type PipelineBindings = Record<string, PipelinePortBinding>;
export type EditorPortConfiguration = EditorPipelineConfiguration & {
  slots: EditorProjectSourceSlot[];
};

export const bindingKey = (direction: PipelinePortDirection, portId: string) =>
  `${direction}:${portId}`;

export const canConfigurePipelinePort = (
  direction: PipelinePortDirection,
  port: CanvasPipelinePort,
) =>
  direction === 'input'
    ? ['image', 'video', 'audio', 'media'].includes(port.dataType ?? '')
    : port.dataType === 'image';

export const bindingForPort = (
  direction: PipelinePortDirection,
  port: CanvasPipelinePort,
  bindings: PipelineBindings,
  editorConfigurations: Readonly<Record<string, EditorPortConfiguration>>,
): PipelinePortBinding => {
  const explicit = bindings[bindingKey(direction, port.id)] ?? port.pipelineBinding;
  if (explicit) return explicit;
  const slot = direction === 'input' ? editorConfigurations[port.nodeRef]?.slots[0] : undefined;
  return slot
    ? { kind: 'editor_source', slotId: slot.slotId, mediaKind: slot.mediaKind }
    : { kind: 'asset' };
};

export function PipelinePortBindingEditor({
  direction,
  ports,
  bindings,
  editorConfigurations,
  onChange,
}: {
  direction: PipelinePortDirection;
  ports: CanvasPipelinePort[];
  bindings: PipelineBindings;
  editorConfigurations: Readonly<Record<string, EditorPortConfiguration>>;
  onChange: (key: string, binding: PipelinePortBinding) => void;
}) {
  const translateUi = useUiTranslations('studio');

  const configurable = ports.filter((port) => canConfigurePipelinePort(direction, port));
  if (configurable.length === 0) return null;

  return (
    <div className="mt-2 grid gap-2 border-t border-border/70 pt-2">
      <p className="font-medium text-foreground">
        {direction === 'input'
          ? translateUi('input_meaning_3df44444')
          : translateUi('output_meaning_bf71c714')}
      </p>
      {configurable.map((port) => {
        const key = bindingKey(direction, port.id);
        const binding = bindingForPort(direction, port, bindings, editorConfigurations);
        const label = port.label ?? port.handleId ?? port.id;
        const editorConfiguration =
          direction === 'input' ? editorConfigurations[port.nodeRef] : undefined;
        if (editorConfiguration) {
          return (
            <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <span className="truncate text-muted-foreground">{label}</span>
              {editorConfiguration.slots.length > 0 ? (
                <Select
                  value={binding.kind === 'editor_source' ? binding.slotId : undefined}
                  onValueChange={(slotId) => {
                    const slot = editorConfiguration.slots.find(
                      (candidate) => candidate.slotId === slotId,
                    );
                    if (slot) {
                      onChange(key, {
                        kind: 'editor_source',
                        slotId: slot.slotId,
                        mediaKind: slot.mediaKind,
                      });
                    }
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    className="w-44"
                    aria-label={translateUi('value0_editor_source_slot_5493a10e', {
                      value0: String(label),
                    })}
                  >
                    <SelectValue
                      items={Object.fromEntries(
                        editorConfiguration.slots.map((slot) => [slot.slotId, slot.label]),
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {editorConfiguration.slots.map((slot) => (
                      <SelectItem key={slot.slotId} value={slot.slotId}>
                        {slot.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-danger">
                  {translateUi('no_media_clips_to_replace_02fa30f8')}
                </span>
              )}
            </div>
          );
        }
        const semanticKind =
          binding.kind === 'element_candidate' ? 'element_candidate' : binding.kind;
        const category =
          binding.kind === 'element'
            ? binding.allowedCategories[0]
            : binding.kind === 'element_candidate'
              ? binding.category
              : null;

        return (
          <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="truncate text-muted-foreground">{label}</span>
            <div className="flex items-center gap-1.5">
              <Select
                value={semanticKind}
                onValueChange={(value) =>
                  onChange(
                    key,
                    value === 'asset'
                      ? { kind: 'asset' }
                      : value === 'element'
                        ? { kind: 'element', allowedCategories: ['general'] }
                        : { kind: 'element_candidate', category: 'general' },
                  )
                }
              >
                <SelectTrigger
                  size="sm"
                  className="w-32"
                  aria-label={translateUi('value0_value1_type_45edf808', {
                    value0: String(label),
                    value1: String(direction),
                  })}
                >
                  <SelectValue
                    items={{
                      asset: 'Asset',
                      element: 'Element',
                      element_candidate: 'Element candidate',
                    }}
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="asset">{translateUi('asset_80d298c9')}</SelectItem>
                  {direction === 'input' ? (
                    <SelectItem value="element">{translateUi('element_4e5b548d')}</SelectItem>
                  ) : (
                    <SelectItem value="element_candidate">
                      {translateUi('element_candidate_3e7a96ef')}
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
              {category ? (
                <Select
                  value={category}
                  onValueChange={(value) =>
                    onChange(
                      key,
                      direction === 'input'
                        ? {
                            kind: 'element',
                            allowedCategories: [value as ElementCategory],
                          }
                        : binding.kind === 'element_candidate'
                          ? { ...binding, category: value as ElementCategory }
                          : { kind: 'element_candidate', category: value as ElementCategory },
                    )
                  }
                >
                  <SelectTrigger
                    size="sm"
                    className="w-32"
                    aria-label={translateUi('elementCategoryLabel', { label, direction })}
                  >
                    <SelectValue
                      items={Object.fromEntries(
                        ELEMENT_CATEGORIES.map((category) => [
                          category,
                          elementCategoryLabel(category, translateUi),
                        ]),
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {ELEMENT_CATEGORIES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {elementCategoryLabel(value, translateUi)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              {binding.kind === 'element_candidate' && isElementPersonCategory(binding.category) ? (
                <Input
                  className="h-7 w-48 text-xs"
                  aria-label={translateUi('value0_candidate_rights_note_1c1f010d', {
                    value0: String(label),
                  })}
                  placeholder={translateUi('rights_basis_c272d465')}
                  value={binding.rightsNote ?? ''}
                  onChange={(event) =>
                    onChange(key, {
                      ...binding,
                      rightsNote: event.target.value,
                    })
                  }
                />
              ) : null}
            </div>
          </div>
        );
      })}
      {direction === 'output' &&
      configurable.some(
        (port) => bindings[bindingKey(direction, port.id)]?.kind === 'element_candidate',
      ) ? (
        <p className="text-muted-foreground">
          {translateUi('a_candidate_is_created_only_after_q_881e7a4f')}
        </p>
      ) : null}
    </div>
  );
}

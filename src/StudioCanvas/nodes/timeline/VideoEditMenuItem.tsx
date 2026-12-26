import { useTranslations } from 'next-intl';
import { createContext, useContext } from 'react';
import { Scissors } from '@/components/icons';
import { ContextMenuItem } from '@/components/ui/context-menu';

export const StartContext = createContext<((sourceId?: string) => void) | null>(null);
export const useStartVideoEdit = () => useContext(StartContext);

export function VideoEditMenuItem({ nodeId }: { nodeId?: string }) {
  const edit = useStartVideoEdit();
  const t = useTranslations('studio');
  if (!edit) return null;
  return (
    <ContextMenuItem onClick={() => edit(nodeId)}>
      <Scissors aria-hidden />
      {nodeId ? t('send_to_video_editor_7231e444') : t('video_editor_d9393765')}
    </ContextMenuItem>
  );
}

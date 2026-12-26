import { z } from 'zod';

const bookmark = z.object({
  roomId: z.string().uuid(),
  nodeIds: z.array(z.string().min(1)),
  viewport: z.object({ x: z.number(), y: z.number(), zoom: z.number().positive() }),
});
export type StudioBookmark = z.infer<typeof bookmark>;

export function readStudioBookmark(brandId: string): StudioBookmark | undefined {
  try {
    return bookmark.parse(JSON.parse(sessionStorage.getItem('studio-view:' + brandId) ?? 'null'));
  } catch {
    return undefined;
  }
}

export function rememberStudio(brandId: string, view: StudioBookmark) {
  try {
    sessionStorage.setItem('studio-view:' + brandId, JSON.stringify(bookmark.parse(view)));
    return true;
  } catch {
    return false;
  }
}

export function studioHref(view?: StudioBookmark) {
  return view ? '/ai-studio?roomId=' + view.roomId + '&resume=1' : '/ai-studio';
}

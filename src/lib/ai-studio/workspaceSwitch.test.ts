import { expect, test } from 'bun:test';
import { readStudioBookmark, rememberStudio, studioHref } from './workspaceSwitch';

test('a return from Live restores only the selected brand and never trusts a stored route', () => {
  const view = {
    roomId: 'cccccccc-cccc-4ccc-bccc-cccccccccccc',
    nodeIds: ['n1', 'n2'],
    viewport: { x: 120, y: -40, zoom: 0.8 },
  };
  expect(rememberStudio('test-a', view)).toBe(true);
  expect(readStudioBookmark('test-a')).toEqual(view);
  expect(studioHref(readStudioBookmark('test-b'))).toBe('/ai-studio');
  expect(studioHref(view)).toBe('/ai-studio?roomId=' + view.roomId + '&resume=1');
  sessionStorage.setItem('studio-view:test-a', '{"roomId":"//invalid"}');
  expect(readStudioBookmark('test-a')).toBeUndefined();
  sessionStorage.removeItem('studio-view:test-a');
});

import init, { process_json } from './forge_deckcraft.js';

const ready = init();
let work = Promise.resolve();
self.onmessage = (event) => {
  const { id, request } = event.data;
  work = work.then(async () => {
    try {
      await ready;
      self.postMessage({ id, result: JSON.parse(process_json(JSON.stringify(request))) });
    } catch (error) {
      self.postMessage({ id, error: error instanceof Error ? error.message : 'Presentation engine failed.' });
    }
  });
};

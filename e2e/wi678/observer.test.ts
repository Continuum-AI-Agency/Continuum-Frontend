import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { installObserver, type ObserverHost } from './observer';

type Entry = Record<string, unknown> & { type: string };

const seen: Entry[] = [];
const host = window as unknown as Window & ObserverHost;
const of = (type: string) => seen.filter((entry) => entry.type === type);
const milestones = () => of('milestone').map((entry) => entry.name);
const settle = () => new Promise((resolve) => setTimeout(resolve, 250));

const labelled = (label: string, attributes = '') =>
  `<label for="fact">${label}</label><textarea id="fact" ${attributes}></textarea>`;
const fact = () => document.querySelector('textarea') as HTMLTextAreaElement;

// happy-dom never loads pixels, so a test says how many arrived.
function image(alt: string, naturalWidth: number): HTMLImageElement {
  const element = document.createElement('img');
  element.alt = alt;
  Object.defineProperties(element, {
    complete: { value: true },
    naturalWidth: { value: naturalWidth },
    naturalHeight: { value: naturalWidth },
  });
  return element;
}

const timers: ReturnType<typeof setInterval>[] = [];
const realSetInterval = globalThis.setInterval;

beforeAll(() => {
  // The observer runs for the life of a page; here its timers have to end with the file.
  globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => {
    const timer = realSetInterval(...args);
    timers.push(timer);
    return timer;
  }) as typeof setInterval;
  host.__wi678Emit = (line) => seen.push(JSON.parse(line));
  installObserver({
    information: [{ field: 'overview', label: 'What you do', statement: 'section p' }],
    posts: [
      { post: 'creative_product', image: 'img[alt="Promo"]' },
      { post: 'creative_brand_awareness', image: 'img[alt="Values"]' },
    ],
  });
  globalThis.setInterval = realSetInterval;
});

afterAll(() => {
  for (const timer of timers) clearInterval(timer);
  host.__wi678Emit = undefined;
  document.body.innerHTML = '';
});

beforeEach(async () => {
  document.body.innerHTML = '';
  await settle();
  seen.length = 0;
});

test('times the first input, the submit, and the first real change after it, once each', async () => {
  document.body.innerHTML = '<form><textarea></textarea></form><p style="opacity:1">ambient</p>';
  const form = document.querySelector('form') as HTMLFormElement;
  form.querySelector('textarea')?.dispatchEvent(new window.Event('input', { bubbles: true }));
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  expect(milestones()).toEqual(['input_started', 'input_submitted']);
  seen.length = 0;

  // A moving background is not an answer to a click.
  document.querySelector('p')?.setAttribute('style', 'opacity:0.9');
  await settle();
  expect(milestones()).toEqual([]);

  form.setAttribute('aria-busy', 'true');
  await settle();
  form.setAttribute('aria-busy', 'false');
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  expect(milestones()).toEqual(['input_acknowledged']);
});

test('reports a labelled field when we fill it, and says whether it can be corrected', async () => {
  document.body.innerHTML = labelled('Add a link');
  fact().value = 'Not a brand fact';
  await settle();
  expect(of('information')).toEqual([]);

  document.body.innerHTML = labelled('What you do');
  await settle();
  expect(of('information')).toEqual([]);
  // React sets the value without touching the document.
  fact().value = 'Makes trail journals';
  await settle();
  document.body.innerHTML = labelled('What you do', 'readonly');
  fact().value = 'Makes trail maps';
  await settle();
  expect(of('information').map(({ text, actionable }) => [text, actionable])).toEqual([
    ['Makes trail journals', true],
    ['Makes trail maps', false],
  ]);
});

test('reports a sentence, and whether it comes with something to answer', async () => {
  document.body.innerHTML =
    '<section><p>Makes trail kites</p><button disabled>Yes</button></section>';
  await settle();
  document.body.innerHTML = '<section><p>Makes trail tents</p><button>Yes</button></section>';
  await settle();
  // The folded field says the same thing, so it is not told twice.
  document.body.insertAdjacentHTML('beforeend', labelled('What you do'));
  fact().value = 'Makes trail tents';
  await settle();
  expect(of('information').map(({ text, actionable }) => [text, actionable])).toEqual([
    ['Makes trail kites', false],
    ['Makes trail tents', true],
  ]);
});

test('does not see a post that is still behind its mask', async () => {
  const reveal = document.createElement('div');
  reveal.dataset.reveal = 'resolving';
  reveal.append(image('Values', 1024));
  document.body.append(reveal);
  await settle();
  expect(of('post_visible')).toEqual([]);
  reveal.dataset.reveal = 'whole';
  await settle();
  expect(of('post_visible')).toMatchObject([{ post: 'creative_brand_awareness' }]);
});

test('sees a post only once its pixels have arrived', async () => {
  document.body.append(image('Promo', 0));
  await settle();
  expect(of('post_visible')).toEqual([]);

  document.body.replaceChildren(image('Promo', 1024));
  await settle();
  expect(of('post_visible')).toMatchObject([{ post: 'creative_product', width: 1024 }]);
});

test('reports an alert the customer sees, once', async () => {
  document.body.innerHTML = '<div role="alert">We could not read that site.</div>';
  await settle();
  document.body.append(document.createElement('hr'));
  await settle();
  expect(of('error')).toMatchObject([{ source: 'alert', detail: 'We could not read that site.' }]);
});

// Last: an edited field stays the customer's own for the life of the page.
test('never takes what the customer wrote for something we told them', async () => {
  document.body.innerHTML = labelled('What you do');
  fact().value = 'We answer every customer ourselves.';
  fact().dispatchEvent(new window.Event('input', { bubbles: true }));
  await settle();
  expect(of('information')).toEqual([]);
});

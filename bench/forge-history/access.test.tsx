// The rubric v2.1 `access` measurement (access.ts) against hand-built DOM: what a role-and-name query
// finds, whether a refusal sits in a live region, and where focus ends up.
import { afterEach, describe, expect, test } from 'bun:test';
import { announced, describeControl, focusOf, refusalBox, refusalShown } from './access';

const mount = (html: string) => {
  document.body.innerHTML = html;
  return document.body;
};
const el = (selector: string) => document.querySelector(selector) as HTMLElement;
afterEach(() => {
  document.body.innerHTML = '';
});

describe('describeControl', () => {
  test('a named, enabled, unique button is reachable by role and name', () => {
    mount('<section aria-label="Releases"><button id="go">Release this version</button></section>');
    expect(describeControl(el('#go'))).toEqual({
      name: 'Release this version',
      role: 'button',
      reachable: true,
    });
  });

  test('an icon-only button has a role but no name, so no query can reach it', () => {
    mount('<button id="icon"><svg aria-hidden="true"></svg></button>');
    expect(describeControl(el('#icon'))).toEqual({ name: '', role: 'button', reachable: false });
  });

  test('aria-label names a control', () => {
    mount('<input id="t" aria-label="Title for the fork" />');
    expect(describeControl(el('#t'))).toEqual({
      name: 'Title for the fork',
      role: 'textbox',
      reachable: true,
    });
  });

  test('a select named by its wrapping label is a combobox', () => {
    mount('<label>Take updates <select id="s"><option>merge</option></select></label>');
    expect(describeControl(el('#s'))).toMatchObject({ role: 'combobox', reachable: true });
    expect(describeControl(el('#s')).name).toStartWith('Take updates');
  });

  test('two controls with one role and name: the query does not find exactly this one', () => {
    mount('<ul><li><button id="a">Merge</button></li><li><button id="b">Merge</button></li></ul>');
    expect(describeControl(el('#b'))).toEqual({ name: 'Merge', role: 'button', reachable: false });
  });

  test('a disabled control is found but not reachable', () => {
    mount('<button id="d" disabled>Save</button>');
    expect(describeControl(el('#d'))).toEqual({ name: 'Save', role: 'button', reachable: false });
  });

  test('a control hidden from the tree is not reachable', () => {
    mount('<div aria-hidden="true"><button id="h">Archive</button></div>');
    expect(describeControl(el('#h'))).toEqual({
      name: 'Archive',
      role: 'button',
      reachable: false,
    });
  });

  test('an unnamed radio of a conflict picker', () => {
    mount('<input type="radio" id="r" name="side" value="theirs" />');
    expect(describeControl(el('#r'))).toEqual({ name: '', role: 'radio', reachable: false });
  });
});

describe('announced', () => {
  test('a refusal inside role=alert is announced', () => {
    const root = mount(
      '<section><div role="alert"> <code>BRANCH_PROTECTED</code> <span>This branch is protected</span></div></section>',
    );
    expect(announced(root, ['BRANCH_PROTECTED'])).toBe(true);
  });

  test('a refusal inside role=status or aria-live=polite is announced', () => {
    expect(announced(mount('<div role="status"><p>NOT_A_FORK</p></div>'), ['NOT_A_FORK'])).toBe(
      true,
    );
    expect(announced(mount('<p aria-live="polite">Upstream gone</p>'), ['Upstream gone'])).toBe(
      true,
    );
  });

  test('a refusal in plain text is not announced', () => {
    const root = mount('<section><p class="text-destructive">RELEASE_EXISTS</p></section>');
    expect(announced(root, ['RELEASE_EXISTS'])).toBe(false);
  });

  test('aria-live=off silences a refusal even inside an alert', () => {
    const root = mount('<div role="alert"><p aria-live="off">MERGE_CONFLICT</p></div>');
    expect(announced(root, ['MERGE_CONFLICT'])).toBe(false);
  });

  test('a refusal not shown at all is not announced', () => {
    expect(announced(mount('<div role="alert">Something else</div>'), ['NO_SUCH_CODE'])).toBe(
      false,
    );
  });

  test('the deepest element holding the text is the one found', () => {
    const root = mount('<div id="box"><span id="code">STALE_HEAD</span> Try again</div>');
    expect(refusalShown(root, ['STALE_HEAD']).map((e) => e.id)).toEqual(['code']);
  });
});

describe('focusOf', () => {
  test('focus on body is lost', () => {
    mount('<section id="answer"><button>Save</button></section>');
    (document.activeElement as HTMLElement | null)?.blur();
    expect(focusOf(document, el('#answer'), [])).toBe('lost');
  });

  test('focus on a control that then left the document is lost', () => {
    mount('<section id="answer"><button id="go">Release this version</button></section>');
    el('#go').focus();
    el('#go').remove();
    expect(focusOf(document, el('#answer'), [])).toBe('lost');
  });

  test('focus inside the answer region is result', () => {
    mount('<section id="answer"><button id="go">Release this version</button></section>');
    el('#go').focus();
    expect(focusOf(document, el('#answer'), [])).toBe('result');
  });

  test("focus inside the refusal's region is refusal", () => {
    const root = mount(
      '<section id="answer"><button id="go">Release</button><div role="alert"><code>RELEASE_EXISTS</code><button id="retry">Retry</button></div></section>',
    );
    el('#retry').focus();
    const boxes = refusalShown(root, ['RELEASE_EXISTS']).map(refusalBox);
    expect(focusOf(document, el('#answer'), boxes)).toBe('refusal');
  });

  test('focus left on the pressed control beside a refusal is result, not refusal', () => {
    const root = mount(
      '<section id="answer"><button id="go">Release</button><div role="alert"><code>RELEASE_EXISTS</code></div></section>',
    );
    el('#go').focus();
    const boxes = refusalShown(root, ['RELEASE_EXISTS']).map(refusalBox);
    expect(focusOf(document, el('#answer'), boxes)).toBe('result');
  });

  test('focus outside both regions is unreported', () => {
    mount('<nav><a id="away" href="#x">Elsewhere</a></nav><section id="answer"></section>');
    el('#away').focus();
    expect(focusOf(document, el('#answer'), [])).toBeNull();
  });
});

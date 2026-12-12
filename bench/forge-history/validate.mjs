#!/usr/bin/env bun
// Validates every case file the last driver run wrote (.last-run.json) against the git-library
// case contract (template-forge bench/git-library/CONTRACT.md) and prints counts per family.
// Exits 1 when a case breaks the contract or an operation L01-L27 has no case.
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, familyOf, OPS } from './ops.ts';

const here = dirname(fileURLToPath(import.meta.url));
const run = JSON.parse(readFileSync(join(here, '.last-run.json'), 'utf8'));

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v) => typeof v === 'string';
const isStatus = (v) => v === null || Number.isInteger(v);

/** The contract's required fields, as a list of what is wrong with one case. */
function problems(c, file) {
  const out = [];
  const need = (ok, what) => ok || out.push(what);
  need(c.contract === 'git-library-case/1', 'contract');
  need(c.surface === 'web', 'surface');
  need(OPS.includes(c.op), 'op');
  for (const f of ['scenario', 'role', 'templateId']) need(isString(c[f]) && c[f], f);
  need(
    basename(file) === `${c.op}.${c.role}.${String(c.templateId).slice(0, 8)}.json`,
    'file name is <op>.<role>.<id8>.json',
  );
  need(isObject(c.reach) && typeof c.reach.bound === 'boolean', 'reach.bound');
  need(c.reach?.bound ? isString(c.reach.control) : c.reach?.control === null, 'reach.control');
  need(Array.isArray(c.steps), 'steps');
  if (c.reach && !c.reach.bound) need(c.steps?.length === 0, 'an unbound case has no steps');
  (c.steps ?? []).forEach((s, i) => {
    need(
      isObject(s.request) &&
        isString(s.request.method) &&
        'action' in s.request &&
        isObject(s.request.query),
      `steps[${i}].request`,
    );
    need(
      isObject(s.answer) && isStatus(s.answer.status) && 'code' in s.answer,
      `steps[${i}].answer`,
    );
    need(
      isObject(s.shown) &&
        isString(s.shown.text) &&
        Array.isArray(s.shown.codes) &&
        Array.isArray(s.shown.actions),
      `steps[${i}].shown`,
    );
  });
  need(
    Array.isArray(c.writes) && c.writes.every((w) => isString(w.method) && isString(w.url)),
    'writes',
  );
  need(c.error === null || isString(c.error), 'error');
  // Rubric v2.1 (contract.mjs checkAccess): every case this driver writes carries its access evidence.
  const a = c.access;
  need(isObject(a), 'access');
  need(
    Array.isArray(a?.controls) &&
      a.controls.every(
        (k) =>
          isObject(k) && isString(k.name) && isString(k.role) && typeof k.reachable === 'boolean',
      ),
    'access.controls',
  );
  need(a?.announced === null || typeof a?.announced === 'boolean', 'access.announced');
  need(['result', 'refusal', 'lost', null].includes(a?.focus), 'access.focus');
  return out;
}

const rows = Object.fromEntries(
  Object.keys(FAMILIES).map((f) => [
    f,
    { cases: 0, bound: 0, steps: 0, 'fixture-missing': 0, writes: 0, 'off-graph': 0, errors: 0 },
  ]),
);
const invalid = [];
const covered = new Set();
const access = { controls: 0, reachable: 0, unnamed: 0, refused: 0, announced: 0, focus: {} };
for (const file of run.written) {
  const c = JSON.parse(readFileSync(file, 'utf8'));
  const wrong = problems(c, file);
  if (wrong.length) invalid.push(`${basename(file)}: ${wrong.join(', ')}`);
  covered.add(c.op);
  const row = rows[familyOf(c.op)];
  row.cases += 1;
  row.bound += c.reach?.bound ? 1 : 0;
  row.steps += c.steps?.length ?? 0;
  row['fixture-missing'] += (c.steps ?? []).filter(
    (s) => s.answer?.code === 'fixture-missing',
  ).length;
  row.writes += c.writes?.length ?? 0;
  // The one-graph gate (rubric v1.3, backend.mjs ROUTES): a write goes to /vcs/*, or to the
  // Backend's release routes, which move forge-store's release head.
  row['off-graph'] += (c.writes ?? []).filter(
    (w) => !/\/api\/ai-studio\/templates\/[^/]+\/(vcs\/|releases(\/rollback)?$)/.test(w.url),
  ).length;
  row.errors += c.error ? 1 : 0;
  // Malformed evidence is already reported by problems(); only well-formed controls are counted.
  for (const k of Array.isArray(c.access?.controls) ? c.access.controls.filter((k) => k && typeof k === 'object') : []) {
    access.controls += 1;
    access.reachable += k.reachable ? 1 : 0;
    access.unnamed += k.name && k.role ? 0 : 1;
  }
  access.refused += c.access?.announced === null || c.access?.announced === undefined ? 0 : 1;
  access.announced += c.access?.announced === true ? 1 : 0;
  if (c.reach?.bound) access.focus[c.access?.focus] = (access.focus[c.access?.focus] ?? 0) + 1;
}
const uncovered = OPS.filter((op) => !covered.has(op));
// One case per (operation, template): a file named twice would have overwritten a template's case.
const distinct = new Set(run.written.map((file) => basename(file))).size;
const short = run.expected - distinct;

console.log(`fixtures ${run.fixtures}${run.sample ? ' (SAMPLE: not recorded)' : ''}`);
console.log(`cases    ${run.cases}  split=${run.split}  roles=${run.roles.join(',')}`);
console.table(rows);
const total = Object.values(rows).reduce(
  (t, r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, (t[k] ?? 0) + v])),
  {},
);
console.log(
  `total: ${total.cases} cases, ${total.bound} bound, ${total.steps} steps, ${total['fixture-missing']} fixture-missing, ` +
    `${total.writes} writes (${total['off-graph']} off-graph), ${total.errors} with error; ` +
    `ops covered ${covered.size}/${OPS.length}; contract-valid ${run.written.length - invalid.length}/${run.written.length}`,
);
console.log(
  `access: ${access.controls} controls (${access.reachable} reachable, ${access.unnamed} without role or name); ` +
    `${access.announced}/${access.refused} refused cases announced; focus ${Object.entries(
      access.focus,
    )
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')}`,
);
for (const line of invalid) console.log(`INVALID ${line}`);
if (uncovered.length) console.log(`NO CASE for ${uncovered.join(', ')}`);
console.log(`cases per (op, template): ${distinct} distinct of ${run.expected} expected`);
if (short) console.log(`MISSING ${short} (op, template) cases`);
process.exit(invalid.length || uncovered.length || short ? 1 : 0);

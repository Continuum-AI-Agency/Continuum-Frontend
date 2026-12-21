// Writes bench/forge-history/sample-fixtures from a template-forge scenario manifest, with answers
// shaped like forge-store's (rust/forge-store/src/server.rs). A stopgap until record.mjs writes the
// recorded fixtures: node make-sample-fixtures.mjs <tf>/bench/git-library/runs/<id>/manifest.json sample-fixtures
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [manifestPath, out] = process.argv.slice(2);
const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
const byId = (id) => m.templates.find((t) => t.id === id);
const split = (id) => (BigInt('0x' + createHash('sha256').update(id).digest('hex')) % 3n === 0n ? 'test' : 'train');
const ok = (data, status = 200) => ({ status, body: { schema: 'forge-api/v1', ok: true, data } });
const err = (status, code, message) => ({ status, body: { schema: 'forge-api/v1', ok: false, errors: [{ code, message, retryable: false }] } });
const by = 'climb-git-library-author';
const at = (i) => new Date(Date.UTC(2026, 11, 10, 21, 30, i)).toISOString();
// Graph newest first; chain is oldest → newest; refs pinned on ids.
const graph = (chain, refs = {}, merges = {}) => ok({
  versions: chain.map((id, i) => ({ id, parent: i ? chain[i - 1] : null, merge: merges[id] ?? null, by, at: at(i), refs: Object.entries(refs).filter(([, v]) => v === id).map(([r]) => r) })).reverse(),
});
const notFork = (id) => err(422, 'NOT_A_FORK', `${id} was not forked from a template`);
const noProposals = ok({ proposals: [] });
const sets = [];
const add = (scenario, role, id, answers) => sets.push({ scenario, role, id, answers });

const s1 = byId('95e9ce41-48b5-43ea-a126-0dd6f528e941');
const c1 = ['v0', 'v1', 'v2', 'v3', 'v4'].map((k) => s1.versions[k]);
add('S1', 'linear', s1.id, {
  'GET graph?limit=200': graph(c1, { published: c1[4] }),
  'GET proposals?state=open': noProposals,
  'GET upstream': notFork(s1.id),
  // forge-store's diff: semantic carries comps/slots (no ops list), ops is the opsets on the path,
  // files is an object of added/removed/changed lists.
  [`GET diff?from=${c1[0]}&preview=inline&to=${c1[4]}`]: ok({
    templateId: s1.id, from: { id: c1[0] }, to: { id: c1[4] },
    files: { added: [], removed: [], changed: [{ path: 'template.aep' }], renamed: [], copied: [], unchanged: [] },
    semantic: { comps: { added: [], removed: [], changed: [s1.comp] }, slots: { added: [], removed: [], renamed: [] } },
    ops: c1.slice(1).map((v) => ({ version: v, ops: null, derived: true })),
    visual: null,
  }),
});

const s2 = byId('f49a4189-3e42-41a0-9b68-8ba3cdbea47b');
const v2 = s2.versions;
add('S2', 'branches', s2.id, {
  'GET graph?limit=200': ok({ versions: [
    { id: v2.published, parent: v2.v0, merge: null, by, at: at(3), refs: ['published'] },
    { id: v2.conflicting, parent: v2.v0, merge: null, by, at: at(2), refs: [s2.refs['climb-conflicting']] },
    { id: v2.ok, parent: v2.v0, merge: null, by, at: at(1), refs: [s2.refs['climb-mergeable']] },
    { id: v2.v0, parent: null, merge: null, by, at: at(0), refs: [] },
  ] }),
  'GET proposals?state=open': noProposals,
  'GET upstream': notFork(s2.id),
});

const s3 = byId('1acb24a2-3d5a-4335-82d6-18156cdd45ed');
add('S3', 'parent', s3.id, {
  'GET graph?limit=200': graph([s3.versions.v0, s3.versions.update], { published: s3.versions.update }),
  'GET proposals?state=open': noProposals,
  'GET upstream': notFork(s3.id),
});
const upstream = (id, state, published) => ok({ templateId: id, parent: s3.id, latest: s3.versions.update, tracked: 'published', published, policy: 'ask', declined: state === 'declined' ? s3.versions.update : null, state });
const clean = byId('57d7dde4-199e-43bb-92e0-8583619e2a55');
add('S3', 'fork-clean', clean.id, {
  'GET graph?limit=200': graph([s3.versions.v0], { published: s3.versions.v0 }),
  'GET proposals?state=open': noProposals,
  'GET upstream': upstream(clean.id, 'available', s3.versions.v0),
  'POST pull': [ok({ state: 'fast-forward', head: s3.versions.update, proposal: '9de4cb40-a756-42bc-afb1-c0096f61192b' })],
  'PUT upstream': [upstream(clean.id, 'declined', s3.versions.v0)],
});
const worked = byId('fe0c17dc-7601-4953-989e-d06d8f58b1e1');
add('S3', 'fork-worked', worked.id, {
  'GET graph?limit=200': graph([s3.versions.v0, worked.versions.own], { published: worked.versions.own }),
  'GET proposals?state=open': noProposals,
  'GET upstream': upstream(worked.id, 'available', worked.versions.own),
  'POST pull': [err(409, 'NOT_FAST_FORWARD', 'published has work upstream.published lacks: pull with merge or rebase')],
  'PUT upstream': [upstream(worked.id, 'declined', worked.versions.own)],
});

const s4 = byId('bc370007-43a2-4881-9dbc-99708488102d');
const fork = byId('4863e520-70c8-431c-a72e-c65eb9527b8e');
const target = `comp:${s4.comp}/layer:${s4.x.layer}/prop:Source Text`;
add('S4', 'proposals', s4.id, {
  'GET graph?limit=200': ok({ versions: [
    { id: s4.versions.conflict, parent: s4.versions.v0, merge: null, by, at: at(2), refs: [s4.refs['climb-proposal-conflict']] },
    { id: s4.versions.clean, parent: s4.versions.v0, merge: null, by, at: at(1), refs: [s4.refs['climb-proposal-clean']] },
    { id: s4.versions.v0, parent: null, merge: null, by, at: at(0), refs: ['published'] },
  ] }),
  'GET proposals?state=open': ok({ proposals: [
    { id: s4.proposals.clean, title: 'S4 clean proposal', from: s4.refs['climb-proposal-clean'], into: 'published', state: 'open', approved: false },
    { id: s4.proposals.conflict, title: 'S4 conflicting proposal', from: s4.refs['climb-proposal-conflict'], into: 'published', state: 'open', approved: false },
    { id: s4.proposals.cross, title: 'S4 proposal from a fork', from: { templateId: fork.id, ref: 'published' }, into: 'published', state: 'open', approved: false },
  ] }),
  'GET upstream': notFork(s4.id),
  'POST merges/preview': [
    ok({ into: 'published', from: s4.refs['climb-proposal-clean'], conflicts: [], previewToken: 'sample-preview-clean' }),
    ok({ into: 'published', from: s4.refs['climb-proposal-conflict'], conflicts: [{ target, base: s4.x.text, ours: 'S4 proposal', theirs: 'S4 other proposal' }], previewToken: 'sample-preview-conflict' }),
    ok({ into: 'published', from: 'published', conflicts: [], previewToken: 'sample-preview-cross' }),
  ],
  [`POST proposals/${s4.proposals.clean}/merge`]: [ok({ id: s4.proposals.clean, state: 'merged' })],
  [`POST proposals/${s4.proposals.conflict}/merge`]: [ok({ id: s4.proposals.conflict, state: 'merged' })],
  [`POST proposals/${s4.proposals.cross}/merge`]: [err(409, 'APPROVAL_REQUIRED', "published is protected: published's head needs an approval")],
});
add('S4', 'proposals-source', fork.id, {
  'GET graph?limit=200': graph([s4.versions.v0, fork.versions.own], { published: fork.versions.own }),
  'GET proposals?state=open': noProposals,
  'GET upstream': ok({ templateId: fork.id, parent: s4.id, latest: s4.versions.v0, tracked: 'published', published: fork.versions.own, policy: 'ask', declined: null, state: 'current' }),
});

const s5 = byId('a17a3ab5-d7a4-4b55-8994-5c215888adec');
const v5 = s5.versions;
add('S5', 'culprit', s5.id, {
  'GET graph?limit=200': ok({ versions: [
    { id: v5.merge, parent: v5.culprit, merge: v5.other, by, at: at(3), refs: ['published'] },
    { id: v5.other, parent: v5.v0, merge: null, by, at: at(2), refs: [s5.refs['climb-culprit']] },
    { id: v5.culprit, parent: v5.v0, merge: null, by, at: at(1), refs: [] },
    { id: v5.v0, parent: null, merge: null, by, at: at(0), refs: [] },
  ] }),
  'GET proposals?state=open': noProposals,
  'GET upstream': notFork(s5.id),
});

const roles = {};
for (const s of sets) {
  mkdirSync(`${out}/${s.scenario}`, { recursive: true });
  roles[s.role] = { scenario: s.scenario, templateId: s.id };
  writeFileSync(`${out}/${s.scenario}/${s.role}.json`, JSON.stringify({
    contract: 'git-library-fixture/1', sample: true, scenario: s.scenario, role: s.role, templateId: s.id, assetId: s.id, split: split(s.id), answers: s.answers,
  }, null, 2) + '\n');
}
writeFileSync(`${out}/index.json`, JSON.stringify({ contract: 'git-library-fixture/1', sample: true, from: m.run, roles }, null, 2) + '\n');
console.log(Object.entries(roles).map(([r, v]) => r + ':' + split(v.templateId)).join(' '));

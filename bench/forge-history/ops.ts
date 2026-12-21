// The web surface's operations L01-L27 for the git-library climb: which History control each one
// has today, and how the driver works it. Role and family tables are copied from
// template-forge bench/git-library/grade.mjs (CASES, FAMILIES); that file is the source.

export type OpId = `L${string}`;

/** grade.mjs CASES: the scenario roles each operation is graded on, one case per role template. */
export const ROLES: Record<string, string[]> = {
  L01: ['linear'],
  L02: ['linear'],
  L03: ['linear'],
  L04: ['linear'],
  L05: ['linear'],
  L08: ['linear'],
  L09: ['linear'],
  L11: ['linear'],
  L26: ['linear'],
  L27: ['linear'],
  L06: ['branches'],
  L07: ['branches'],
  L10: ['branches'],
  L12: ['branches'],
  L13: ['branches'],
  L25: ['branches'],
  L14: ['parent'],
  L15: ['fork-clean'],
  L16: ['fork-clean'],
  L17: ['fork-clean', 'fork-worked'],
  L18: ['fork-worked', 'offline'],
  L19: ['fork-worked'],
  L20: ['fork-clean', 'fork-worked'],
  L21: ['proposals'],
  L22: ['proposals', 'branches'],
  L24: ['proposals', 'branches'],
  L23: ['culprit'],
};

/** grade.mjs FAMILIES. */
export const FAMILIES: Record<string, string[]> = {
  core: ['L01', 'L02', 'L03', 'L04', 'L09'],
  visual: ['L05'],
  branches: ['L06', 'L07', 'L08'],
  'merge-revert': ['L10', 'L11'],
  proposals: ['L21'],
  'fork-pull': ['L13', 'L14', 'L16', 'L17', 'L19'],
  inbox: ['L20'],
  'blame-comments': ['L22', 'L23'],
  'sync-client': ['L15', 'L18'],
  'cherry-pick-stash': ['L12', 'L25'],
  'protect-reflog-search': ['L24', 'L26', 'L27'],
};

export const familyOf = (op: string) =>
  Object.entries(FAMILIES).find(([, ops]) => ops.includes(op))?.[0] ?? 'unknown';

/** The History region an operation lives in: a section's aria-label key, or the upstream banner. */
export type Region = { section: string } | { banner: true };

/** How the driver works an operation through the panel's own controls. */
export type Drive =
  | { kind: 'open' }
  | { kind: 'compare' }
  /** Press Merge on each proposal; with `details`, first open what the first unproposed branch brings in. */
  | { kind: 'merge-proposals'; details?: true }
  /**
   * A branch merge both ways (record.mjs L10): Update from published on the `conflicting` branch,
   * taking the incoming side of each part, then Merge into published on the `mergeable` one.
   */
  | { kind: 'merge-branches'; update: string; merge: string }
  | { kind: 'banner'; press: Array<'take' | 'decline'> }
  /**
   * Type a name and press Create branch (record.mjs makes `climb-new-branch` from published), then
   * open the first branch row's Details: the list says what each branch would bring in on demand.
   */
  | { kind: 'branch-create'; name: string }
  /** Press Archive on the named branch's row (record.mjs archives `climb-mergeable`), else the first. */
  | { kind: 'branch-archive'; name: string }
  /** Press View on the first row (published), then on every branch after it. */
  | { kind: 'branch-switch' }
  /** Type a title and press Fork this template (record.mjs forks with `climb:git-library: a fork`). */
  | { kind: 'fork'; title: string }
  /** Press Check for updates. */
  | { kind: 'fetch' }
  /**
   * Pick a mode and press Take the update now; when it is refused as not a fast-forward, press the way
   * offered for `then`, and when that conflicts, take the update's side of each part.
   */
  | { kind: 'pull'; mode: 'ff-only' | 'merge' | 'rebase'; then: 'merge' | 'rebase' }
  /** Pick an upstream policy and press Save (record.mjs sets `pinned`). */
  | { kind: 'policy'; policy: 'notify' | 'auto' | 'pinned' }
  /** Press Undo this change on the first version row that offers it (the newest). */
  | { kind: 'revert' }
  /** Press Release this version: published, to the first target the Backend offers. */
  | { kind: 'release' }
  /** Type a comment and press Comment, on published as a whole (record.mjs comments on its head). */
  | { kind: 'comment'; body: string }
  /** Press Find what broke it on the first layer (the one record.mjs's S5 check failed on). */
  | { kind: 'culprit' }
  /** Uncheck every protected version and press Save (record.mjs turns protection off). */
  | { kind: 'unprotect' }
  /**
   * Press Preview with the defaults (the newest change published lacks, onto published), then take the
   * change's side of each conflicting part or press Copy it; a protected ref offers Propose instead.
   */
  | { kind: 'cherry-pick' }
  /** Press Put aside, then Preview and Apply (the stash's side of each conflict) and Drop on the first. */
  | { kind: 'stash' }
  /** Press Undo this move on the first move that offers it (the newest); a protected ref: Propose instead. */
  | { kind: 'reflog-undo' }
  /** Type `q` and press Search, then Open on the first result that offers it. */
  | { kind: 'search'; q: string };

export type BoundOp = {
  control: string;
  region: Region;
  /**
   * The closed section (history/fold.tsx) the driver opens first, by its heading: the region's own
   * section unless the region sits inside another one (Compare and Visual compare are in Versions).
   */
  fold?: string;
  drive: Drive;
  /** The requests the operation needs that no control sends today (drivers.mjs WEB_NEEDS). */
  missing: string[];
};

const VERSIONS = { section: 'versions_f89ea270' };
const COMPARE = { section: 'compare_e888155d' };
const VISUAL = { section: 'visual_compare_eedeea61' };
const PROPOSALS = { section: 'proposals_834cfc1e' };
const BRANCHES = { section: 'branches_2eee037c' };
const FORK = { section: 'fork_and_upstream_dc4d856a' };
const RELEASES = { section: 'releases_1a6f7cae' };
const BLAME = { section: 'who_changed_what_92f4a9cd' };
const COMMENTS = { section: 'comments_355f79f2' };
const PROTECTION = { section: 'protection_0e97ad02' };
const PICK = { section: 'copy_a_change_onto_a_branch_bee67d07' };
const STASH = { section: 'work_put_aside_26b2fcf5' };
const REFLOG = { section: 'where_each_branch_moved_8a0b1d06' };
const SEARCH = { section: 'search_history_df165949' };

/** Operations with a control in the History panel today; every other one is unbound. */
export const BOUND: Record<string, BoundOp> = {
  L03: {
    control: 'History tab › Versions',
    region: VERSIONS,
    drive: { kind: 'open' },
    missing: [],
  },
  L04: {
    control: 'History tab › Versions › pick two › Compare',
    region: COMPARE,
    fold: VERSIONS.section,
    drive: { kind: 'compare' },
    missing: [],
  },
  L05: {
    control: 'History tab › Versions › pick two › Visual compare',
    region: VISUAL,
    fold: VERSIONS.section,
    drive: { kind: 'compare' },
    missing: [],
  },
  L06: {
    control: 'History tab › Branches › Create branch; Details',
    region: BRANCHES,
    drive: { kind: 'branch-create', name: 'climb-new-branch' },
    missing: [],
  },
  L07: {
    control: 'History tab › Branches › Archive',
    region: BRANCHES,
    drive: { kind: 'branch-archive', name: 'climb-mergeable' },
    missing: [],
  },
  L08: {
    control: 'History tab › Branches › View',
    region: BRANCHES,
    drive: { kind: 'branch-switch' },
    // The Backend's /vcs passthrough (PASS) has no refs/*, so the switch reads the graph it has.
    missing: ['GET refs/:ref'],
  },
  L11: {
    control: 'History tab › Versions › Undo this change',
    region: VERSIONS,
    drive: { kind: 'revert' },
    missing: [],
  },
  L10: {
    control:
      'History tab › Branches › Update from published (conflict picker); Merge into published',
    region: BRANCHES,
    drive: { kind: 'merge-branches', update: 'climb-conflicting', merge: 'climb-mergeable' },
    missing: [],
  },
  L14: {
    control: 'History tab › Fork and upstream › Fork this template',
    region: FORK,
    drive: { kind: 'fork', title: 'climb:git-library: a fork' },
    missing: [],
  },
  L16: {
    control: 'History tab › Fork and upstream › Check for updates',
    region: FORK,
    drive: { kind: 'fetch' },
    missing: [],
  },
  L17: {
    // ff-only is the mode the select starts on, so taking the update is the one press.
    control: 'History tab › Fork and upstream › Take the update now',
    region: FORK,
    drive: { kind: 'pull', mode: 'ff-only', then: 'merge' },
    missing: [],
  },
  L19: {
    control: 'History tab › Fork and upstream › When it has a new version › Save',
    region: FORK,
    drive: { kind: 'policy', policy: 'pinned' },
    missing: [],
  },
  L20: {
    control: "History tab › Not now / Take the update / Don't ask again",
    region: { banner: true },
    drive: { kind: 'banner', press: ['decline', 'take'] },
    missing: [],
  },
  L09: {
    control: 'History tab › Releases › Release this version',
    region: RELEASES,
    drive: { kind: 'release' },
    // Releases go through the Backend's own release routes (POST releases, releases/rollback), which
    // hold the plan check; the rubric's forge-store expectation for L09 is a coordinator-side item.
    // The fixtures record no /releases answers, so the driver sees no target and cannot press.
    missing: [],
  },
  L22: {
    control: 'History tab › Comments › Comment',
    region: COMMENTS,
    drive: { kind: 'comment', body: 'climb: a comment on this version' },
    missing: [],
  },
  L23: {
    control: 'History tab › Who changed what › Find what broke it',
    region: BLAME,
    drive: { kind: 'culprit' },
    missing: [],
  },
  L24: {
    control: 'History tab › Protection › Save',
    region: PROTECTION,
    drive: { kind: 'unprotect' },
    missing: [],
  },
  L21: {
    control: 'History tab › Proposals › Merge',
    region: PROPOSALS,
    drive: { kind: 'merge-proposals' },
    missing: ['POST proposals', 'POST proposals/:id/reviews', 'PUT proposals/:id'],
  },
  L12: {
    control: 'History tab › Copy a change onto a branch › Preview › Copy it (conflict picker)',
    region: PICK,
    drive: { kind: 'cherry-pick' },
    missing: [],
  },
  L25: {
    control: 'History tab › Work put aside › Put aside, Preview, Apply, Drop',
    region: STASH,
    drive: { kind: 'stash' },
    missing: [],
  },
  L26: {
    control: 'History tab › Where each branch moved › Undo this move',
    region: REFLOG,
    drive: { kind: 'reflog-undo' },
    missing: [],
  },
  L27: {
    control: 'History tab › Search history › Search › Open',
    region: SEARCH,
    // The AE text property every scenario template edits: a search a designer would type.
    drive: { kind: 'search', q: 'Source Text' },
    missing: [],
  },
};

export const OPS = Array.from({ length: 27 }, (_, i) => `L${String(i + 1).padStart(2, '0')}`);

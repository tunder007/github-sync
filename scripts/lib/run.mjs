// Core logic for the GitHub sync skill. PURE: no file writes, no console, no process spawning,
// no clock, no randomness. Every function is a deterministic input → output mapping, so the CLI
// (sync.mjs) and the self-test share the exact same code and an unchanged input yields a
// byte-identical result. All side effects (git/gh) live in sync.mjs and run only behind --apply.

// ----------------------------------------------------------------------------------------------
// House rules (the standard this skill encodes). Override via config where noted.
// ----------------------------------------------------------------------------------------------
export const DEFAULTS = {
  // Branches that must never receive a direct commit — branch first.
  protectedBranches: ["main", "master", "develop", "release"],
  // Allowed Conventional-Commit-style branch prefixes; the first is the fallback default.
  branchPrefixes: ["feat", "fix", "chore", "docs", "refactor", "test", "perf", "ci", "build"],
  defaultPrefix: "feat",
  maxBranchSlugLen: 60,
  // Commit trailer convention (the house "Co-Authored-By" / tracking trailer).
  coAuthor: "Co-Authored-By: Claude <noreply@anthropic.com>",
};

// ----------------------------------------------------------------------------------------------
// 1) Protected-branch guard (functionality 02). Pure predicate.
//    Returns { block, branch, reason } — block=true means "do not commit here; branch first".
// ----------------------------------------------------------------------------------------------
export function protectedGuard(branch, config = {}) {
  const protectedBranches = config.protectedBranches || DEFAULTS.protectedBranches;
  const name = (branch || "").trim();
  const isProtected = protectedBranches.includes(name);
  return {
    block: isProtected,
    branch: name,
    reason: isProtected
      ? `'${name}' is a protected branch — branch first before committing`
      : `'${name}' is not protected — safe to commit`,
  };
}

// ----------------------------------------------------------------------------------------------
// 2) Branch-name derivation (functionality 02). Pure & deterministic.
//    "Add  CIB Detection!!" + prefix=feat  ->  "feat/add-cib-detection"
//    Honors an explicit "prefix/rest" in the description; otherwise applies defaultPrefix.
// ----------------------------------------------------------------------------------------------
export function deriveBranchName(description, config = {}) {
  const prefixes = config.branchPrefixes || DEFAULTS.branchPrefixes;
  const defaultPrefix = config.defaultPrefix || DEFAULTS.defaultPrefix;
  const maxLen = config.maxBranchSlugLen || DEFAULTS.maxBranchSlugLen;

  let raw = String(description == null ? "" : description).trim();

  // Detect an explicit, valid prefix at the start ("feat/...", "fix: ...", "chore - ...").
  let prefix = defaultPrefix;
  const m = raw.match(/^([a-zA-Z]+)\s*[/:\-]\s*(.*)$/);
  if (m && prefixes.includes(m[1].toLowerCase())) {
    prefix = m[1].toLowerCase();
    raw = m[2];
  }

  const slug = kebab(raw, maxLen);
  const safeSlug = slug || "change"; // never emit an empty slug
  return `${prefix}/${safeSlug}`;
}

// Lowercase, ASCII-fold common accents, strip punctuation, collapse to single hyphens, clamp.
export function kebab(input, maxLen = DEFAULTS.maxBranchSlugLen) {
  const folded = String(input)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip combining diacritics
    .toLowerCase();
  let s = folded
    .replace(/[^a-z0-9]+/g, "-") // any run of non-alnum -> single hyphen
    .replace(/^-+|-+$/g, "");     // trim leading/trailing hyphens
  if (s.length > maxLen) {
    s = s.slice(0, maxLen).replace(/-+$/g, ""); // clamp, don't end on a hyphen
  }
  return s;
}

// ----------------------------------------------------------------------------------------------
// 3) Commit-message normalization + trailer convention (functionality 03). Pure.
//    Appends the co-author trailer exactly once, after a single blank line.
// ----------------------------------------------------------------------------------------------
export function buildCommitMessage(subject, body = "", config = {}) {
  const trailer = config.coAuthor || DEFAULTS.coAuthor;
  const subj = String(subject || "").trim().replace(/\s+/g, " ");
  const parts = [subj];
  const cleanBody = String(body || "").trim();
  if (cleanBody) parts.push("", cleanBody);
  // Idempotent: only add the trailer if it isn't already present.
  if (!parts.join("\n").includes(trailer)) parts.push("", trailer);
  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// ----------------------------------------------------------------------------------------------
// 4) PR-body template render (functionality 04). Pure & deterministic.
//    Always renders the same required sections in the same order.
// ----------------------------------------------------------------------------------------------
export const PR_SECTIONS = ["Summary", "Changes", "Test plan", "Checklist", "Related"];

export function renderPrBody(input = {}, config = {}) {
  const summary = bullets(input.summary, "_Describe the intent of this change._");
  const changes = bullets(input.changes, "_List the notable changes._");
  const testPlan = bullets(input.testPlan, "_How was this verified?_");
  const related = oneLine(input.related, "_None._");

  const checklist = [
    "Branched from an up-to-date base (no direct commits to a protected branch)",
    "Self-test / checks pass locally",
    "Commit messages follow the trailer convention",
    "No secrets or generated artifacts committed",
    ...(config.extraChecklist || []),
  ];

  const lines = [
    `## Summary`,
    summary,
    ``,
    `## Changes`,
    changes,
    ``,
    `## Test plan`,
    testPlan,
    ``,
    `## Checklist`,
    ...checklist.map((c) => `- [ ] ${c}`),
    ``,
    `## Related`,
    related,
    ``,
  ];
  return lines.join("\n");
}

// Render a list (array or newline/`;`-separated string) as markdown bullets, or a placeholder.
function bullets(value, placeholder) {
  const items = toList(value);
  if (!items.length) return placeholder;
  return items.map((i) => `- ${i}`).join("\n");
}
function oneLine(value, placeholder) {
  const items = toList(value);
  return items.length ? items.join(", ") : placeholder;
}
function toList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (value == null) return [];
  return String(value)
    .split(/[\n;]+/)
    .map((s) => s.replace(/^\s*[-*]\s*/, "").trim())
    .filter(Boolean);
}

// ----------------------------------------------------------------------------------------------
// 5) Force-push safety check (functionality 05). Pure predicate.
//    A force-push to a protected/shared branch requires explicit confirmation.
// ----------------------------------------------------------------------------------------------
export function forcePushGuard({ branch, force = false, confirmed = false } = {}, config = {}) {
  const protectedBranches = config.protectedBranches || DEFAULTS.protectedBranches;
  const isProtected = protectedBranches.includes((branch || "").trim());
  const needsConfirm = force && isProtected;
  return {
    allowed: !needsConfirm || confirmed,
    needsConfirm,
    reason: needsConfirm
      ? (confirmed
          ? `force-push to protected '${branch}' explicitly confirmed`
          : `refusing to force-push protected '${branch}' without explicit confirmation`)
      : (force ? `force-push to non-protected '${branch}' allowed` : `no force-push requested`),
  };
}

// ----------------------------------------------------------------------------------------------
// PLAN BUILDERS — turn an intent into an ordered list of {cmd, note} steps WITHOUT running them.
// sync.mjs prints these; only with --apply (and after the guards above) does it execute.
// ----------------------------------------------------------------------------------------------

// branch: produce the safe plan to create & switch to a derived branch.
export function planBranch({ current, description, base }, config = {}) {
  const guard = protectedGuard(current, config);
  const target = deriveBranchName(description, config);
  const baseRef = base || current || (config.protectedBranches || DEFAULTS.protectedBranches)[0];
  const steps = [];
  if (guard.block) {
    steps.push({ cmd: null, note: `current branch '${current}' is protected — creating a new branch (this is the safe path, not an error)` });
  }
  steps.push({ cmd: `git switch -c ${target} ${baseRef}`, note: `create '${target}' from '${baseRef}'` });
  return { mode: "branch", current, target, base: baseRef, guard, steps };
}

// pr: produce the plan to push the branch and open a PR with the standard body.
export function planPr({ current, title, prBody, base }, config = {}) {
  const guard = protectedGuard(current, config);
  const baseRef = base || (config.protectedBranches || DEFAULTS.protectedBranches)[0];
  const safeTitle = String(title || "").trim() || "Untitled change";
  const steps = [];
  if (guard.block) {
    steps.push({ cmd: null, note: `BLOCKED: '${current}' is protected — run 'branch' first; cannot open a PR from a protected branch` });
    return { mode: "pr", current, base: baseRef, title: safeTitle, guard, blocked: true, steps, body: prBody };
  }
  steps.push({ cmd: `git push -u origin ${current}`, note: `push '${current}' to origin` });
  steps.push({ cmd: `gh pr create --base ${baseRef} --head ${current} --title ${shq(safeTitle)} --body-file <generated>`, note: `open PR into '${baseRef}' with the standard body` });
  return { mode: "pr", current, base: baseRef, title: safeTitle, guard, blocked: false, steps, body: prBody };
}

// Single-quote a value for safe display in a shell command (display only — we never eval this).
export function shq(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

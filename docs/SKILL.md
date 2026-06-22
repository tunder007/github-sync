# GitHub sync — skill specification (AI-optimized)

> **Source of truth for this skill.** This `.md` is written for AI agents (dense, machine-parseable).
> The human view is [`README.html`](./README.html), generated from this file. Per project
> convention: **`.md` = AI optimization, `.html` = human view.**

The GitHub sync skill standardizes `gh`-auth-based branching and PR flow with **safe defaults** so
version control is consistent across every project. It encodes the house rules: never commit to a
protected branch (`main`/`master`/…) — **branch first**; render a **standard PR body**; apply a
**commit-trailer convention**; and **never force-push a shared branch** without explicit confirmation.

- **Task:** [`../06-skill-github-sync.md`](../06-skill-github-sync.md)
- **Status:** built (self-test passing)
- **Targets:** Claude Code · Codex · Cursor (one source of truth, three shells)

---

## 1. What it does (functionalities)

Five functionalities, each documented under [`functionalities/`](./functionalities/) on the uniform
schema (Purpose · Inputs · Expected project structure · How it works · Output · Safety · Failure
modes it prevents).

| # | Functionality | Writes? | Role |
|---|---|---|---|
| 01 | [Preflight & auth](./functionalities/01-preflight-auth.md) | no | `gh` present? authed? in a repo? current branch? |
| 02 | [Branch policy](./functionalities/02-branch-policy.md) | no (plan) | protected-branch guard + safe name derivation |
| 03 | [Commit convention](./functionalities/03-commit-convention.md) | no | the trailer convention, applied once |
| 04 | [PR template](./functionalities/04-pr-template.md) | no | deterministic standard PR body |
| 05 | [Safe apply](./functionalities/05-safe-apply.md) | only `--apply` | dry-run default + force-push guard |

The **testable pure functions** (02, 03, 04, 05) live in
[`scripts/lib/run.mjs`](./scripts/lib/run.mjs) and contain no I/O, clock, or randomness.

---

## 2. CLI

```
node scripts/sync.mjs <mode> [options] [--apply]
```

| Mode | Options | What it does |
|---|---|---|
| `status` | — | Read-only preflight: gh version, auth, git repo, current branch + protected? |
| `branch` | `--desc "<text>"` `[--base <ref>]` | Plan a safe `prefix/slug` branch; refuses to commit on a protected branch (branches first). |
| `pr` | `--title "<t>"` `[--base <ref>]` `[--summary]` `[--changes]` `[--test]` `[--related]` `[--force --confirm]` | Plan push + `gh pr create` with the standard body. Blocked from a protected branch. |

**Default is DRY-RUN** — it prints the exact `git`/`gh` commands it *would* run and executes
nothing. `--apply` runs them (after the guards). `--force` to a protected branch needs `--confirm`.

**Invocation per agent**
- **Claude Code:** `/github-sync` (Skill tool) → wraps `scripts/sync.mjs`.
- **Codex:** `AGENTS.md` "Version control" section → run `scripts/sync.mjs`.
- **Cursor:** rule `.cursor/rules/github-sync.mdc` → same script.

---

## 3. House rules encoded (the standard)

| Rule | Where | Default |
|---|---|---|
| Protected branches — branch first | `protectedGuard`, `planBranch`, `planPr` | `main, master, develop, release` |
| Safe branch names | `deriveBranchName` / `kebab` | `prefix/kebab-slug`, prefix ∈ {feat,fix,chore,docs,refactor,test,perf,ci,build}, default `feat`, ≤60 chars |
| Commit trailer | `buildCommitMessage` | `Co-Authored-By: Claude <noreply@anthropic.com>` (added once) |
| Standard PR body | `renderPrBody` | Summary · Changes · Test plan · Checklist · Related |
| No force-push to shared branch w/o confirm | `forcePushGuard` | `--force` + protected ⇒ requires `--confirm` |
| Mutations gated | `sync.mjs` | dry-run unless `--apply` |

All defaults are overridable via a `config` object passed to the pure functions.

---

## 4. Output

- **`status`** — a preflight report.
- **`branch`** (dry-run) — the derived target name + the `git switch -c` plan.
- **`pr`** (dry-run) — the push + `gh pr create` plan **and** the rendered PR body.
- **`--apply`** — the executed commands' output + a completion line.

Sample dry-run plan and rendered PR body: [`example-output/`](./example-output/).

---

## 5. Determinism & safety guarantees

- **Pure core:** `lib/run.mjs` has no file writes, no `console`, no process spawning, no clock, no
  randomness. Same input → byte-identical output. All side effects live in `sync.mjs`.
- **Dry-run by default:** nothing is created/pushed without `--apply`.
- **Injectable exec:** preflight takes an `exec` function so the self-test runs fully offline and
  never depends on real `gh` auth.
- **Guards:** protected-branch guard (branch first; PRs blocked from protected branches) and
  force-push guard (confirm required for shared branches).

---

## 6. Self-test

```
node scripts/self-test.mjs
```

Offline & deterministic. In a unique temp fixture (`/tmp/github-sync-selftest`) it asserts:
branch-name derivation is deterministic & sanitized (spaces/caps/punct/accents → kebab, prefix
applied, length-clamped, empty → `change`); the protected-branch guard returns `block=true` for
`main`/`master`/`develop` and `false` otherwise (+ config override); the PR body renders every
required section with the checklist; the commit trailer is applied exactly once and idempotently;
the force-push guard requires confirmation for protected branches; and the **dry-run plan builders
execute nothing — the fixture stays empty**. It may run read-only `gh --version` and tolerates its
absence. **It never creates real repos/branches/PRs, never pushes, never runs a mutating git/gh.**

**Result:** `SELF-TEST PASSED` (all assertions, exit 0).

---

## 7. Acceptance criteria (from the task)

- [x] Preflight: `gh` present + `gh auth status` (read-only); current branch resolved.
- [x] On a protected branch the skill **branches first** before any commit (never commits to main).
- [x] Commits/PRs only when explicitly requested (`--apply`).
- [x] Standard PR body template; commit trailer convention applied.
- [x] No force-push to shared branches without explicit confirmation (`--confirm`).

---

## 8. How to run

```
node tasks/skill-github-sync/scripts/sync.mjs status
node tasks/skill-github-sync/scripts/sync.mjs branch --desc "Add CIB detection" --base main
node tasks/skill-github-sync/scripts/sync.mjs pr --title "Add CIB detection" --summary "…" --changes "A; B"
node tasks/skill-github-sync/scripts/sync.mjs branch --desc "Add CIB detection" --apply   # real
node tasks/skill-github-sync/scripts/self-test.mjs                                          # offline gate
```

## References
- [`../06-skill-github-sync.md`](../06-skill-github-sync.md) — the task.
- Cross-tool shells: `.claude/skills/github-sync/SKILL.md`, `.cursor/rules/github-sync.mdc`.
- Pairs with the Vercel/Railway deploy skills (tasks 04/05) for deploy-on-merge.

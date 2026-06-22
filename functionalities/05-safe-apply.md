# Functionality 05 — Safe apply (dry-run default + force-push guard)

**Writes:** only under explicit `--apply` · **Order:** last

## Purpose
Gate all real mutations. The skill is **dry-run by default**: it prints the exact `git`/`gh`
commands it *would* run. Real execution requires `--apply`. A force-push to a protected/shared
branch additionally requires explicit `--confirm`.

## Inputs
- A plan from `planBranch` / `planPr` (an ordered list of `{ cmd, note }` steps).
- CLI flags: `--apply`, `--force`, `--confirm`.

## Expected project structure
- A git repository (verified by preflight). For `pr --apply`, `gh` present and authenticated.

## How it works (deterministic)
1. **Build the plan** purely (no execution). Each step carries the literal command string.
2. **Default = dry-run:** print the plan and stop. Nothing runs. (This is what the self-test
   asserts: the pure core writes/executes nothing.)
3. **`--apply`:** re-check preflight (in a repo; for PRs, gh authenticated), then run each step's
   command via `execFileSync`, aborting on the first non-zero exit.
4. **Force-push guard** (`forcePushGuard`): if `--force` targets a protected branch and `--confirm`
   was not given, refuse with a clear message. Non-protected branches and non-force pushes pass.
5. The PR body is written to a temp `.github-sync-pr-body.md`, passed to `gh pr create
   --body-file`, and deleted afterward.

## Output
- Dry-run: the printed plan + (for `pr`) the rendered body.
- `--apply`: the executed commands' output, then a completion line.

## Safety
- **No mutation without `--apply`.** **No force-push to a shared branch without `--confirm`.**
- The protected-branch guard blocks opening a PR from `main`/`master` (must `branch` first).
- The self-test exercises only the pure plan builders — it never executes a git/gh mutation and
  leaves its temp fixture empty.

## Failure modes it prevents
- Accidental pushes/PRs from a single command.
- Destructive force-pushes overwriting shared history without confirmation.
- Opening a PR while still sitting on a protected branch.

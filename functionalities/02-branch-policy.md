# Functionality 02 — Branch policy (protected guard + name derivation)

**Writes:** no (plan only; the `branch` step writes only under `--apply`) · **Order:** core

## Purpose
Encode two house rules as pure functions: (a) **never commit to a protected branch** — branch
first; (b) **derive a safe, consistent branch name** from a free-text description.

## Inputs
- `protectedGuard(branch, config)`: the current branch name.
- `deriveBranchName(description, config)`: a free-text description (e.g. "Add CIB Detection"),
  optionally a config (`branchPrefixes`, `defaultPrefix`, `maxBranchSlugLen`).

## Expected project structure
- None. These are string/predicate functions over branch metadata.

## How it works (deterministic)
1. **Protected guard.** Compare the branch against `config.protectedBranches`
   (default `main, master, develop, release`). Return `{ block, branch, reason }`. `block=true`
   means "branch first."
2. **Name derivation.**
   - If the description starts with a known prefix and a `/`, `:`, or `-` separator
     (e.g. `fix: broken QR`), adopt that prefix; else use `defaultPrefix` (`feat`).
   - `kebab()` the remainder: NFKD-normalize, strip combining diacritics (accents → ASCII),
     lowercase, replace non-alphanumerics with single hyphens, trim, clamp to `maxBranchSlugLen`.
   - An empty slug falls back to `change`. Result: `prefix/slug` (e.g. `feat/add-cib-detection`).

## Output
- `protectedGuard` → `{ block, branch, reason }`.
- `deriveBranchName` → a git-safe `prefix/slug` string.
- `planBranch` → an ordered plan whose step is `git switch -c <target> <base>`.

## Safety
- Pure: no I/O, no clock, no randomness → identical input yields identical output.
- The derived name is always git-ref-safe (no spaces, no trailing/leading hyphens, bounded length).

## Failure modes it prevents
- Direct commits to `main`/`master` (the guard forces a branch first).
- Inconsistent, unsafe, or non-deterministic branch names across contributors/agents.

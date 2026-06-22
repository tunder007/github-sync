# Functionality 01 — Preflight & auth

**Writes:** no (read-only) · **Side effects:** none · **Order:** first

## Purpose
Establish a known-good starting state before any branch/PR work: is `gh` installed, is the user
authenticated, is this a git repo, and what branch are we on. This is the `status` mode and the
opening step of every other mode.

## Inputs
- The current working directory (must be inside a git repository for branch/PR modes).
- The environment `PATH` (to locate `gh` and `git`).

## Expected project structure
- Any git repository. No special layout required. A missing `gh` or auth is reported, not assumed.

## How it works (deterministic)
1. Run read-only probes via an **injectable** `exec` (default: `tryExec`): `gh --version`,
   `gh auth status`, `git rev-parse --abbrev-ref HEAD`.
2. Each probe is wrapped so a non-zero exit or a missing binary yields a structured result
   (`{ ok, code, stdout, stderr }`) instead of throwing.
3. Compose a `preflight` object: `{ ghPresent, ghVersion, authenticated, currentBranch, inGitRepo }`.
4. In `status` mode, additionally evaluate the protected-branch guard (functionality 02) on the
   current branch and print the protected set.

## Output
- A printed preflight report (`status` mode), or the `preflight` object consumed by `branch`/`pr`.

## Safety
- Strictly read-only — `gh --version` and `gh auth status` mutate nothing; `git rev-parse` is a
  query. The injectable `exec` lets the self-test run fully offline without depending on real auth.

## Failure modes it prevents
- Acting on a repo where `gh` is missing or unauthenticated (caught and surfaced, not a stack trace).
- Running branch/PR logic outside a git repo.
- Silent assumptions about the current branch.

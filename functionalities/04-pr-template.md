# Functionality 04 — PR-body template

**Writes:** no (returns markdown; written to a temp body-file only under `--apply`) · **Order:** core

## Purpose
Render a **standard PR body** deterministically so every PR has the same sections in the same
order: Summary, Changes, Test plan, Checklist, Related.

## Inputs
- `renderPrBody(input, config)` where `input` may carry `summary`, `changes`, `testPlan`,
  `related` — each an array or a `\n`/`;`-separated string. All optional.
- `config.extraChecklist` (optional): additional checklist items appended to the standard four.

## Expected project structure
- None. Pure markdown composition.

## How it works (deterministic)
1. Normalize each input via `toList()` (split on newlines/`;`, strip leading bullet markers, drop
   blanks). Empty inputs render a fixed italic placeholder so the section always exists.
2. Emit, always in this order: `## Summary` · `## Changes` · `## Test plan` · `## Checklist` ·
   `## Related`.
3. The checklist always includes the four house items (branched-not-on-protected, checks pass,
   trailer convention, no secrets), then any `extraChecklist` items, each as `- [ ] …`.

## Output
- A markdown string (see [`../example-output/pr-body.md`](../example-output/pr-body.md)).

## Safety
- Pure and deterministic — identical input yields a byte-identical body. No clock, no randomness.

## Failure modes it prevents
- Inconsistent or missing PR sections (no test plan, no checklist).
- Free-form PRs that omit the safety checklist or attribution context.

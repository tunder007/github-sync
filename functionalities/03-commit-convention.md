# Functionality 03 — Commit-message convention (trailer)

**Writes:** no (returns a string; committing happens elsewhere, behind `--apply`) · **Order:** core

## Purpose
Produce commit messages in a consistent shape with the house **trailer convention** applied
exactly once, so authorship/attribution is uniform and machine-greppable.

## Inputs
- `subject`: the commit headline.
- `body` (optional): the commit body.
- `config.coAuthor` (optional): overrides the default trailer
  (`Co-Authored-By: Claude <noreply@anthropic.com>`).

## Expected project structure
- None. Pure string composition.

## How it works (deterministic)
1. Collapse internal whitespace in the subject; trim the body.
2. Assemble `subject` + (blank line + body, if any).
3. Append the trailer after a single blank line **only if it is not already present**
   (idempotent — re-running never duplicates it).
4. Normalize runs of 3+ newlines to a single blank line; end with exactly one trailing newline.

## Output
- A normalized commit message string ending in the trailer, e.g.:
  ```
  feat: add detector

  Body line.

  Co-Authored-By: Claude <noreply@anthropic.com>
  ```

## Safety
- Pure and idempotent; no I/O. The trailer is added at most once regardless of input.

## Failure modes it prevents
- Missing or duplicated co-author trailers.
- Inconsistent commit formatting (stray whitespace, multiple blank lines).

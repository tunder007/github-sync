#!/usr/bin/env node
// Self-test for the GitHub sync skill. OFFLINE & DETERMINISTIC. It exercises the pure core in
// lib/run.mjs against a throwaway fixture dir and asserts the house rules. It NEVER creates real
// repos/branches/PRs, never pushes, and never runs a mutating git/gh command against any repo.
// The only command it may run is read-only `gh --version`, and it tolerates gh's absence.
import os from "node:os";
import { fs, path, tryExec } from "./lib/util.mjs";
import {
  deriveBranchName, kebab, protectedGuard, renderPrBody, PR_SECTIONS,
  buildCommitMessage, forcePushGuard, planBranch, planPr, DEFAULTS,
} from "./lib/run.mjs";

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "  ✓" : "  ✗"} ${msg}`); if (!cond) failures++; };

// Unique temp fixture (created, asserted untouched by the skill, then removed). The skill's pure
// core writes nothing, so this dir stays empty — that itself is part of the contract.
const fixture = path.join(os.tmpdir(), "github-sync-selftest");
fs.rmSync(fixture, { recursive: true, force: true });
fs.mkdirSync(fixture, { recursive: true });

console.log(`\nGitHub sync — self-test`);
console.log(`fixture: ${fixture}\n`);

// --- 1) Branch-name derivation: deterministic & sanitized ------------------------------------
console.log("Branch-name derivation");
ok(deriveBranchName("Add CIB Detection") === "feat/add-cib-detection", "spaces+caps -> kebab with default prefix");
ok(deriveBranchName("  Fix:  Broken   QR  link!! ") === "fix/broken-qr-link", "explicit 'fix:' prefix honored; punctuation stripped");
ok(deriveBranchName("chore/Update Deps") === "chore/update-deps", "explicit 'chore/' prefix honored");
ok(deriveBranchName("refactor: détectör accénts") === "refactor/detector-accents", "accents folded to ASCII");
ok(deriveBranchName("???") === "feat/change", "empty slug falls back to 'change'");
ok(deriveBranchName("unknownprefix: do thing") === "feat/unknownprefix-do-thing", "non-allowlisted prefix is treated as text");
ok(deriveBranchName("Add CIB Detection") === deriveBranchName("Add CIB Detection"), "derivation is deterministic (same input -> same output)");
ok(kebab("A".repeat(120)).length <= DEFAULTS.maxBranchSlugLen, "slug is clamped to max length");

// --- 2) Protected-branch guard ----------------------------------------------------------------
console.log("Protected-branch guard");
ok(protectedGuard("main").block === true, "main is blocked");
ok(protectedGuard("master").block === true, "master is blocked");
ok(protectedGuard("develop").block === true, "develop is blocked");
ok(protectedGuard("feat/x").block === false, "feature branch is not blocked");
ok(protectedGuard("demo-post").block === false, "arbitrary branch is not blocked");
ok(protectedGuard("only-this", { protectedBranches: ["only-this"] }).block === true, "config override applies");

// --- 3) PR-body template renders required sections --------------------------------------------
console.log("PR-body template");
const body = renderPrBody({ summary: "Adds X", changes: ["A", "B"], testPlan: "ran self-test", related: "#12" });
for (const sec of PR_SECTIONS) ok(body.includes(`## ${sec}`), `renders '## ${sec}' section`);
ok(body.includes("- [ ] ") && body.includes("protected branch"), "checklist with protected-branch item present");
ok(body.includes("- Adds X") && body.includes("- A") && body.includes("- B"), "inputs rendered as bullets");
ok(renderPrBody({}) === renderPrBody({}), "empty render is deterministic");
ok(renderPrBody({}).includes("_Describe the intent"), "missing summary shows placeholder");

// --- 4) Commit-message trailer convention -----------------------------------------------------
console.log("Commit trailer convention");
const msg = buildCommitMessage("feat: add detector", "Body line.");
ok(msg.includes(DEFAULTS.coAuthor), "co-author trailer appended");
ok((msg.match(/Co-Authored-By/g) || []).length === 1, "trailer not duplicated");
ok(buildCommitMessage("x", "y\n\n" + DEFAULTS.coAuthor).match(/Co-Authored-By/g).length === 1, "idempotent when trailer already present");

// --- 5) Force-push guard ----------------------------------------------------------------------
console.log("Force-push guard");
ok(forcePushGuard({ branch: "main", force: true, confirmed: false }).allowed === false, "force-push to main blocked without confirm");
ok(forcePushGuard({ branch: "main", force: true, confirmed: true }).allowed === true, "force-push to main allowed with confirm");
ok(forcePushGuard({ branch: "feat/x", force: true }).allowed === true, "force-push to feature branch allowed");
ok(forcePushGuard({ branch: "main", force: false }).needsConfirm === false, "non-force push needs no confirm");

// --- 6) Plans are pure: build a plan, assert NOTHING was written/executed ----------------------
console.log("Dry-run executes nothing");
const before = fs.readdirSync(fixture);
const bp = planBranch({ current: "main", description: "Add CIB Detection", base: "main" });
ok(bp.target === "feat/add-cib-detection", "branch plan derives safe target name");
ok(bp.steps.some((s) => s.cmd && s.cmd.includes("git switch -c feat/add-cib-detection")), "branch plan contains the switch command (as text, not executed)");
const pp = planPr({ current: "main", title: "T", prBody: body, base: "main" });
ok(pp.blocked === true, "pr plan from protected branch is blocked");
const pp2 = planPr({ current: "feat/x", title: "T", prBody: body, base: "main" });
ok(pp2.blocked === false && pp2.steps.some((s) => s.cmd && s.cmd.startsWith("gh pr create")), "pr plan from feature branch contains gh pr create (text only)");
const after = fs.readdirSync(fixture);
ok(before.length === 0 && after.length === 0, "fixture remained empty — pure core wrote nothing");

// --- 7) gh preflight is read-only and tolerates absence ---------------------------------------
console.log("gh preflight (read-only, optional)");
const v = tryExec("gh", ["--version"]); // read-only; ok whether or not gh exists
ok(v.ok === true || v.ok === false, "gh --version probe returns a result without throwing");
console.log(`    gh: ${v.ok ? v.stdout.split("\n")[0] : "not installed (tolerated)"}`);

// --- cleanup ----------------------------------------------------------------------------------
fs.rmSync(fixture, { recursive: true, force: true });

console.log(failures ? `\nSELF-TEST FAILED (${failures} assertion${failures > 1 ? "s" : ""})\n` : `\nSELF-TEST PASSED\n`);
process.exit(failures ? 1 : 0);

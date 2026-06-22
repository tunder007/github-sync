#!/usr/bin/env node
// GitHub sync — CLI. Standardizes branching and PR flow with safe defaults.
// Usage: node sync.mjs <mode> [options] [--apply]
//   modes: status | branch | pr
//   Default is DRY-RUN: it prints the plan (exact git/gh commands) and runs NOTHING.
//   --apply executes the plan, but only after the protected-branch / force-push guards pass.
//
//   branch  --desc "<description>" [--base <ref>]
//   pr      --title "<title>" [--base <ref>] [--summary ..] [--changes ..] [--test ..] [--related ..]
//   status                       (preflight: gh present? auth? current branch protected?)
//
// All decision logic is the pure core in lib/run.mjs; this file is the I/O shell.
import { fs, path, tryExec } from "./lib/util.mjs";
import {
  DEFAULTS, planBranch, planPr, renderPrBody, protectedGuard, forcePushGuard,
} from "./lib/run.mjs";

function parseArgs(argv) {
  const a = { mode: null, apply: false, force: false, confirm: false, opts: {} };
  const rest = argv.slice(2);
  if (rest[0] && !rest[0].startsWith("--")) a.mode = rest.shift();
  for (let i = 0; i < rest.length; i++) {
    const t = rest[i];
    if (t === "--apply") a.apply = true;
    else if (t === "--force") a.force = true;
    else if (t === "--confirm") a.confirm = true;
    else if (t.startsWith("--")) a.opts[t.slice(2)] = rest[++i];
  }
  return a;
}

// Read-only preflight. `exec` is injectable so the self-test never depends on real gh/auth.
export function preflight(exec = tryExec) {
  const ghVersion = exec("gh", ["--version"]);
  const ghPresent = ghVersion.ok;
  const auth = ghPresent ? exec("gh", ["auth", "status"]) : { ok: false, stderr: "gh not on PATH" };
  const branchProbe = exec("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  const currentBranch = branchProbe.ok ? branchProbe.stdout : null;
  return {
    ghPresent,
    ghVersion: ghPresent ? ghVersion.stdout.split("\n")[0] : null,
    authenticated: !!auth.ok,
    authDetail: ghPresent ? (auth.ok ? "authenticated" : "NOT authenticated (run: gh auth login)") : "gh not installed",
    currentBranch,
    inGitRepo: branchProbe.ok,
  };
}

function printPlan(plan) {
  console.log(`\nGitHub sync — ${plan.mode} (DRY-RUN unless --apply)`);
  console.log(`current branch: ${plan.current ?? "(unknown)"}`);
  if (plan.target) console.log(`target branch:  ${plan.target}`);
  if (plan.base) console.log(`base:           ${plan.base}`);
  console.log(`guard:          ${plan.guard.reason}`);
  console.log(`\nPlan:`);
  for (const s of plan.steps) {
    if (s.cmd) console.log(`  $ ${s.cmd}\n      ↳ ${s.note}`);
    else console.log(`  • ${s.note}`);
  }
}

function runSteps(plan, { exec = tryExec, bodyFile } = {}) {
  console.log(`\nApplying:`);
  for (const s of plan.steps) {
    if (!s.cmd) continue;
    // Resolve the <generated> body-file placeholder to the real temp file we wrote.
    const cmd = s.cmd.replace("--body-file <generated>", `--body-file ${bodyFile}`);
    const [bin, ...args] = cmd.split(" ");
    console.log(`  $ ${cmd}`);
    const res = exec(bin, args);
    if (!res.ok) { console.error(`  ✗ failed (exit ${res.code}): ${res.stderr || res.stdout}`); process.exit(1); }
    if (res.stdout) console.log(`    ${res.stdout.split("\n").join("\n    ")}`);
  }
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.mode || !["status", "branch", "pr"].includes(args.mode)) {
    console.error("Usage: node sync.mjs <status|branch|pr> [options] [--apply]");
    process.exit(2);
  }

  const pre = preflight();

  if (args.mode === "status") {
    console.log(`\nGitHub sync — preflight (read-only)`);
    console.log(`  gh present:     ${pre.ghPresent ? "yes (" + pre.ghVersion + ")" : "no"}`);
    console.log(`  gh auth:        ${pre.authDetail}`);
    console.log(`  git repo:       ${pre.inGitRepo ? "yes" : "no"}`);
    console.log(`  current branch: ${pre.currentBranch ?? "(unknown)"}`);
    if (pre.currentBranch) {
      const g = protectedGuard(pre.currentBranch);
      console.log(`  protected:      ${g.block ? "YES — branch before committing" : "no"}`);
    }
    console.log(`  protected set:  ${DEFAULTS.protectedBranches.join(", ")}\n`);
    return;
  }

  if (args.mode === "branch") {
    if (!args.opts.desc) { console.error("branch requires --desc \"<description>\""); process.exit(2); }
    const plan = planBranch({ current: pre.currentBranch, description: args.opts.desc, base: args.opts.base });
    printPlan(plan);
    if (!args.apply) { console.log(`\n(dry-run — nothing executed. Re-run with --apply to create the branch.)\n`); return; }
    if (!pre.inGitRepo) { console.error("\nNot a git repository — cannot --apply.\n"); process.exit(1); }
    runSteps(plan);
    console.log(`\nDone. On branch '${plan.target}'.\n`);
    return;
  }

  if (args.mode === "pr") {
    if (!args.opts.title) { console.error("pr requires --title \"<title>\""); process.exit(2); }
    const body = renderPrBody({
      summary: args.opts.summary, changes: args.opts.changes,
      testPlan: args.opts.test, related: args.opts.related,
    });
    const plan = planPr({ current: pre.currentBranch, title: args.opts.title, prBody: body, base: args.opts.base });
    printPlan(plan);
    console.log(`\nRendered PR body:\n${body.split("\n").map((l) => "  | " + l).join("\n")}`);
    if (plan.blocked) { console.error(`\nBLOCKED: cannot open a PR from protected branch '${plan.current}'. Run 'branch' first.\n`); process.exit(1); }

    // Force-push guard (only relevant if --force was requested for the push step).
    const fp = forcePushGuard({ branch: plan.current, force: args.force, confirmed: args.confirm });
    if (fp.needsConfirm && !fp.allowed) { console.error(`\n${fp.reason}. Re-run with --confirm.\n`); process.exit(1); }

    if (!args.apply) { console.log(`\n(dry-run — nothing executed. Re-run with --apply to push & open the PR.)\n`); return; }
    if (!pre.inGitRepo) { console.error("\nNot a git repository — cannot --apply.\n"); process.exit(1); }
    if (!pre.ghPresent || !pre.authenticated) { console.error("\ngh not present/authenticated — cannot open a PR. Run: gh auth login\n"); process.exit(1); }

    const bodyFile = path.join(process.cwd(), ".github-sync-pr-body.md");
    fs.writeFileSync(bodyFile, body);
    try { runSteps(plan, { bodyFile }); } finally { try { fs.unlinkSync(bodyFile); } catch {} }
    console.log(`\nDone. PR opened into '${plan.base}'.\n`);
    return;
  }
}

main();

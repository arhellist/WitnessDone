import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildSnapshotDigest, expandProducesFiles } from './digest-lib.mjs';
import { mutationDefaultThreshold } from './assurance-manifest.mjs';
import { grabVerifyCommand } from './verify-commands-lib.mjs';

const TEST_EXT = /\.(?:test|spec)\.|__tests__|\/tests\//i;

export function parseMutationTarget(promptText) {
  const block = (promptText.match(/## MUTATION_TARGET([\s\S]*?)(?:\n## |\n# |$)/i) || [])[1] || '';
  const row = (key) => {
    const m = block.match(new RegExp(`^\\|\\s*${key}\\s*\\|\\s*([^|]+)\\|`, 'im'));
    return m ? m[1].trim() : null;
  };
  const thr = row('threshold');
  return {
    threshold: thr != null && thr !== '' && thr !== '—' ? Number(thr) : null,
    scope: row('scope'),
    equivalent_policy: (row('equivalent_policy') || 'require_test_plan_ref').trim(),
  };
}

export function mutationScopeFiles(root, produces, scopeGlob) {
  const all = expandProducesFiles(root, produces);
  let files = all.filter((f) => !TEST_EXT.test(f));
  if (scopeGlob) {
    const re = globToRe(scopeGlob);
    files = files.filter((f) => re.test(f.replace(/\\/g, '/')));
  }
  const tests = all.filter((f) => TEST_EXT.test(f));
  return { sourceFiles: files, testFiles: tests };
}

function globToRe(glob) {
  let p = glob.replace(/\\/g, '/').replace(/\./g, '\\.');
  p = p.replace(/\*\*/g, '§§').replace(/\*/g, '[^/]*').replace(/§§/g, '.*');
  return new RegExp(`^${p}$`);
}

function parseMutationReport(json) {
  const killed = Number(json.killed ?? json.killedCount ?? 0);
  const survived = Number(json.survived ?? json.survivedCount ?? 0);
  const total = killed + survived || Number(json.total ?? 0);
  const score = total > 0 ? killed / total : 0;
  const surviving_mutants = Array.isArray(json.surviving_mutants)
    ? json.surviving_mutants
  : Array.isArray(json.survivedMutants)
    ? json.survivedMutants
    : [];
  return { score, killed, survived, total, surviving_mutants, runner_version: json.runner_version || json.tool || '' };
}

export function runMutationCheck({
  root,
  outRoot,
  d,
  level,
  promptText,
  produces,
  skipCommands,
  assuranceEnabled,
}) {
  const na = { ok: true, skipped: true, reason: 'assurance.disabled' };
  if (!assuranceEnabled) return na;
  if (level !== 'L2' && level !== 'L3') return { ok: true, skipped: true, reason: 'level' };

  const target = parseMutationTarget(promptText);
  const threshold = target.threshold ?? mutationDefaultThreshold(level);
  const cmd = grabVerifyCommand(outRoot, 'mutation');
  if (!cmd || cmd === 'true' || /^skip$/i.test(cmd)) {
    return {
      ok: false,
      skipped: false,
      issues: ['mutation не настроен: добавь recipe mutation в OUTPUT/tooling/verify-commands.md'],
    };
  }

  const { sourceFiles, testFiles } = mutationScopeFiles(root, produces, target.scope);
  const sidecarPath = path.join(outRoot, 'evidence', `${d}.mutation.json`);
  const mutationConfig = cmd;

  if (skipCommands) {
    if (fs.existsSync(sidecarPath)) {
      try {
        const prev = JSON.parse(fs.readFileSync(sidecarPath, 'utf8'));
        const digest = buildSnapshotDigest(root, {
          sourceFiles,
          testFiles,
          mutationConfig,
          runnerVersion: prev.runner_version || '',
        });
        if (prev.snapshot_digest === digest) {
          return { ...prev, ok: prev.ok !== false, skipped_execution: true, threshold };
        }
      } catch {
        /* fall through */
      }
    }
    return {
      ok: false,
      skipped: false,
      issues: ['--skip-commands: нет валидного Dxx.mutation.json для L2/L3 assurance'],
    };
  }

  const r = spawnSync(cmd, { shell: true, cwd: root, encoding: 'utf8', env: { ...process.env, WD_MUTATION_D: d } });
  let report = null;
  const reportPath = path.join(outRoot, 'evidence', `${d}.mutation-report.json`);
  if (fs.existsSync(reportPath)) {
    try {
      report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    } catch {
      /* */
    }
  }
  if (!report && r.stdout) {
    try {
      report = JSON.parse(r.stdout);
    } catch {
      /* */
    }
  }
  if (!report) {
    return {
      ok: false,
      issues: [`mutation exit ${r.status}: нет JSON-отчёта (ожидается evidence/${d}.mutation-report.json или stdout)`],
    };
  }

  const parsed = parseMutationReport(report);
  const policy = target.equivalent_policy || 'require_test_plan_ref';
  const blocking = [];
  for (const m of parsed.surviving_mutants) {
    if (m.equivalent === true) {
      if (policy === 'forbid') blocking.push(`${m.id}: equivalent запрещён`);
      else if (!m.justification || !m.ref) blocking.push(`${m.id}: equivalent без justification/ref`);
    } else blocking.push(m.id || JSON.stringify(m));
  }
  const effectiveKilled =
    parsed.killed +
    parsed.surviving_mutants.filter((m) => m.equivalent === true && m.justification && m.ref).length;
  const effectiveTotal = parsed.total || parsed.killed + parsed.survived;
  const score = effectiveTotal > 0 ? effectiveKilled / effectiveTotal : parsed.score;
  const ok = r.status === 0 && score >= threshold && blocking.length === 0;

  const snapshot_digest = buildSnapshotDigest(root, {
    sourceFiles,
    testFiles,
    mutationConfig,
    runnerVersion: parsed.runner_version,
  });

  const sidecar = {
    d,
    snapshot_digest,
    threshold,
    score,
    killed: parsed.killed,
    survived: parsed.survived,
    surviving_mutants: parsed.surviving_mutants,
    blocking_survivors: blocking,
    runner_version: parsed.runner_version,
    report: `evidence/${d}.mutation-report.json`,
    ok,
    elapsed_seconds: Math.round((r.signal ? 0 : 0) + 0),
  };
  fs.mkdirSync(path.dirname(sidecarPath), { recursive: true });
  fs.writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2), 'utf8');

  const issues = [];
  if (score < threshold) issues.push(`mutation_score ${score.toFixed(3)} < threshold ${threshold}`);
  for (const b of blocking) issues.push(`surviving: ${b}`);
  if (r.status !== 0) issues.push(`mutation command exit ${r.status}`);

  return {
    ok,
    skipped: false,
    score,
    threshold,
    snapshot_digest,
    report: `evidence/${d}.mutation.json`,
    sidecar_path: sidecarPath,
    issues,
    equivalent_policy: policy,
  };
}
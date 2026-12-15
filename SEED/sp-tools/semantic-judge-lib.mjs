import { spawnSync } from 'node:child_process';
import { grabVerifyCommand } from './verify-commands-lib.mjs';

export function runSemanticJudge({ root, outRoot, d, skipCommands, assuranceEnabled }) {
  if (!assuranceEnabled) return { ok: true, skipped: true, reason: 'assurance.disabled' };
  const cmd = grabVerifyCommand(outRoot, 'semantic-judge');
  if (!cmd || cmd === 'true' || /^skip$/i.test(cmd)) {
    return { ok: true, skipped: true, reason: 'semantic-judge not configured' };
  }
  if (skipCommands) return { ok: true, skipped: true, reason: 'skip_commands' };
  const r = spawnSync(cmd, { shell: true, cwd: root, encoding: 'utf8', env: { ...process.env, WD_JUDGE_D: d } });
  return {
    ok: r.status === 0,
    skipped: false,
    issues: r.status === 0 ? [] : [`semantic-judge exit ${r.status}`],
  };
}
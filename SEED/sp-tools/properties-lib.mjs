import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { expandProducesFiles } from './digest-lib.mjs';
import { grabVerifyCommand } from './verify-commands-lib.mjs';
import { parsePropertiesBlock, propertiesBoundInTests } from './property-bind.mjs';

export function runPropertiesGate({
  root,
  outRoot,
  d,
  level,
  promptText,
  produces,
  skipCommands,
  assuranceEnabled,
  enabled,
}) {
  const na = { ok: true, skipped: true, reason: 'not_in_enabled_components' };
  if (!assuranceEnabled || !enabled) return na;
  if (level !== 'L2' && level !== 'L3') return { ok: true, skipped: true, reason: 'level' };

  const ids = parsePropertiesBlock(promptText);
  if (!ids.length) return { ok: true, skipped: true, reason: 'no_properties_section' };

  const testFiles = expandProducesFiles(root, produces).filter((f) => /test|spec/i.test(f));
  const bind = propertiesBoundInTests(root, ids, testFiles);
  if (!bind.ok) return { ok: false, skipped: false, properties_component: 0, issues: bind.issues };

  const cmd = grabVerifyCommand(outRoot, 'properties');
  if (!cmd || cmd === 'true' || /^skip$/i.test(cmd)) {
    return {
      ok: bind.ok,
      skipped: false,
      properties_component: bind.ok ? 1 : 0,
      bound: bind.bound,
      issues: bind.ok ? [] : bind.issues,
    };
  }
  if (skipCommands) {
    return {
      ok: bind.ok,
      skipped: true,
      properties_component: bind.ok ? 1 : 0,
      bound: bind.bound,
      issues: [],
    };
  }
  const r = spawnSync(cmd, { shell: true, cwd: root, encoding: 'utf8', env: { ...process.env, WD_PROPERTIES_D: d } });
  const scorePath = path.join(outRoot, 'evidence', `${d}.properties.json`);
  let score = r.status === 0 ? 1 : 0;
  if (fs.existsSync(scorePath)) {
    try {
      const j = JSON.parse(fs.readFileSync(scorePath, 'utf8'));
      score = Number(j.score ?? score);
    } catch {
      /* */
    }
  }
  const ok = r.status === 0 && bind.ok && score >= 0.7;
  return {
    ok,
    skipped: false,
    properties_component: score,
    bound: bind.bound,
    issues: ok ? [] : ['properties gate fail'],
  };
}
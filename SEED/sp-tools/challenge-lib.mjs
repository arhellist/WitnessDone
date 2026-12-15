import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sealProducerSidecar } from './session-lib.mjs';

export function challengePath(outRoot, d) {
  return path.join(outRoot, 'evidence', `${d}.challenge.json`);
}

export function runChallengeGate({ root, outRoot, d, level, assuranceEnabled, enabled }) {
  const na = { ok: true, skipped: true, reason: 'not_in_enabled_components' };
  if (!assuranceEnabled || !enabled) return na;
  if (level !== 'L2' && level !== 'L3') return { ok: true, skipped: true, reason: 'level' };

  const p = challengePath(outRoot, d);
  if (!fs.existsSync(p)) {
    return { ok: false, skipped: false, issues: [`нет ${path.basename(p)} — sp challenge seal`] };
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return { ok: false, skipped: false, issues: ['challenge sidecar не JSON'] };
  }
  const issues = [];
  if (!data.outcome) issues.push('challenge без outcome');
  else if (data.outcome === 'defect_open') issues.push('challenge: defect_open → tax_pass false');
  else if (data.outcome !== 'axx_too_weak' && data.outcome !== 'pass') {
    issues.push(`challenge outcome неизвестен: ${data.outcome}`);
  }
  if (!data.counterexample_ref) issues.push('challenge без counterexample_ref');
  const component =
    data.outcome === 'axx_too_weak' ? Number(data.challenge_score ?? 0.85) : data.outcome === 'pass' ? 1 : 0;
  const threshold = 0.85;
  const ok = issues.length === 0 && component >= threshold;
  return {
    ok,
    skipped: false,
    challenge_component: Math.min(1, component),
    threshold,
    outcome: data.outcome,
    hash: data.hash || null,
    issues,
  };
}

export function sealChallengeSidecar(root, outRoot, d, payload) {
  const p = challengePath(outRoot, d);
  const body = {
    d,
    sealed_at: new Date().toISOString(),
    hash: crypto.createHash('sha256').update(JSON.stringify(payload || {})).digest('hex'),
    ...payload,
  };
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(body, null, 2), 'utf8');
  const seal = sealProducerSidecar(root, p, 'verifier');
  if (!seal.ok) return seal;
  return { ok: true, file: p };
}
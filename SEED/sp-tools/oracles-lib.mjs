import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sealProducerSidecar } from './session-lib.mjs';

export function oraclesPath(outRoot, d) {
  return path.join(outRoot, 'evidence', `${d}.oracles.json`);
}

export function runOraclesStructural(outRoot, d) {
  const p = oraclesPath(outRoot, d);
  if (!fs.existsSync(p)) return { ok: false, issues: [`нет ${path.basename(p)}`] };
  let data;
  try {
    data = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return { ok: false, issues: ['oracles не JSON'] };
  }
  const issues = [];
  if (!Array.isArray(data.oracles) || !data.oracles.length) issues.push('oracles пуст');
  if (!data.producer?.session_id) issues.push('oracles без producer.session_id (sp oracles seal)');
  return { ok: issues.length === 0, data, issues };
}

export function sealOraclesSidecar(root, outRoot, d, oracles) {
  const p = oraclesPath(outRoot, d);
  const body = {
    d,
    oracles: oracles || [],
    sealed_at: new Date().toISOString(),
    hash: crypto.createHash('sha256').update(JSON.stringify(oracles || [])).digest('hex'),
  };
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(body, null, 2), 'utf8');
  const seal = sealProducerSidecar(root, p, 'verifier');
  if (!seal.ok) return seal;
  return { ok: true, file: p };
}
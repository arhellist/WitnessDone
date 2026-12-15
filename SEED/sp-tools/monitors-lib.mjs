import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const TRACE_TYPES = new Set(['api_response', 'console_log', 'screenshot', 'metric', 'span']);

export function monitorTracePath(outRoot, d) {
  return path.join(outRoot, 'evidence', `${d}.monitor-trace.json`);
}

export function runMonitorsGate({ outRoot, d, level, assuranceEnabled, enabled }) {
  const na = { ok: true, skipped: true, reason: 'not_in_enabled_components' };
  if (!assuranceEnabled || !enabled) return na;
  if (level !== 'L3') return { ok: true, skipped: true, reason: 'level' };

  const p = monitorTracePath(outRoot, d);
  if (!fs.existsSync(p)) {
    return { ok: false, skipped: false, monitors_component: 0, issues: [`нет ${path.basename(p)}`] };
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return { ok: false, skipped: false, monitors_component: 0, issues: ['monitor-trace не JSON'] };
  }
  const issues = [];
  if (data.d && data.d !== d) issues.push('monitor-trace d не совпадает');
  const entries = Array.isArray(data.entries) ? data.entries : [];
  if (!entries.length) issues.push('monitor-trace entries пуст');
  for (const e of entries) {
    if (!TRACE_TYPES.has(e.type)) issues.push(`недопустимый type: ${e.type}`);
    if (!e.ref) issues.push('entry без ref');
  }
  const component = issues.length ? 0 : Number(data.monitors_score ?? 1);
  return {
    ok: issues.length === 0 && component >= 0.7,
    skipped: false,
    monitors_component: component,
    hash: crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),
    issues,
  };
}
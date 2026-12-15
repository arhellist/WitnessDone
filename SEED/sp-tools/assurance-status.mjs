import fs from 'node:fs';
import path from 'node:path';
import { parseProgress } from './progress-lib.mjs';

function progressParse(outRoot) {
  const p = path.join(outRoot, 'roadmaps', 'progress.md');
  if (!fs.existsSync(p)) return { rows: [], issues: ['progress.md отсутствует'] };
  return parseProgress(fs.readFileSync(p, 'utf8'));
}
import { loadAssuranceManifest, mutationDefaultThreshold } from './assurance-manifest.mjs';
import {
  computeAssuranceDepth,
  depthFloorForLevel,
  readEvidenceAct,
  shouldStopNext,
  sumBudgetSeconds,
} from './assurance-lib.mjs';
import { parseMutationTarget } from './mutation-lib.mjs';

export function findPromptFile(outRoot, d) {
  const dir = path.join(outRoot, 'prompts');
  if (!fs.existsSync(dir)) return null;
  const hit = fs.readdirSync(dir).find((f) => f.startsWith(`${d}_`) || f.startsWith(`${d}.`));
  return hit ? path.join(dir, hit) : null;
}

export function promptLevel(outRoot, d) {
  const pf = findPromptFile(outRoot, d);
  if (!pf) return null;
  const text = fs.readFileSync(pf, 'utf8');
  const tax = (text.match(/## VERIFICATION_TAX([\s\S]*?)(?:\n## |\n# |$)/i) || [])[1] || '';
  const m = tax.match(/^\|\s*level\s*\|\s*(L\d)\s*\|/im);
  return m ? m[1].toUpperCase() : null;
}

export function progressLevelForD(outRoot, d) {
  const rows = progressParse(outRoot);
  const row = rows.rows.find((r) => r.id === d);
  if (!row) return null;
  for (const c of row.cells || []) {
    const m = String(c).match(/\b(L[0-3])\b/i);
    if (m) return m[1].toUpperCase();
  }
  return null;
}

export function resolveLevel(outRoot, d) {
  const fromPrompt = promptLevel(outRoot, d);
  const fromProgress = progressLevelForD(outRoot, d);
  if (fromPrompt && fromProgress && fromPrompt !== fromProgress) {
    return { level: null, conflict: `progress (${fromProgress}) ≠ prompt (${fromPrompt}) для ${d}` };
  }
  return { level: fromPrompt || fromProgress, conflict: null };
}

export function currentInProgressD(outRoot) {
  const rows = progressParse(outRoot);
  const hit = rows.rows.filter((r) => r.status === 'in_progress').map((r) => r.id);
  if (hit.length > 1) return { d: null, issue: `несколько in_progress: ${hit.join(', ')}` };
  return { d: hit[0] || null, issue: null };
}

export function buildAssuranceStatus(args, outRoot) {
  const manifest = loadAssuranceManifest(outRoot);
  const profile = (() => {
    try {
      const mf = fs.readFileSync(path.join(outRoot, 'MANIFEST.md'), 'utf8');
      const m = mf.match(/^\|\s*Профиль\s*\|\s*([^|]+)\|/im);
      return m ? m[1].trim() : null;
    } catch {
      return null;
    }
  })();
  const { d, issue: multi } = currentInProgressD(outRoot);
  const base = {
    enabled: manifest.enabled,
    partial_components: manifest.enabled_components,
    partial_label:
      manifest.enabled_components?.length === 1 && manifest.enabled_components[0] === 'mutation'
        ? 'mutation only'
        : (manifest.enabled_components || []).join(', '),
    over_budget: false,
    budget_used_seconds: d ? sumBudgetSeconds(outRoot, d) : 0,
    work_d: d,
    progress_issue: multi,
  };
  if (!manifest.enabled) return { ...base, depth: null, depth_floor: null, tax_pass: null, stop_next: false };

  const targetD = d;
  if (!targetD) return { ...base, depth: 'unknown', depth_floor: null, tax_pass: null, stop_next: false };

  const lv = resolveLevel(outRoot, targetD);
  if (lv.conflict) return { ...base, level_conflict: lv.conflict, stop_next: false };
  const level = lv.level;
  const ev = readEvidenceAct(outRoot, targetD);
  const depthInfo = computeAssuranceDepth(ev || {}, manifest, manifest.enabled_components);
  const mutThr =
    ev?.fit?.assurance?.mutation?.threshold ??
    (() => {
      const pf = findPromptFile(outRoot, targetD);
      if (!pf) return mutationDefaultThreshold(level);
      const target = parseMutationTarget(fs.readFileSync(pf, 'utf8'));
      return target.threshold ?? mutationDefaultThreshold(level);
    })();
  const floorInfo = depthFloorForLevel(level, profile, manifest.enabled_components, mutThr);
  const stop = shouldStopNext({
    level,
    assuranceEnabled: manifest.enabled,
    schemaVersion: ev?.schema_version,
    depth: depthInfo.depth,
    effectiveFloor: floorInfo,
    evidence: ev,
    enabledComponents: manifest.enabled_components,
    soloMode: manifest.solo_mode,
  });
  const budgetLimit = manifest.budget?.total_seconds || 900;
  const overBudget = base.budget_used_seconds > budgetLimit;
  return {
    ...base,
    d: targetD,
    level,
    tax_pass: ev?.tax_pass ?? null,
    assurance_depth: depthInfo.depth,
    depth_floor: floorInfo.floor,
    partial_components: depthInfo.partial_components,
    partial_label: depthInfo.partial_label,
    stop_next: stop.stop,
    stop_reason_component: stop.stop_reason_component || null,
    stop_reason: stop.reason,
    over_budget: overBudget,
    budget_limit_seconds: budgetLimit,
  };
}
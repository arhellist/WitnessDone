import fs from 'node:fs';
import path from 'node:path';
import { loadAssuranceManifest, mutationDefaultThreshold, profileFloorAdjust } from './assurance-manifest.mjs';

export function mutationComponent(evidence) {
  const m = evidence?.fit?.assurance?.mutation;
  if (!m) return 'unknown';
  if (m.skipped) return 'unknown';
  const thr = m.threshold || 0.6;
  if (m.ok === false && m.score == null) return 0;
  const score = m.score ?? 0;
  if (thr <= 0) return 1;
  return score >= thr ? Math.min(1, score) : score / thr;
}

function numericComponent(evidence, key, field, threshold) {
  const block = evidence?.fit?.assurance?.[key];
  if (!block) return 'unknown';
  if (block.skipped) return 'unknown';
  const v = block[field];
  if (typeof v !== 'number') return block.ok === false ? 0 : 'unknown';
  if (threshold != null && v < threshold && block.ok === false) return v;
  return Math.min(1, v);
}

export function computeAssuranceDepth(evidence, manifestAssurance, enabledOverride) {
  const enabled = enabledOverride || manifestAssurance?.enabled_components || ['mutation'];
  const components = {};
  const scores = [];

  const add = (name, val) => {
    if (val === 'unknown') return 'unknown';
    components[name] = val;
    scores.push(val);
    return null;
  };

  if (enabled.includes('mutation')) {
    const mc = mutationComponent(evidence);
    if (add('mutation', mc) === 'unknown') {
      return { depth: 'unknown', partial_components: enabled, components, partial_label: partialLabel(enabled) };
    }
  }
  if (enabled.includes('challenge')) {
    const cc = numericComponent(evidence, 'challenge', 'challenge_component', 0.85);
    if (cc === 'unknown') {
      return { depth: 'unknown', partial_components: enabled, components, partial_label: partialLabel(enabled) };
    }
    add('challenge', cc);
  }
  if (enabled.includes('independence')) {
    const ic = numericComponent(evidence, 'independence', 'independence_component');
    if (ic === 'unknown') {
      return { depth: 'unknown', partial_components: enabled, components, partial_label: partialLabel(enabled) };
    }
    add('independence', ic);
  }
  if (enabled.includes('properties')) {
    const pc = numericComponent(evidence, 'properties', 'properties_component', 0.7);
    if (pc === 'unknown') {
      return { depth: 'unknown', partial_components: enabled, components, partial_label: partialLabel(enabled) };
    }
    add('properties', pc);
  }
  if (enabled.includes('monitors')) {
    const mc = numericComponent(evidence, 'monitors', 'monitors_component', 0.7);
    if (mc === 'unknown') {
      return { depth: 'unknown', partial_components: enabled, components, partial_label: partialLabel(enabled) };
    }
    add('monitors', mc);
  }

  if (!scores.length) {
    return { depth: 'unknown', partial_components: enabled, components, partial_label: partialLabel(enabled) };
  }
  const depth = Math.round(Math.min(...scores) * 1000) / 1000;
  return {
    depth,
    partial_components: enabled,
    partial_label: partialLabel(enabled),
    components,
  };
}

function partialLabel(enabled) {
  if (enabled.length === 1 && enabled[0] === 'mutation') return 'mutation only';
  return enabled.join(', ');
}

export function depthFloorForLevel(level, profile, enabledComponents, promptMutationThreshold) {
  const thresholds = [];
  let binding = null;
  if (enabledComponents?.includes('mutation')) {
    const t = promptMutationThreshold ?? mutationDefaultThreshold(level);
    thresholds.push(t);
    binding = { component: 'mutation', value: t };
  }
  if (enabledComponents?.includes('independence')) {
    const t = level === 'L3' ? 0.7 : 0.5;
    thresholds.push(t);
    if (!binding || t > binding.value) binding = { component: 'independence', value: t };
  }
  if (enabledComponents?.includes('challenge')) {
    thresholds.push(0.85);
    if (!binding || 0.85 > binding.value) binding = { component: 'challenge', value: 0.85 };
  }
  if (enabledComponents?.includes('properties')) thresholds.push(0.7);
  if (enabledComponents?.includes('monitors')) thresholds.push(0.7);
  if (!thresholds.length) return { floor: null, stop_reason_component: null };
  const base = Math.max(...thresholds);
  const adjust = profileFloorAdjust(profile);
  const floor = Math.max(0.5, base + adjust);
  return { floor, stop_reason_component: binding?.component || 'mutation' };
}

export function shouldStopNext({
  level,
  assuranceEnabled,
  schemaVersion,
  depth,
  effectiveFloor,
  evidence,
  enabledComponents,
  soloMode,
}) {
  if (!assuranceEnabled) return { stop: false, reason: null };
  if (level !== 'L2' && level !== 'L3') return { stop: false, reason: null };
  const sv = Number(schemaVersion);
  if (!sv || sv < 2) return { stop: false, reason: null };
  if (depth === 'unknown') return { stop: false, reason: null };
  const floor = typeof effectiveFloor === 'object' ? effectiveFloor.floor : effectiveFloor;
  const stopComponent =
    typeof effectiveFloor === 'object' ? effectiveFloor.stop_reason_component : 'mutation';
  if (floor == null) return { stop: false, reason: null };
  if (typeof depth === 'number' && depth < floor) {
    const ind = evidence?.fit?.assurance?.independence;
    let reason = `depth ${depth} < floor ${floor}`;
    if (
      soloMode &&
      enabledComponents?.includes('independence') &&
      ind?.independence_tier === 'fresh_context_solo'
    ) {
      reason = `solo: independence caps depth at ${ind.independence_component} below floor ${floor}`;
    }
    return {
      stop: true,
      stop_reason_component: stopComponent,
      reason,
    };
  }
  return { stop: false, reason: null };
}

export function readEvidenceAct(outRoot, d) {
  const p = path.join(outRoot, 'evidence', `${d}.json`);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

export function sumBudgetSeconds(outRoot, d) {
  let sum = 0;
  for (const suffix of ['mutation', 'oracles', 'challenge', 'properties']) {
    const p = path.join(outRoot, 'evidence', `${d}.${suffix}.json`);
    if (!fs.existsSync(p)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(p, 'utf8'));
      sum += Number(j.elapsed_seconds) || 0;
    } catch {
      /* */
    }
  }
  return sum;
}

export function assuranceDoctorIssues(ev, level, assuranceCfg) {
  if (!assuranceCfg.enabled) return [];
  const sv = Number(ev?.schema_version);
  if (!sv || sv < 2) return [];
  const issues = [];
  const enabled = assuranceCfg.enabled_components || [];
  const a = ev?.fit?.assurance;
  if (!a) issues.push('нет fit.assurance при schema_version≥2');
  if (level === 'L2' || level === 'L3') {
    if (enabled.includes('mutation') && !a?.mutation) issues.push('нет fit.assurance.mutation');
    if (enabled.includes('challenge') && !a?.challenge) issues.push('нет fit.assurance.challenge');
    if (enabled.includes('independence') && !a?.independence) issues.push('нет fit.assurance.independence');
  }
  return issues;
}
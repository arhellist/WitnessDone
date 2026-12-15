import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_WD_ENABLED_COMPONENTS } from './verify-gates/registry.mjs';

function tableFields(text) {
  const fields = {};
  for (const line of text.split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim()).filter((_, i, a) => i > 0 && i < a.length - 1);
    if (cells.length < 2) continue;
    const key = cells[0];
    if (/^[-:]+$/.test(key) || /поле/i.test(key)) continue;
    fields[key] = cells[1];
  }
  return fields;
}

function parseBool(v) {
  if (!v) return false;
  const s = String(v).trim().toLowerCase();
  return s === 'true' || s === 'да' || s === 'yes' || s === '1';
}

function parseJsonList(v) {
  if (!v || !String(v).trim()) return null;
  const s = String(v).trim();
  if (s.startsWith('[')) {
    try {
      const j = JSON.parse(s);
      return Array.isArray(j) ? j.map(String) : null;
    } catch {
      return null;
    }
  }
  return s.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
}

export function loadAssuranceManifest(outRoot) {
  const mf = path.join(outRoot, 'MANIFEST.md');
  const empty = {
    enabled: false,
    solo_mode: false,
    enabled_components: ['mutation'],
    over_budget: 'warn',
    budget: {},
    factory_version: null,
  };
  if (!fs.existsSync(mf)) return empty;
  const fields = tableFields(fs.readFileSync(mf, 'utf8'));
  const ver = fields['Версия фабрики'] || fields['версия фабрики'] || null;
  const comps =
    parseJsonList(fields['assurance.enabled_components']) ||
    defaultComponentsForVersion(ver);
  return {
    enabled: parseBool(fields['assurance.enabled']),
    solo_mode: parseBool(fields['assurance.solo_mode']),
    enabled_components: comps,
    over_budget: (fields['assurance.over_budget'] || 'warn').trim(),
    budget: {
      total_seconds: Number(fields['assurance.budget.total_seconds']) || 900,
      mutation_seconds: Number(fields['assurance.budget.mutation_seconds']) || 600,
    },
    factory_version: ver,
  };
}

function defaultComponentsForVersion(ver) {
  if (!ver) return DEFAULT_WD_ENABLED_COMPONENTS['1.32.0'];
  const parts = String(ver).split('.').map(Number);
  if (parts[0] > 1 || (parts[0] === 1 && parts[1] >= 35)) return DEFAULT_WD_ENABLED_COMPONENTS['1.35.0'];
  if (parts[1] >= 34) return DEFAULT_WD_ENABLED_COMPONENTS['1.34.0'];
  if (parts[1] >= 33) return DEFAULT_WD_ENABLED_COMPONENTS['1.33.0'];
  return DEFAULT_WD_ENABLED_COMPONENTS['1.32.0'];
}

export function mutationDefaultThreshold(level) {
  if (level === 'L3') return 0.8;
  if (level === 'L2') return 0.6;
  if (level === 'L1') return 0.4;
  return 0;
}

export function profileFloorAdjust(profile) {
  const p = String(profile || '').toLowerCase();
  if (p.includes('web-app')) return -0.15;
  if (p === 'custom' || p.includes('custom')) return -0.1;
  return 0;
}
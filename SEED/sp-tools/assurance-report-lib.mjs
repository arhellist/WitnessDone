import fs from 'node:fs';
import path from 'node:path';
import { parseProgress } from './progress-lib.mjs';
import { loadAssuranceManifest } from './assurance-manifest.mjs';
import { computeAssuranceDepth, readEvidenceAct } from './assurance-lib.mjs';

export function buildAssuranceReport(root, outRoot) {
  const manifest = loadAssuranceManifest(outRoot);
  const progPath = path.join(outRoot, 'roadmaps', 'progress.md');
  const rows = fs.existsSync(progPath)
    ? parseProgress(fs.readFileSync(progPath, 'utf8')).rows.filter((r) => r.status === 'done')
    : [];
  const perD = [];
  const depths = [];
  let unknownCount = 0;
  for (const r of rows) {
    const ev = readEvidenceAct(outRoot, r.id);
    if (!ev) continue;
    const depthInfo = computeAssuranceDepth(ev, manifest, manifest.enabled_components);
    if (depthInfo.depth === 'unknown') unknownCount += 1;
    else if (typeof depthInfo.depth === 'number') depths.push(depthInfo.depth);
    perD.push({
      d: r.id,
      level: ev.level,
      tax_pass: ev.tax_pass === true,
      assurance_depth: depthInfo.depth,
      partial_components: depthInfo.partial_components,
    });
  }
  const minDepth = depths.length ? Math.min(...depths) : null;
  const avgDepth = depths.length ? depths.reduce((a, b) => a + b, 0) / depths.length : null;
  return {
    generated_at: new Date().toISOString(),
    assurance_enabled: manifest.enabled,
    enabled_components: manifest.enabled_components,
    per_scope: perD,
    release: {
      assurance_depth_min: minDepth,
      assurance_depth_avg: avgDepth != null ? Math.round(avgDepth * 1000) / 1000 : null,
      assurance_unknown_d_count: unknownCount,
    },
  };
}

export function writeAssuranceReport(outRoot, report) {
  const dir = path.join(outRoot, 'assurance');
  fs.mkdirSync(dir, { recursive: true });
  const jsonPath = path.join(dir, 'ASSURANCE-release.json');
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');
  const md = [
    '# Assurance report',
    '',
    `generated: ${report.generated_at}`,
    `enabled: ${report.assurance_enabled}`,
    `components: ${(report.enabled_components || []).join(', ')}`,
    '',
    `release min depth: ${report.release.assurance_depth_min ?? '—'}`,
    `release avg depth: ${report.release.assurance_depth_avg ?? '—'}`,
    `unknown D count: ${report.release.assurance_unknown_d_count}`,
    '',
    '| D | level | tax_pass | depth |',
    '|---|---|---|---|',
    ...report.per_scope.map(
      (r) => `| ${r.d} | ${r.level || '—'} | ${r.tax_pass} | ${r.assurance_depth} |`,
    ),
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'ASSURANCE-release.md'), md, 'utf8');
  return { jsonPath, mdPath: path.join(dir, 'ASSURANCE-release.md') };
}
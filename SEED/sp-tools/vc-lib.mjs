import fs from 'node:fs';
import path from 'node:path';

export function parseVerificationContractRef(promptText) {
  const block = (promptText.match(/## FIT_CHECKS([\s\S]*?)(?:\n## |\n# |$)/i) || [])[1] || '';
  const m = block.match(/^\|\s*verification_contract_ref\s*\|\s*([^|]+)\|/im);
  if (!m) return null;
  const v = m[1].trim();
  if (!v || /^—$|^-$|^none$|^нет$/i.test(v)) return null;
  return v.replace(/`/g, '').trim();
}

export function resolveVcPath(root, outRoot, ref) {
  const clean = ref.replace(/^OUTPUT\//, '');
  const candidates = [
    path.join(outRoot, clean),
    path.join(root, ref),
    path.join(root, clean),
  ];
  for (const p of candidates) if (fs.existsSync(p)) return p;
  return null;
}

export function validateVcArtifact(root, outRoot, promptText) {
  const ref = parseVerificationContractRef(promptText);
  if (!ref) return { ok: true, skipped: true, reason: 'no_verification_contract_ref' };
  const abs = resolveVcPath(root, outRoot, ref);
  if (!abs) return { ok: false, skipped: false, issues: [`VC не найден: ${ref}`] };
  const text = fs.readFileSync(abs, 'utf8');
  const issues = [];
  if (!/verifier.brief|VERIFIER_BRIEF/i.test(text)) issues.push('VC без verifier brief');
  if (!/derived_from_vc|DERIVED_FROM_VC/i.test(text) && !/acceptance/i.test(text)) {
    issues.push('VC без привязки к acceptance / derived_from_vc');
  }
  return { ok: issues.length === 0, skipped: false, ref, path: abs, issues };
}
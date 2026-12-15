import fs from 'node:fs';
import path from 'node:path';

const DEFAULTS = {
  lint: 'npm run lint',
  typecheck: 'npx tsc --noEmit',
  test: 'npm test',
  mutation: null,
  challenge: null,
  oracle_test: null,
};

export function loadVerifyCommands(outRoot) {
  const p = path.join(outRoot, 'tooling', 'verify-commands.md');
  const picked = { ...DEFAULTS };
  if (!fs.existsSync(p)) return picked;
  const t = fs.readFileSync(p, 'utf8');
  for (const key of Object.keys(DEFAULTS)) {
    const v = grabFromText(t, key);
    if (v) picked[key] = v;
  }
  return picked;
}

export function grabVerifyCommand(outRoot, label) {
  const p = path.join(outRoot, 'tooling', 'verify-commands.md');
  if (!fs.existsSync(p)) return DEFAULTS[label] || null;
  return grabFromText(fs.readFileSync(p, 'utf8'), label) || DEFAULTS[label] || null;
}

function grabFromText(t, label) {
  const inline = t.match(new RegExp(`^[\\s|>*_-]*${label}\\s*(?:[:=]|\\|)\\s*\`([^\`\\n]+)\``, 'im'));
  if (inline) return inline[1].trim();
  const plain = t.match(new RegExp(`^[\\s|>*_-]*${label}\\s*(?:[:=]|\\|)\\s*([^\\n|]+)$`, 'im'));
  return plain ? plain[1].trim() : null;
}
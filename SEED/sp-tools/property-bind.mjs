import fs from 'node:fs';
import path from 'node:path';

/** Связь PROPERTIES ↔ тесты (аналог acceptance-bind, упрощённо). */
export function parsePropertiesBlock(promptText) {
  const block = (promptText.match(/## PROPERTIES([\s\S]*?)(?:\n## |\n# |$)/i) || [])[1] || '';
  const ids = [];
  for (const line of block.split('\n')) {
    const m = line.match(/^\|\s*(P\d+\.\d+)\s*\|/);
    if (m) ids.push(m[1]);
  }
  return ids;
}

export function propertiesBoundInTests(root, propertyIds, testFiles) {
  const issues = [];
  const bound = new Set();
  for (const rel of testFiles) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    const t = fs.readFileSync(abs, 'utf8');
    for (const id of propertyIds) {
      if (new RegExp(`@property\\s+${id}\\b|['\`"]${id}`).test(t)) bound.add(id);
    }
  }
  for (const id of propertyIds) {
    if (!bound.has(id)) issues.push(`property ${id} без теста (@property или ID в имени)`);
  }
  return { ok: issues.length === 0, bound: [...bound], issues };
}
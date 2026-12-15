import fs from 'node:fs';
import path from 'node:path';
import { expandProduces, fileDigest, sha256 } from './evidence-lib.mjs';

export function sha256Text(text) {
  return sha256(String(text ?? ''));
}

export function sha256Json(obj) {
  return sha256(JSON.stringify(obj, Object.keys(obj).sort()));
}

/** Снимок для mutation sidecar / inputs_digest. */
export function buildSnapshotDigest(root, { sourceFiles = [], testFiles = [], mutationConfig = '', runnerVersion = '' }) {
  const files = [];
  for (const rel of [...sourceFiles, ...testFiles].sort()) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    files.push({ path: rel, hash: fileDigest(abs) });
  }
  return sha256Json({
    files,
    mutation_config: mutationConfig,
    runner_version: runnerVersion,
  });
}

export function expandProducesFiles(root, produces) {
  return expandProduces(root, produces || []);
}
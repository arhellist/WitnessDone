import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SESSION_REL = '.sp/session.json';

export function sessionPath(root) {
  return path.join(root, SESSION_REL);
}

export function readSession(root) {
  const p = sessionPath(root);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

export function startSession(root, { d, role, model, agent_id }) {
  const sess = {
    session_id: crypto.randomUUID(),
    role,
    d,
    model: model || null,
    agent_id: agent_id || null,
    started_at: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(sessionPath(root)), { recursive: true });
  fs.writeFileSync(sessionPath(root), JSON.stringify(sess, null, 2), 'utf8');
  return sess;
}

export function sealProducerSidecar(root, sidecarPath, role) {
  const sess = readSession(root);
  if (!sess || sess.role !== role) return { ok: false, issues: ['нет активной сессии sp session start'] };
  const producer = {
    session_id: sess.session_id,
    role: sess.role,
    model: sess.model,
    agent_id: sess.agent_id,
  };
  let data = {};
  if (fs.existsSync(sidecarPath)) {
    try {
      data = JSON.parse(fs.readFileSync(sidecarPath, 'utf8'));
    } catch {
      return { ok: false, issues: ['sidecar не JSON'] };
    }
  }
  data.producer = producer;
  fs.writeFileSync(sidecarPath, JSON.stringify(data, null, 2), 'utf8');
  return { ok: true, producer };
}
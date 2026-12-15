import fs from 'node:fs';
import path from 'node:path';
import { readSession } from './session-lib.mjs';
import { validateVcArtifact } from './vc-lib.mjs';

export const TIER_COMPONENT = {
  independent: 1.0,
  fresh_context: 0.7,
  fresh_context_solo: 0.5,
  shared: 0.0,
};

export function readSidecar(outRoot, d, suffix) {
  const p = path.join(outRoot, 'evidence', `${d}.${suffix}.json`);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return { __broken: true };
  }
}

export function tierFromSessions({ builder, verifier, soloMode, vcOk, verifierTouchesProduces }) {
  if (!builder?.session_id || !verifier?.session_id) return { tier: 'shared', component: 0 };
  if (verifierTouchesProduces) return { tier: 'shared', component: 0 };
  if (builder.session_id === verifier.session_id) return { tier: 'shared', component: 0 };
  if (!vcOk) return { tier: 'fresh_context', component: 0.7 };

  const bModel = builder.model || null;
  const vModel = verifier.model || null;
  let tier = 'fresh_context';
  if (bModel && vModel && bModel !== vModel) tier = 'independent';
  else if (!bModel && !vModel) tier = 'fresh_context';
  else if (soloMode && bModel === vModel) tier = 'fresh_context_solo';
  else if (bModel && vModel && bModel === vModel) tier = 'fresh_context';

  if (tier === 'independent' && (!bModel || !vModel)) tier = 'fresh_context';

  return { tier, component: TIER_COMPONENT[tier] ?? 0 };
}

export function runIndependenceCheck({
  root,
  outRoot,
  d,
  level,
  promptText,
  soloMode,
  assuranceEnabled,
  enabled,
}) {
  const na = { ok: true, skipped: true, reason: 'not_in_enabled_components' };
  if (!assuranceEnabled || !enabled) return na;
  if (level !== 'L2' && level !== 'L3') return { ok: true, skipped: true, reason: 'level' };

  const vc = validateVcArtifact(root, outRoot, promptText);
  const oracles = readSidecar(outRoot, d, 'oracles');
  const challenge = readSidecar(outRoot, d, 'challenge');
  const verifier =
    (challenge && challenge.producer) || (oracles && oracles.producer) || readSession(root);
  const builderSide =
    readSidecar(outRoot, d, 'mutation')?.producer ||
    (oracles && oracles.builder) ||
    null;
  const evidencePath = path.join(outRoot, 'evidence', `${d}.json`);
  let builder = builderSide;
  if (!builder && fs.existsSync(evidencePath)) {
    try {
      const ev = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
      if (ev?.fit?.assurance?.builder_session_id) {
        builder = { session_id: ev.fit.assurance.builder_session_id, role: 'builder' };
      }
    } catch {
      /* */
    }
  }
  if (!builder?.session_id) {
    return {
      ok: false,
      skipped: false,
      issues: ['builder_session_id пуст — выполни sp session start --role builder до кода'],
    };
  }
  if (!verifier?.session_id) {
    return {
      ok: false,
      skipped: false,
      issues: ['verifier session не записана — sp session start --role verifier + seal'],
    };
  }

  const verifierTouchesProduces = Boolean(
    challenge?.verifier_inputs_produces || oracles?.verifier_inputs_produces,
  );
  const { tier, component } = tierFromSessions({
    builder,
    verifier,
    soloMode,
    vcOk: vc.ok,
    verifierTouchesProduces,
  });
  const threshold = level === 'L3' ? 0.7 : 0.5;
  const ok = component >= threshold;
  return {
    ok,
    skipped: false,
    independence_tier: tier,
    independence_component: component,
    threshold,
    vc: vc.ok,
    issues: ok ? [] : [`independence ${component} < threshold ${threshold} (${tier})`],
  };
}
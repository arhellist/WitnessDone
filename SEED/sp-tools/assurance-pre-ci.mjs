import { runMutationCheck } from './mutation-lib.mjs';
import { runIndependenceCheck } from './independence-lib.mjs';
import { runChallengeGate } from './challenge-lib.mjs';
import { runPropertiesGate } from './properties-lib.mjs';
import { runMonitorsGate } from './monitors-lib.mjs';
import { computeAssuranceDepth } from './assurance-lib.mjs';
import { sealProducerSidecar } from './session-lib.mjs';

export function runAssurancePreCi(ctx) {
  const {
    root,
    outRoot,
    d,
    level,
    promptText,
    produces,
    skipCommands,
    assuranceCfg,
    sess,
  } = ctx;
  const enabled = assuranceCfg.enabled_components || ['mutation'];
  const fitAssurance = {};
  const issues = [];

  if (enabled.includes('mutation')) {
    const mut = runMutationCheck({
      root,
      outRoot,
      d,
      level,
      promptText,
      produces,
      skipCommands,
      assuranceEnabled: true,
    });
    fitAssurance.mutation = {
      ok: mut.ok,
      skipped: mut.skipped,
      score: mut.score,
      threshold: mut.threshold,
      report: mut.report,
      snapshot_digest: mut.snapshot_digest,
      equivalent_policy: mut.equivalent_policy,
    };
    if (mut.sidecar_path && sess?.session_id) {
      sealProducerSidecar(root, mut.sidecar_path, 'builder');
    }
    for (const i of mut.issues || []) issues.push(`mutation: ${i}`);
    if (!mut.ok && !mut.skipped) issues.push('mutation failed');
  }

  if (sess?.session_id) fitAssurance.builder_session_id = sess.session_id;

  if (enabled.includes('challenge')) {
    const ch = runChallengeGate({
      root,
      outRoot,
      d,
      level,
      assuranceEnabled: assuranceCfg.enabled,
      enabled: true,
    });
    fitAssurance.challenge = {
      ok: ch.ok,
      skipped: ch.skipped,
      challenge_component: ch.challenge_component,
      threshold: ch.threshold,
      outcome: ch.outcome,
    };
    for (const i of ch.issues || []) issues.push(`challenge: ${i}`);
  }

  if (enabled.includes('independence')) {
    const ind = runIndependenceCheck({
      root,
      outRoot,
      d,
      level,
      promptText,
      soloMode: assuranceCfg.solo_mode,
      assuranceEnabled: assuranceCfg.enabled,
      enabled: true,
    });
    fitAssurance.independence = {
      ok: ind.ok,
      skipped: ind.skipped,
      independence_tier: ind.independence_tier,
      independence_component: ind.independence_component,
      threshold: ind.threshold,
    };
    for (const i of ind.issues || []) issues.push(`independence: ${i}`);
  }

  if (enabled.includes('properties')) {
    const pr = runPropertiesGate({
      root,
      outRoot,
      d,
      level,
      promptText,
      produces,
      skipCommands,
      assuranceEnabled: assuranceCfg.enabled,
      enabled: true,
    });
    fitAssurance.properties = {
      ok: pr.ok,
      skipped: pr.skipped,
      properties_component: pr.properties_component,
    };
    for (const i of pr.issues || []) issues.push(`properties: ${i}`);
  }

  if (enabled.includes('monitors')) {
    const mon = runMonitorsGate({
      outRoot,
      d,
      level,
      assuranceEnabled: assuranceCfg.enabled,
      enabled: true,
    });
    fitAssurance.monitors = {
      ok: mon.ok,
      skipped: mon.skipped,
      monitors_component: mon.monitors_component,
    };
    for (const i of mon.issues || []) issues.push(`monitors: ${i}`);
  }

  const depthInfo = computeAssuranceDepth({ fit: { assurance: fitAssurance } }, assuranceCfg, enabled);
  fitAssurance.depth = depthInfo.depth;
  fitAssurance.partial_components = depthInfo.partial_components;
  fitAssurance.partial_label = depthInfo.partial_label;

  const taxComponentsOk =
    (!enabled.includes('mutation') || fitAssurance.mutation?.ok !== false) &&
    (!enabled.includes('challenge') || fitAssurance.challenge?.ok !== false) &&
    (!enabled.includes('independence') || fitAssurance.independence?.ok !== false) &&
    (!enabled.includes('properties') || fitAssurance.properties?.ok !== false) &&
    (!enabled.includes('monitors') || fitAssurance.monitors?.ok !== false);

  return { fitAssurance, issues, taxComponentsOk, depthInfo };
}
/**
 * Реестр гейтов sp-verify — единый список для help(), main() и validate.sh.
 */
export const GATE_NAMES = [
  'pre_ci',
  'change',
  'd-prompt-quality',
  'acceptance',
  'product-smoke',
  'runtime-plan',
  'runtime',
  'self-audit',
  'baseline',
  'pre_release',
  'evidence-sync',
  'spec-packet',
  'mutation',
  'acceptance-challenge',
  'independent',
  'properties',
  'runtime-monitors',
  'assurance',
  'semantic-judge',
];

export const DEFAULT_WD_ENABLED_COMPONENTS = {
  '1.32.0': ['mutation'],
  '1.33.0': ['mutation', 'challenge', 'independence'],
  '1.34.0': ['mutation', 'challenge', 'independence', 'properties'],
  '1.35.0': ['mutation', 'challenge', 'independence', 'properties', 'monitors'],
};

export function isKnownGate(name) {
  return GATE_NAMES.includes(name);
}
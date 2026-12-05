import {
  CounterKind,
  ELEMENT_BY_ID,
  ElementId,
  HIGH_ORDER_WORDS,
  MODIFIER_SPECS,
  ModifierFlags,
  SUFFIX_TABLE,
  SpellKind,
} from './iphcedicaData';

export const TAU = Math.PI * 2; // 6.283185307179586
export const RIENSTICA_KJ_PER_ES = 3.683;
export const FRA_DURATION_SEC = 6.0;

/** Output mana A_out [S] from input mana A_in [S] (CDE v3.1 Eq 1) */
export function calcAout(ain: number): number {
  if (ain <= 0) return 0;
  const ratio = ain / TAU;
  const r4 = ratio * ratio * ratio * ratio;
  return ain / Math.pow(1 + r4, 0.25);
}

/** Generalized materialization factor K (ERI v2.0 Eq 5) */
export function calcK(aout: number, n = 1.0): number {
  if (aout <= 0) return 0;
  return 1 - Math.exp(-TAU * Math.pow(aout, n + 1));
}

/** Overload multiplier 1 + (A_in / tau)^4 */
export function calcOverloadMultiplier(ain: number): number {
  if (ain <= 0) return 1;
  const ratio = ain / TAU;
  return 1 + ratio * ratio * ratio * ratio;
}

/** Total spell cost C [Ar] (CDE v3.1 Eq 3 & Cost v2.0) */
export function calcCost(ain: number, loadF: number): number {
  if (ain <= 0) return 0;
  return ain * loadF * calcOverloadMultiplier(ain);
}

/** Spell energy E [R] (ERI v2.0 Law 4) */
export function calcEnergy(aout: number, n = 1.0, H = 1.0): number {
  if (aout <= 0) return 0;
  return (H / (n + 1)) * Math.pow(aout, n + 1);
}

/** Physical interference J [Es] and physical work W_phys [kJ] (ERI v2.0 Laws 2 & 3) */
export function calcPhysicalInterference(aout: number, n = 1.0, H = 1.0): { j: number; kJ: number } {
  if (aout <= 0) return { j: 0, kJ: 0 };
  const j = H * Math.pow(aout, n);
  return { j, kJ: j * RIENSTICA_KJ_PER_ES };
}

/** Damage D [T] (CDE v3.1 Eq 4) */
export function calcDamage(aout: number, phaseRad: number, n = 1.0): number {
  if (aout <= 0 || phaseRad <= 0) return 0;
  const clampedG = Math.min(Math.PI / 2, Math.max(0, phaseRad));
  const k = calcK(aout, n);
  return k * Math.exp(aout - 1) * Math.sin(clampedG);
}

/** Damage Phase Theory v1.0 (Method A: final clamp) */
export function calcDamagePhaseRad(params: {
  gapDeg: number;
  attackerHp: number;
  attackerMaxHp: number;
  gasDeg?: number;
  gdpDeg: number;
  gdsDeg?: number;
  gsDeg?: number;
}): number {
  const hpRatio = params.attackerMaxHp > 0 ? Math.max(0, Math.min(1, params.attackerHp / params.attackerMaxHp)) : 0;
  const hpFactor = 0.5 + hpRatio * 0.5;
  const gaDeg = params.gapDeg * hpFactor + (params.gasDeg ?? 0);
  const gdDeg = params.gdpDeg + (params.gdsDeg ?? 0);
  const rawDeg = gaDeg - gdDeg + (params.gsDeg ?? 0);
  const clampedDeg = Math.min(90, Math.max(0, rawDeg));
  return (clampedDeg * Math.PI) / 180;
}

/** Inverse: residual Energy E_rem [R] -> A_out_eq, A_in_eq, T_eq, D_rem (CDE v3.1 & ERI v2.0) */
export function invertEnergy(
  energy: number,
  loadF: number,
  phaseRad: number,
  n = 1.0,
  H = 1.0,
): { aoutEq: number; ainEq: number; costEq: number; damageRem: number } {
  if (energy <= 1e-6) {
    return { aoutEq: 0, ainEq: 0, costEq: 0, damageRem: 0 };
  }
  const rawAout = Math.pow(((n + 1) * energy) / H, 1 / (n + 1));
  const safeAout = Math.min(rawAout, TAU - 1e-5);
  const ratio = safeAout / TAU;
  const denom = Math.max(1e-8, 1 - ratio * ratio * ratio * ratio);
  const ainEq = safeAout / Math.pow(denom, 0.25);
  const costEq = (loadF * safeAout) / Math.pow(denom, 1.25);
  const damageRem = calcDamage(safeAout, phaseRad, n);
  return { aoutEq: safeAout, ainEq, costEq, damageRem };
}

/** Compute intrinsic 6-factor load F = F1 * F2 * F3 * Fe * Fs * Fo */
export function calcIntrinsicLoadF(
  element: ElementId,
  kind: SpellKind,
  modifiers: ModifierFlags,
  barrierFra = 1,
  targetCount = 1,
  fs = 1.0,
): { f: number; f1: number; f2: number; f3: number; fe: number; gasDeg: number; gdsDeg: number } {
  const spec = ELEMENT_BY_ID[element];
  const f1 = spec.f1;
  const f2 = targetCount;
  const f3 = kind === 'barrier' ? Math.max(1, barrierFra) : 1.0;

  let feAdd = 0;
  let gasDeg = 0;
  let gdsDeg = 0;

  if (kind === 'attack' || kind === 'attack_all') {
    if (modifiers.legtha) {
      feAdd += MODIFIER_SPECS.legtha.feAdd;
      gasDeg += MODIFIER_SPECS.legtha.gasDeg;
    }
    if (modifiers.maias) {
      feAdd += MODIFIER_SPECS.maias.feAdd;
      gasDeg += MODIFIER_SPECS.maias.gasDeg;
    }
  } else {
    if (modifiers.esse) {
      feAdd += MODIFIER_SPECS.esse.feAdd;
    }
    if (modifiers.emes) {
      feAdd += MODIFIER_SPECS.emes.feAdd;
      gdsDeg += MODIFIER_SPECS.emes.gdsDeg;
    }
  }

  const fe = 1 + feAdd;
  const f = f1 * f2 * f3 * fe * fs;
  return { f, f1, f2, f3, fe, gasDeg, gdsDeg };
}

export const RECAST_SCALE = 0.75;

/** Recast time in seconds (Easy Mode v2.2 §2.3 scaled by 0.75x) */
export function calcRecastSec(ain: number, kind: SpellKind, modifiers: ModifierFlags): number {
  const deg = ain < 2.0 ? 0 : Math.min(5, Math.floor(ain / 2.0));
  const baseTable: Record<number, number> = {
    0: 0.18,
    1: 0.25,
    2: 0.42,
    3: 0.62,
    4: 0.85,
    5: 1.1,
  };
  let recast = (baseTable[deg] ?? 1.1) * RECAST_SCALE;
  if (kind === 'attack_all') {
    recast *= 1.15;
  }
  if (kind !== 'attack' && kind !== 'attack_all' && modifiers.esse) {
    recast *= MODIFIER_SPECS.esse.recastMult;
  }
  return recast;
}

/** Affinity relation between element A and element B */
export type AffinityRelation =
  | 'same'
  | 'strong'   // A is strong against B (1:2 cancellation)
  | 'weak'     // A is weak against B (2:1)
  | 'opposing' // Light vs Dark (resonance amplification)
  | 'force_a'  // A is Force vs non-Force B
  | 'force_b'  // B is Force vs non-Force A
  | 'normal';

const STRONG_PAIRS: ReadonlySet<string> = new Set([
  'water>fire',
  'fire>ice',
  'ice>water',
  'water>earth',
  'earth>wind',
  'wind>water',
  'lightning>water',
]);

export function getAffinityRelation(a: ElementId, b: ElementId): AffinityRelation {
  if (a === b) return 'same';
  if ((a === 'light' && b === 'dark') || (a === 'dark' && b === 'light')) return 'opposing';
  if (STRONG_PAIRS.has(`${a}>${b}`)) return 'strong';
  if (STRONG_PAIRS.has(`${b}>${a}`)) return 'weak';
  if (a === 'force') return 'force_a';
  if (b === 'force') return 'force_b';
  return 'normal';
}

export interface CollisionOutcome {
  winner: 'a' | 'b' | 'tie';
  remainingEnergy: number;
  relation: AffinityRelation;
  ruleLabel: string;
}

/**
 * 5 Great Energy Collision Rules (Elemental Affinity v2.0 — Continuous, No Upper Cap)
 */
export function resolveSpellCollision(
  elemA: ElementId,
  energyA: number,
  elemB: ElementId,
  energyB: number,
): CollisionOutcome {
  const relation = getAffinityRelation(elemA, elemB);

  if (relation === 'strong') {
    // A is strong vs B (1:2 cancellation)
    const halfB = 0.5 * energyB;
    if (Math.abs(energyA - halfB) <= 1e-6) {
      return { winner: 'tie', remainingEnergy: 0, relation, ruleLabel: '強弱1:2完全相殺' };
    }
    if (energyA > halfB) {
      return { winner: 'a', remainingEnergy: energyA - halfB, relation, ruleLabel: '強位1:2相殺勝利' };
    }
    return { winner: 'b', remainingEnergy: energyB - 2 * energyA, relation, ruleLabel: '弱位2倍超貫通' };
  }

  if (relation === 'weak') {
    // B is strong vs A
    const halfA = 0.5 * energyA;
    if (Math.abs(energyB - halfA) <= 1e-6) {
      return { winner: 'tie', remainingEnergy: 0, relation, ruleLabel: '強弱1:2完全相殺' };
    }
    if (energyB > halfA) {
      return { winner: 'b', remainingEnergy: energyB - halfA, relation, ruleLabel: '強位1:2相殺勝利' };
    }
    return { winner: 'a', remainingEnergy: energyA - 2 * energyB, relation, ruleLabel: '弱位2倍超貫通' };
  }

  // Symmetric threshold rules (E_A vs E_B)
  if (Math.abs(energyA - energyB) <= 1e-6) {
    return { winner: 'tie', remainingEnergy: 0, relation, ruleLabel: '等量完全相殺' };
  }

  const aWins = energyA > energyB;
  const hi = aWins ? energyA : energyB;
  const lo = aWins ? energyB : energyA;
  const winner = aWins ? 'a' : 'b';

  if (relation === 'same') {
    const rem = (hi - lo) * (1 - lo / (2 * hi));
    return { winner, remainingEnergy: rem, relation, ruleLabel: '同属性線形干渉減衰' };
  }

  if (relation === 'opposing') {
    const rem = (hi - lo) * (1 + lo / hi);
    return { winner, remainingEnergy: rem, relation, ruleLabel: '光闇相克共鳴増幅' };
  }

  if ((relation === 'force_a' && aWins) || (relation === 'force_b' && !aWins)) {
    const decayFactor = 1 - (2 / 3) * (1 - Math.exp(-(TAU / 2) * lo));
    const rem = (hi - lo) * decayFactor;
    return { winner, remainingEnergy: rem, relation, ruleLabel: '原力τ連動構造減衰' };
  }

  return { winner, remainingEnergy: hi - lo, relation, ruleLabel: '通常接触減算' };
}

/** Counter-Arcane Cost Calculation (Easy Mode v2.2 §6, Negation v2.0, Inversion v2.1) */
export function calcCounterCost(
  counter: CounterKind,
  targetElement: ElementId,
  currentEnergy: number,
  initialFullCost: number,
  targetLoadF: number,
  n = 1.0,
  H = 1.0,
): { valid: boolean; cost: number; reason?: string; aeq: number; teq: number } {
  const spec = ELEMENT_BY_ID[targetElement];
  const { ainEq, costEq: rawCostEq } = invertEnergy(currentEnergy, targetLoadF, Math.PI / 2, n, H);
  // Higher caster adaptation H amplifies energy E proportionally, so countering scales cleanly by H
  const costEq = rawCostEq * Math.max(1.0, H);

  if (counter === 'rutesia') {
    if (!spec.rutesiaValid) {
      return { valid: false, cost: 0, reason: '基礎5属性限定', aeq: ainEq, teq: costEq };
    }
    return { valid: true, cost: (41 / 36) * costEq, aeq: ainEq, teq: costEq };
  }

  if (counter === 'noi') {
    return { valid: true, cost: (1 + ainEq / 6) * costEq, aeq: ainEq, teq: costEq };
  }

  if (counter === 'mittis') {
    return { valid: true, cost: 1.5 * costEq, aeq: ainEq, teq: costEq };
  }

  // zelis: 3.000 * T_eq,full
  const teqFull = Math.max(costEq, initialFullCost * Math.max(1.0, H));
  return { valid: true, cost: 3.0 * teqFull, aeq: ainEq, teq: teqFull };
}

/**
 * Format Degree & Sub-degree label in Japanese (e.g. "0度1分", "半度", "2度1分")
 */
export function formatDegreeLabel(ain: number): string {
  const minsTotal = Math.round(ain / 0.5);
  if (minsTotal <= 0) return '未チャージ';
  if (minsTotal === 1) return '0度1分';
  if (minsTotal === 2) return '半度';
  const deg = Math.floor(minsTotal / 4);
  const rem = minsTotal % 4;
  if (rem === 0) return `${deg}度`;
  return `${deg}度${rem}分`;
}

/**
 * Canonical Iphcedica Incantation Generator (Base Method v2.0 & Intensity Modulation v2.0)
 * Enforces exact morphology:
 * - 0度1分 (0.5 S) -> [half prefix] ozete
 * - 半度 (1.0 S)   -> [half prefix]
 * - (n-1)度3分     -> [n prefix / root + highOrder] ozete
 * - n度0分         -> [n prefix / root + highOrder]
 * - n度1分         -> [n prefix / root + highOrder] miles
 * - n度2分         -> [n prefix / root + highOrder] istia
 */
export function buildIncantation(
  element: ElementId,
  ain: number,
  kind: SpellKind,
  modifiers: ModifierFlags,
): string {
  const spec = ELEMENT_BY_ID[element];
  const minsTotal = Math.max(1, Math.round(ain / 0.5));
  let prefixPart = '';
  let subWord = '';

  if (minsTotal === 1) {
    prefixPart = spec.prefixes[0];
    subWord = 'ozete';
  } else if (minsTotal === 2) {
    prefixPart = spec.prefixes[0];
  } else {
    // Two-drop three-round (二捨三入) anchor degree
    const rawDeg = Math.floor(minsTotal / 4);
    const rem = minsTotal % 4;
    let anchorDeg = rawDeg;
    if (rem === 3) {
      anchorDeg = rawDeg + 1;
      subWord = 'ozete';
    } else if (rem === 1) {
      subWord = 'miles';
    } else if (rem === 2) {
      subWord = 'istia';
    }

    if (anchorDeg <= 3) {
      prefixPart = spec.prefixes[anchorDeg];
    } else {
      const highWord = HIGH_ORDER_WORDS[Math.min(10, anchorDeg)] ?? 'rizetoforze';
      prefixPart = `${spec.root} ${highWord}`;
    }
  }

  const suffix = SUFFIX_TABLE[spec.group][kind];
  const modWords: string[] = [];
  if (kind === 'attack' || kind === 'attack_all') {
    if (modifiers.legtha) modWords.push('Legtha');
    if (modifiers.maias) modWords.push('Maias');
  } else {
    if (modifiers.esse) modWords.push('Esse');
    if (modifiers.emes) modWords.push('Emes');
  }

  return [prefixPart, subWord, suffix, ...modWords].filter(Boolean).join(' ');
}

export function getCounterIncantation(counter: CounterKind): string {
  switch (counter) {
    case 'noi':
      return 'Noi iste';
    case 'rutesia':
      return 'Rutesia iste';
    case 'mittis':
      return 'Mittis iste';
    case 'zelis':
      return 'Zelis iste';
  }
}

/** Suggest best strong counter element for an incoming threat element */
export function getStrongCounterElements(threat: ElementId): ElementId[] {
  switch (threat) {
    case 'fire':
      return ['water'];
    case 'ice':
      return ['fire'];
    case 'water':
      return ['lightning', 'ice', 'wind'];
    case 'earth':
      return ['water'];
    case 'wind':
      return ['earth'];
    case 'light':
      return ['dark'];
    case 'dark':
      return ['light'];
    default:
      return [];
  }
}

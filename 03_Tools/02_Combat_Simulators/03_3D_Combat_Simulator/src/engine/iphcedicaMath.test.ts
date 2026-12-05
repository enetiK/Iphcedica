import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIncantation,
  calcAout,
  calcCost,
  calcCounterCost,
  calcDamage,
  calcDamagePhaseRad,
  calcEnergy,
  calcIntrinsicLoadF,
  calcK,
  invertEnergy,
  resolveSpellCollision,
} from './iphcedicaMath';
import { DEFAULT_MODIFIERS } from './iphcedicaData';
import { applyChargeKey, INITIAL_CHARGE_STATE, resetAfterCast } from './inputState';

function approx(actual: number, expected: number, eps = 0.02) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`,
  );
}

test('CDE v3.1 Table 5-1 canonical numerical values (n=1.0, F=1.0, G=pi/2, H=1.0)', () => {
  const cases = [
    { ain: 0.5, aout: 0.5, k: 0.7921, c: 0.5, d: 0.48, e: 0.125 },
    { ain: 1.0, aout: 1.0, k: 0.9981, c: 1.0, d: 1.0, e: 0.5 },
    { ain: 2.0, aout: 1.995, k: 1.0, c: 2.02, d: 2.7, e: 1.99 },
    { ain: 4.0, aout: 3.851, k: 1.0, c: 4.66, d: 17.3, e: 7.41 },
    { ain: 6.0, aout: 5.158, k: 1.0, c: 10.99, d: 63.92, e: 13.3 },
    { ain: 8.0, aout: 5.797, k: 1.0, c: 29.02, d: 121.09, e: 16.8 },
    { ain: 10.0, aout: 6.06, k: 1.0, c: 74.16, d: 157.55, e: 18.36 },
  ];

  for (const row of cases) {
    const aout = calcAout(row.ain);
    const k = calcK(aout, 1.0);
    const c = calcCost(row.ain, 1.0);
    const d = calcDamage(aout, Math.PI / 2, 1.0);
    const e = calcEnergy(aout, 1.0, 1.0);
    approx(aout, row.aout, 0.005);
    approx(k, row.k, 0.002);
    approx(c, row.c, 0.02);
    approx(d, row.d, 0.03);
    approx(e, row.e, 0.02);
  }
});

test('ERI v2.0 spatial interference n=0.5 and n=2.0 energy & inverse', () => {
  const aout2 = calcAout(4.0);
  approx(calcEnergy(aout2, 0.5), 5.04, 0.02);
  approx(calcEnergy(aout2, 2.0), 19.03, 0.03);

  // Inverse energy roundtrip for n=2.0
  const eSiege = calcEnergy(calcAout(6.0), 2.0);
  const inv = invertEnergy(eSiege, 1.0, Math.PI / 2, 2.0);
  approx(inv.ainEq, 6.0, 0.01);
  approx(inv.costEq, 10.99, 0.03);
});

test('Elemental Affinity v2.0 5 Great Collision Rules (no upper cap)', () => {
  // 1. Normal contact: Light 2° (7.41) vs Earth 1° (1.99) -> 5.42
  const normal = resolveSpellCollision('light', 7.41, 'earth', 1.99);
  assert.equal(normal.winner, 'a');
  approx(normal.remainingEnergy, 5.42, 0.01);

  // 2. Same element: Fire 3° (13.30) vs Fire 2° (7.37) -> 4.29
  const same = resolveSpellCollision('fire', 13.3, 'fire', 7.37);
  assert.equal(same.winner, 'a');
  approx(same.remainingEnergy, 4.29, 0.02);

  // 3. Strong/Weak 1:2: Water 2° (7.41) vs Fire 3° (13.30) -> Water wins with 0.76 R
  const strongWin = resolveSpellCollision('water', 7.41, 'fire', 13.3);
  assert.equal(strongWin.winner, 'a');
  approx(strongWin.remainingEnergy, 0.76, 0.01);

  // 3b. Weak breakthrough: Fire 3° (13.30) vs Water 1° (1.99) -> Fire wins with 9.32 R
  const weakWin = resolveSpellCollision('fire', 13.3, 'water', 1.99);
  assert.equal(weakWin.winner, 'a');
  approx(weakWin.remainingEnergy, 9.32, 0.01);

  // 4. Opposing Light vs Dark resonance: Light 2°1分 (9.01) vs Dark 2° (7.41) -> 2.91 R
  const opposing = resolveSpellCollision('light', 9.01, 'dark', 7.41);
  assert.equal(opposing.winner, 'a');
  approx(opposing.remainingEnergy, 2.91, 0.02);

  // 5. Force tau-saturation decay: Force 3° (13.30) vs Wind 1° (1.98) -> 3.79 R
  const forceWin = resolveSpellCollision('force', 13.3, 'wind', 1.98);
  assert.equal(forceWin.winner, 'a');
  approx(forceWin.remainingEnergy, 3.79, 0.02);
});

test('Damage Phase Theory v1.0 (Method A clamp & minimum damage guarantee)', () => {
  // Standard caster (90°) at 1 HP vs Master defender (45°): G = 45°+ - 45° > 0°
  const phase = calcDamagePhaseRad({
    gapDeg: 90,
    attackerHp: 1,
    attackerMaxHp: 100,
    gdpDeg: 45,
  });
  assert.ok(phase > 0, 'Bare defense cannot completely nullify a living caster');

  // Full HP standard (90°) + Maias (+35°) vs Master (45°) = 80°
  const phaseMaias = calcDamagePhaseRad({
    gapDeg: 90,
    attackerHp: 100,
    attackerMaxHp: 100,
    gasDeg: 35,
    gdpDeg: 45,
  });
  approx((phaseMaias * 180) / Math.PI, 80, 0.01);
});

test('Counter-Arcane costs & 1度2分 (3.0 S) Noi/Mittis crossover', () => {
  const e3S = calcEnergy(calcAout(3.0));
  const c3S = calcCost(3.0, 1.0);
  const noi = calcCounterCost('noi', 'fire', e3S, c3S, 1.0);
  const mittis = calcCounterCost('mittis', 'fire', e3S, c3S, 1.0);
  const rutesiaFire = calcCounterCost('rutesia', 'fire', e3S, c3S, 1.0);
  const rutesiaLightning = calcCounterCost('rutesia', 'lightning', e3S, c3S, 1.0);

  approx(noi.cost, mittis.cost, 0.02);
  assert.equal(rutesiaFire.valid, true);
  assert.ok(rutesiaFire.cost < noi.cost);
  assert.equal(rutesiaLightning.valid, false);
});

test('Canonical Iphcedica incantation morphology & EasyMode v2.2 tap state machine', () => {
  assert.equal(buildIncantation('fire', 0.5, 'attack', DEFAULT_MODIFIERS), 'Arith ozete rito');
  assert.equal(buildIncantation('water', 4.0, 'shield', { ...DEFAULT_MODIFIERS, esse: true }), 'Selotte salis Esse');
  assert.equal(buildIncantation('light', 4.5, 'attack', { ...DEFAULT_MODIFIERS, legtha: true }), 'Ailei miles wente Legtha');
  assert.equal(buildIncantation('fire', 6.0, 'attack', DEFAULT_MODIFIERS), 'Ary_Tellen rito');
  assert.equal(buildIncantation('fire', 7.5, 'attack', DEFAULT_MODIFIERS), 'Aro Selodis ozete rito');
  assert.equal(buildIncantation('fire', 8.0, 'attack', DEFAULT_MODIFIERS), 'Aro Selodis rito');
  assert.equal(buildIncantation('water', 4.0, 'barrier', DEFAULT_MODIFIERS), 'Selotte gralis');

  // Tap accumulation: J -> 1° (2.0), J -> 2° (4.0), P -> +1分 (4.5), P -> +2分 (5.0), N -> fra 2
  let st = INITIAL_CHARGE_STATE;
  st = applyChargeKey(st, 'KeyJ').next;
  assert.equal(st.element, 'water');
  assert.equal(st.ain, 2.0);
  st = applyChargeKey(st, 'KeyJ').next;
  assert.equal(st.ain, 4.0);
  st = applyChargeKey(st, 'KeyP').next;
  assert.equal(st.ain, 4.5);
  st = applyChargeKey(st, 'KeyP').next;
  assert.equal(st.ain, 5.0);
  // Deprecated +2 key (KeyR) is now a no-op
  assert.equal(applyChargeKey(st, 'KeyR').changed, false);
  st = applyChargeKey(st, 'KeyN').next;
  assert.equal(st.barrierFra, 2);

  // Switch to M (Fire) resets to 1° (2.0), verify 3x3 right-hand codes (U/I/O, J/K/L, M/</>)
  st = applyChargeKey(st, 'KeyM').next;
  assert.equal(st.element, 'fire');
  assert.equal(st.ain, 2.0);
  assert.equal(applyChargeKey(st, 'KeyU').next.element, 'ice');
  assert.equal(applyChargeKey(st, 'KeyI').next.element, 'wind');
  assert.equal(applyChargeKey(st, 'KeyK').next.element, 'lightning');
  assert.equal(applyChargeKey(st, 'Comma').next.element, 'earth');
  assert.equal(applyChargeKey(st, 'KeyO').next.element, 'light');
  assert.equal(applyChargeKey(st, 'Period').next.element, 'dark');
  assert.equal(applyChargeKey(st, 'KeyL').next.element, 'force');

  // ; (Semicolon) toggles 1.0 <-> 2.0, / (Slash) steps -1分 (ozete) down to 0.5 floor
  st = applyChargeKey(st, 'Semicolon').next;
  assert.equal(st.ain, 1.0);
  st = applyChargeKey(st, 'Slash').next;
  assert.equal(st.ain, 0.5);
  st = applyChargeKey(st, 'Slash').next;
  assert.equal(st.ain, 0.5); // floor

  // Intrinsic load check: Water 2° barrier (2 fra) -> 0.8 * 1 * 2 = 1.6
  const load = calcIntrinsicLoadF('water', 'barrier', DEFAULT_MODIFIERS, 2);
  approx(load.f, 1.6, 0.001);

  st = resetAfterCast(st);
  assert.equal(st.element, null);
  assert.equal(st.ain, 0);
});

test('All-visible-enemies attack_all uses canonical -ze suffixes and F2 = N_visible target scaling', () => {
  assert.equal(buildIncantation('fire', 4.0, 'attack_all', DEFAULT_MODIFIERS), 'Areze rize');
  assert.equal(buildIncantation('water', 2.0, 'attack_all', DEFAULT_MODIFIERS), 'Selan meze');
  assert.equal(buildIncantation('light', 6.0, 'attack_all', DEFAULT_MODIFIERS), 'Lei_Sadiei weze');
  assert.equal(
    buildIncantation('force', 4.0, 'attack_all', { ...DEFAULT_MODIFIERS, legtha: true }),
    'Tolonze fraloze Legtha',
  );

  // Canonical Cost Theory: F2 = targetCount * 1.0 (e.g., Fire 2° against 5 visible enemies -> F = 5.0)
  const load1 = calcIntrinsicLoadF('fire', 'attack_all', DEFAULT_MODIFIERS, 1, 1);
  const load5 = calcIntrinsicLoadF('fire', 'attack_all', DEFAULT_MODIFIERS, 1, 5);
  approx(load1.f, 1.0, 0.001);
  approx(load5.f, 5.0, 0.001);
  approx(calcCost(4.0, load5.f), calcCost(4.0, 1.0) * 5, 0.05);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getArenaMoveRadius,
  getTerrainHeight,
  hasLineOfSight,
  resolveActorObstacles,
} from './arenaTerrain';
import {
  computeLeadTarget,
  createBattleState,
  executeCast,
  executeCounterMagic,
  stepBattleSimulation,
  switchSandboxSetup,
  triggerEnemyTestVolley,
} from './battleSim';
import {
  DEFAULT_MODIFIERS,
  ENEMY_STRENGTHS,
  OPPONENT_ARCHETYPES,
  getElementH,
  getEnemyStrengthSpec,
} from './iphcedicaData';
import { RECAST_SCALE, calcAout, calcCounterCost, calcEnergy, calcRecastSec } from './iphcedicaMath';

test('Water 2° persistent shield cancels Fire 3° attack with remaining shield energy', () => {
  const st = createBattleState('standard', 1.0, 'playing');
  st.enemyDecisionCooldown = 99;

  // Player deploys Water 2° persistent shield (7.41 R)
  const shRes = executeCast(st, 'player', 'water', 4.0, 'shield', { ...DEFAULT_MODIFIERS, esse: true });
  assert.equal(shRes.ok, true);
  assert.equal(st.shields.length, 1);

  // Enemy (一般術師, H=1.0) fires Fire 3° attack (13.30 R)
  const atkRes = executeCast(st, 'enemy', 'fire', 6.0, 'attack', DEFAULT_MODIFIERS);
  assert.equal(atkRes.ok, true);
  assert.equal(st.projectiles.length, 1);

  for (let i = 0; i < 80; i++) {
    stepBattleSimulation(st, 0.04);
  }

  assert.equal(st.player.hp, st.player.maxHp);
  assert.equal(st.projectiles.length, 0);
  assert.equal(st.shields.length, 1);
  assert.ok(st.shields[0].energy > 0.7 && st.shields[0].energy < 0.82);
});

test('Timed barrier is unbreakable when penetrated by superior attack', () => {
  const st = createBattleState('standard', 1.0, 'playing');
  st.enemyDecisionCooldown = 99;

  executeCast(st, 'player', 'fire', 2.0, 'barrier', { ...DEFAULT_MODIFIERS, esse: true, emes: true }, 1);
  assert.ok(st.barriers.player !== null);

  executeCast(st, 'enemy', 'light', 6.0, 'attack', DEFAULT_MODIFIERS);

  for (let i = 0; i < 80; i++) {
    stepBattleSimulation(st, 0.04);
  }

  assert.ok(st.barriers.player !== null);
  assert.ok(st.player.hp < st.player.maxHp);
});

test('Immediate counter-magic Zelis reverses enemy spell and Rutesia rejects Lightning', () => {
  const st = createBattleState('standard', 1.0, 'playing');
  st.enemyDecisionCooldown = 99;

  executeCast(st, 'enemy', 'lightning', 2.0, 'attack', DEFAULT_MODIFIERS);
  assert.equal(st.projectiles.length, 1);
  assert.equal(st.projectiles[0].owner, 'enemy');

  const rutRes = executeCounterMagic(st, 'player', 'rutesia');
  assert.equal(rutRes.ok, false);

  const zelRes = executeCounterMagic(st, 'player', 'zelis');
  assert.equal(zelRes.ok, true);
  assert.equal(st.projectiles[0].owner, 'player');
  assert.ok(st.projectiles[0].vel.z < 0);
});

test('Persistent shield max limit is 3 (4th replaces oldest)', () => {
  const st = createBattleState('standard', 1.0, 'playing');
  st.enemyDecisionCooldown = 99;
  const elems = ['water', 'fire', 'earth', 'ice'] as const;
  for (const el of elems) {
    st.player.recastTimer = 0;
    executeCast(st, 'player', el, 2.0, 'shield', DEFAULT_MODIFIERS);
  }
  const playerShields = st.shields.filter((s) => s.owner === 'player');
  assert.equal(playerShields.length, 3);
  assert.equal(playerShields[0].element, 'fire');
  assert.equal(playerShields[2].element, 'ice');
});

test('WASD movement stays within arena radius and allows dodging linear enemy spells', () => {
  const st = createBattleState('standard', 1.0, 'playing');
  st.enemyDecisionCooldown = 99;

  executeCast(st, 'enemy', 'fire', 4.0, 'attack', DEFAULT_MODIFIERS);
  assert.equal(st.projectiles.length, 1);

  st.playerMove = { x: 1, z: -1 };
  for (let i = 0; i < 65; i++) {
    stepBattleSimulation(st, 0.04);
  }

  assert.ok(st.player.pos.x > 4.0, 'Player should have strafed right via D');
  assert.ok(st.player.pos.z < 10.0, 'Player should have moved forward via W');
  assert.equal(st.player.hp, st.player.maxHp, 'Dodged linear projectile should deal 0 damage');

  st.playerMove = { x: 1, z: 0 };
  for (let i = 0; i < 120; i++) {
    stepBattleSimulation(st, 0.04);
  }
  const distFromCenter = Math.hypot(st.player.pos.x, st.player.pos.z);
  assert.ok(distFromCenter <= 15.65, `Player radius ${distFromCenter} must stay within arena`);
});

test('Canonical 3 enemies have exact HP/Mana and element-specific H adaptation multipliers', () => {
  const std = OPPONENT_ARCHETYPES.find((a) => a.id === 'standard')!;
  const ans = OPPONENT_ARCHETYPES.find((a) => a.id === 'ansant')!;
  const ryu = OPPONENT_ARCHETYPES.find((a) => a.id === 'ryusenika')!;

  assert.equal(std.hp, 100);
  assert.equal(std.mana, 150);
  assert.equal(getElementH(std, 'fire'), 1.0);

  assert.equal(ans.hp, 210);
  assert.equal(ans.mana, 200);
  assert.equal(getElementH(ans, 'fire'), 1.41);
  assert.equal(getElementH(ans, 'water'), 1.23);

  assert.equal(ryu.hp, 240);
  assert.equal(ryu.mana, 220);
  assert.equal(getElementH(ryu, 'fire'), 1.61);
  assert.equal(getElementH(ryu, 'ice'), 1.61);

  // Verify Ansant Fire 2° emits 1.41x energy and Ryusenika 3° counter-magic stays finite
  const stAns = createBattleState('ansant', 1.0, 'playing');
  stAns.enemyDecisionCooldown = 99;
  executeCast(stAns, 'enemy', 'fire', 4.0, 'attack', DEFAULT_MODIFIERS);
  const expectedFireE = calcEnergy(calcAout(4.0), 1.0, 1.41);
  assert.ok(Math.abs(stAns.projectiles[0].energy - expectedFireE) < 0.01);

  const stRyu = createBattleState('ryusenika', 1.0, 'playing');
  stRyu.enemyDecisionCooldown = 99;
  executeCast(stRyu, 'enemy', 'ice', 6.0, 'attack', DEFAULT_MODIFIERS);
  const proj = stRyu.projectiles[0];
  const rutesia = calcCounterCost('rutesia', proj.element, proj.energy, proj.initialCost, proj.loadF, 1.0, proj.casterH);
  assert.equal(rutesia.valid, true);
  assert.ok(Number.isFinite(rutesia.cost) && rutesia.cost < 30, `Counter cost should be finite & playable, got ${rutesia.cost}`);
});

test('Ruined Pillars arena blocks projectiles with stone cover and slides actors smoothly', () => {
  const st = createBattleState('standard', 1.0, 'playing', 'pillars');
  st.enemyDecisionCooldown = 99;

  // Position player & enemy directly across the west-mid pillar (-5.2, 0)
  st.player.pos = { x: -5.2, y: 0, z: 6.0 };
  st.enemy.pos = { x: -5.2, y: 0, z: -6.0 };

  executeCast(st, 'enemy', 'fire', 2.0, 'attack', DEFAULT_MODIFIERS);
  assert.equal(st.projectiles.length, 1);

  for (let i = 0; i < 40; i++) {
    stepBattleSimulation(st, 0.04);
  }

  // Pillar must intercept the spell so player takes 0 damage!
  assert.equal(st.projectiles.length, 0);
  assert.equal(st.player.hp, st.player.maxHp);
  assert.ok(st.pendingVfx.some((v) => v.type === 'obstacle_hit'));

  // Actor collision pushes out cleanly from pillar center (-5.2, 0)
  const slid = resolveActorObstacles('pillars', -5.2, 0.2, 0.72);
  assert.ok(Math.hypot(slid.x - -5.2, slid.z - 0) >= 1.75);
});

test('Terraced Highland arena elevates combatants on the central plateau (+2.4m) and grants Gs phase bonus', () => {
  const centerH = getTerrainHeight('terraces', 0, 0);
  const trenchH = getTerrainHeight('terraces', 11.5, 0);
  assert.ok(centerH >= 2.35, `Central plateau should be ~2.4m, got ${centerH}`);
  assert.ok(trenchH < -0.5, `Outer trench should be sunken, got ${trenchH}`);

  // High-ground player deals more damage than low-ground player with identical Fire 2° cast
  const stHigh = createBattleState('standard', 1.0, 'playing', 'terraces');
  stHigh.enemyDecisionCooldown = 99;
  stHigh.player.pos = { x: 0, y: centerH, z: 0 };
  stHigh.enemy.pos = { x: 11.0, y: trenchH, z: 0 };
  stHigh.player.gapDeg = 55; // Keep well below 90° clamp so +20° Gs bonus is fully measurable
  executeCast(stHigh, 'player', 'fire', 4.0, 'attack', DEFAULT_MODIFIERS);
  for (let i = 0; i < 45; i++) stepBattleSimulation(stHigh, 0.04);
  const highDmg = stHigh.enemy.maxHp - stHigh.enemy.hp;

  const stFlat = createBattleState('standard', 1.0, 'playing', 'sanctuary');
  stFlat.enemyDecisionCooldown = 99;
  stFlat.player.pos = { x: 0, y: 0, z: 0 };
  stFlat.enemy.pos = { x: 11.0, y: 0, z: 0 };
  stFlat.player.gapDeg = 55;
  executeCast(stFlat, 'player', 'fire', 4.0, 'attack', DEFAULT_MODIFIERS);
  for (let i = 0; i < 45; i++) stepBattleSimulation(stFlat, 0.04);
  const flatDmg = stFlat.enemy.maxHp - stFlat.enemy.hp;

  assert.ok(highDmg > flatDmg * 1.1, `High-ground damage (${highDmg}) must exceed flat damage (${flatDmg}) by >10%`);
});

test('Recast cooldowns are scaled to 0.75x across all degrees', () => {
  assert.equal(RECAST_SCALE, 0.75);
  assert.ok(Math.abs(calcRecastSec(2.0, 'attack', DEFAULT_MODIFIERS) - 0.25 * 0.75) < 1e-6);
  assert.ok(Math.abs(calcRecastSec(4.0, 'attack', DEFAULT_MODIFIERS) - 0.42 * 0.75) < 1e-6);
  assert.ok(Math.abs(calcRecastSec(6.0, 'attack', DEFAULT_MODIFIERS) - 0.62 * 0.75) < 1e-6);
});

test('Predictive lead aiming leads moving player and intercepts constant strafe', () => {
  const st = createBattleState('ryusenika', 1.0, 'playing', 'sanctuary');
  st.enemyDecisionCooldown = 99;
  // Player strafing steadily right (+X)
  st.playerMove = { x: 1, z: 0 };
  for (let i = 0; i < 8; i++) stepBattleSimulation(st, 0.04);
  assert.ok(st.playerVel.x > 5.0, `Expected tracked +X player velocity, got ${st.playerVel.x}`);

  const pred = computeLeadTarget('sanctuary', st.enemy.pos, st.player.pos, st.playerVel, 11.2, 1.0);
  assert.ok(pred.x > st.player.pos.x + 4.0, `Lead target (${pred.x}) should lead well ahead of player (${st.player.pos.x})`);

  // Enemy fires lead shot while player keeps holding D
  executeCast(st, 'enemy', 'fire', 2.0, 'attack', { ...DEFAULT_MODIFIERS, legtha: true }, 1, {
    leadFactor: 1.0,
  });
  for (let i = 0; i < 65; i++) stepBattleSimulation(st, 0.03);
  assert.ok(st.player.hp < st.player.maxHp, 'Predictive lead shot must punish constant-direction strafing');
});

test('Minimum-interval 2-shot burst and Ansant Rutesia simultaneous dual-cast fire 2 spells properly', () => {
  // 1. Minimum-interval 2-shot burst
  const stBurst = createBattleState('standard', 1.0, 'playing', 'sanctuary');
  stBurst.enemyDecisionCooldown = 99;
  const okBurst = triggerEnemyTestVolley(stBurst, 'burst');
  assert.equal(okBurst, true);
  assert.equal(stBurst.projectiles.length, 1);
  assert.ok(stBurst.enemyPendingBurst !== null);

  // Advance exactly past Shot 1's 0.75x recast (~0.1875s -> 6 ticks of 0.04s = 0.24s)
  for (let i = 0; i < 6; i++) stepBattleSimulation(stBurst, 0.04);
  assert.equal(stBurst.projectiles.length, 2, '2nd burst shot must fire immediately once minimal recast expires');
  assert.equal(stBurst.enemyPendingBurst, null);

  // 2. Ansant Rutesia simultaneous dual-cast spawns 2 projectiles on the exact same frame
  const stDual = createBattleState('ansant', 1.0, 'playing', 'sanctuary');
  stDual.enemyDecisionCooldown = 99;
  const okDual = triggerEnemyTestVolley(stDual, 'dual');
  assert.equal(okDual, true);
  assert.equal(stDual.projectiles.length, 2, 'Ansant simultaneous dual-cast must spawn 2 projectiles on the same tick');
  assert.equal(stDual.projectiles[0].age, 0);
  assert.equal(stDual.projectiles[1].age, 0);
  assert.ok(
    Math.abs(stDual.projectiles[0].pos.x - stDual.projectiles[1].pos.x) > 1.5,
    'Dual-cast spells should spawn from distinct left/right flanks',
  );
});

test('Sandbox mode enforces infinite mana, optional no-recast, immortality, and live setup hot-swap', () => {
  const st = createBattleState('ansant', 1.0, 'playing', 'pillars', 'sandbox');
  st.sandbox.infiniteMana = true;
  st.sandbox.noRecast = true;
  st.sandbox.immortal = true;

  // Cast expensive 4° spell twice back-to-back with 0 cooldown and zero mana depletion
  const c1 = executeCast(st, 'player', 'fire', 8.0, 'attack', DEFAULT_MODIFIERS);
  const c2 = executeCast(st, 'player', 'water', 8.0, 'attack', DEFAULT_MODIFIERS);
  assert.equal(c1.ok, true);
  assert.equal(c2.ok, true);
  assert.equal(st.player.mana, st.player.maxMana);
  assert.equal(st.player.recastTimer, 0);

  // Immortality prevents KO even after massive hits
  st.enemy.hp = 5;
  for (let i = 0; i < 80; i++) stepBattleSimulation(st, 0.04);
  assert.ok(st.enemy.hp >= 1.0, `Sandbox immortal enemy should stay >= 1.0 HP, got ${st.enemy.hp}`);
  assert.equal(st.phase, 'playing');

  // Live hot-swap enemy & stage inside Sandbox
  switchSandboxSetup(st, { archetypeId: 'ryusenika', arenaId: 'terraces', spatialN: 2.0 });
  assert.equal(st.archetype.id, 'ryusenika');
  assert.equal(st.enemy.maxHp, 240);
  assert.equal(st.arenaId, 'terraces');
  assert.equal(st.spatialN, 2.0);
});

test('Woodland stage has wide 42m radius, building box collision, and exact 360-degree LOS occlusion', () => {
  assert.ok(getArenaMoveRadius('woodland') >= 40, 'Woodland arena must be significantly wider than standard 15.6m');

  // Building w-bld-nw sits at (-14.5, -13.5), halfW=3.8, halfD=2.8, height=5.4
  const pushed = resolveActorObstacles('woodland', -14.5, -13.5, 0.72);
  assert.ok(
    Math.abs(pushed.x - -14.5) >= 3.8 + 0.7 || Math.abs(pushed.z - -13.5) >= 2.8 + 0.7,
    'Actor must be pushed outside rectangular cottage footprint',
  );

  const playerOrigin = { x: 0, y: getTerrainHeight('woodland', 0, 0), z: 0 };
  // Behind cottage b-nw relative to origin -> occluded (LOS = false)
  const behindCottage = { x: -21.0, y: getTerrainHeight('woodland', -21.0, -18.5), z: -18.5 };
  assert.equal(hasLineOfSight('woodland', playerOrigin, behindCottage), false);

  // Directly behind player (+Z south open road, 180° behind default view) -> visible in 360° (LOS = true)
  const behindPlayerOpen = { x: 0, y: getTerrainHeight('woodland', 0, 14.0), z: 14.0 };
  assert.equal(hasLineOfSight('woodland', playerOrigin, behindPlayerOpen), true);
});

test('Skirmish mode spawns 10 weak enemies and [B] attack_all hits ONLY 360-degree visible enemies with F2=N cost', () => {
  const st = createBattleState('standard', 1.0, 'playing', 'woodland', 'skirmish');
  assert.equal(st.enemies.length, 10);
  assert.equal(st.enemyTotalCount, 10);
  assert.ok(
    st.enemies.every((e) => e.maxHp <= 65 && e.hValue < 1.0),
    'All skirmish enemies should stay individually weaker than a standard 100T/H=1.0 duel mage',
  );

  // Verify initial spawn has BOTH visible enemies (including 360° flanks) AND cover-occluded enemies
  const initialVisible = st.visibleEnemyIds.length;
  assert.ok(initialVisible >= 3 && initialVisible < 10, `Expected mix of visible & occluded enemies, got ${initialVisible}`);

  const manaBefore = st.player.mana;
  const res = executeCast(st, 'player', 'fire', 4.0, 'attack_all', DEFAULT_MODIFIERS);
  assert.equal(res.ok, true);
  assert.equal(st.projectiles.length, initialVisible, 'Must launch exactly one projectile per 360° visible enemy');
  assert.equal(st.projectiles[0].incantation, 'Areze rize');
  assert.ok(st.pendingVfx.some((v) => v.type === 'aoe_cast'));

  // Cost must scale linearly by F2 = initialVisible
  const expectedCost = 4.66 * initialVisible;
  assert.ok(
    Math.abs(manaBefore - st.player.mana - expectedCost) < 0.25,
    `Expected AoE cost ~${expectedCost}, spent ${manaBefore - st.player.mana}`,
  );

  // When 0 enemies are visible (all occluded behind cottages), attack_all fails safely with 0 mana spent
  const stHidden = createBattleState('standard', 1.0, 'playing', 'woodland', 'skirmish');
  stHidden.player.pos = { x: 0, y: getTerrainHeight('woodland', 0, 0), z: 0 };
  for (const e of stHidden.enemies) {
    // Tuck every enemy behind b-nw cottage (-15.5, -13.5)
    e.pos = { x: -21.5, y: getTerrainHeight('woodland', -21.5, -19.0), z: -19.0 };
  }
  const manaHidden = stHidden.player.mana;
  const hiddenRes = executeCast(stHidden, 'player', 'water', 2.0, 'attack_all', DEFAULT_MODIFIERS);
  assert.equal(hiddenRes.ok, false);
  assert.equal(stHidden.projectiles.length, 0);
  assert.equal(stHidden.player.mana, manaHidden);

  // Defeating all 10 enemies triggers Skirmish victory
  for (const e of stHidden.enemies) {
    e.hp = 0;
  }
  stepBattleSimulation(stHidden, 0.04);
  assert.equal(stHidden.enemyDefeatedCount, 10);
  assert.equal(stHidden.phase, 'victory');
});

test('Wilderness arena has ~10x woodland area and Adventure mode preserves 8.4 m/s player speed', () => {
  const woodlandRadius = getArenaMoveRadius('woodland');
  const wildernessRadius = getArenaMoveRadius('wilderness');
  assert.equal(wildernessRadius, 135.0);
  const areaRatio = (wildernessRadius * wildernessRadius) / (woodlandRadius * woodlandRadius);
  assert.ok(areaRatio > 9.5 && areaRatio < 11.5, `Expected ~10x area ratio, got ${areaRatio}`);

  const stWood = createBattleState('standard', 1.0, 'playing', 'woodland', 'skirmish');
  const stAdv = createBattleState('standard', 1.0, 'playing', 'wilderness', 'adventure');
  for (const e of stWood.enemies) e.hp = 999;
  for (const e of stAdv.enemies) e.hp = 999;

  const woodStartX = stWood.player.pos.x;
  const advStartX = stAdv.player.pos.x;
  stWood.playerMove = { x: 1, z: 0 };
  stAdv.playerMove = { x: 1, z: 0 };

  for (let i = 0; i < 10; i++) {
    stepBattleSimulation(stWood, 0.04);
    stepBattleSimulation(stAdv, 0.04);
  }

  const woodDist = Math.abs(stWood.player.pos.x - woodStartX);
  const advDist = Math.abs(stAdv.player.pos.x - advStartX);
  assert.ok(Math.abs(advDist - woodDist) < 0.05, `Speed should match woodland (${advDist} vs ${woodDist})`);
  assert.ok(Math.abs(advDist - 8.4 * 0.4) < 0.15, `Expected ~3.36m in 0.4s at 8.4 m/s, got ${advDist}`);
});

test('Adventure mode spawns 3 initially, caps at 5 nearby, and despawns/replenishes on travel', () => {
  const st = createBattleState('standard', 1.0, 'playing', 'wilderness', 'adventure');
  assert.equal(st.enemies.length, 3);
  assert.equal(st.player.maxHp, 160);

  // Replenish over time up to active cap of 5
  for (let i = 0; i < 250; i++) {
    st.player.hp = st.player.maxHp;
    stepBattleSimulation(st, 0.04);
  }
  const living = st.enemies.filter((e) => e.hp > 0);
  assert.equal(living.length, 5);
  for (const e of living) {
    const dist = Math.hypot(e.pos.x - st.player.pos.x, e.pos.z - st.player.pos.z);
    assert.ok(dist <= 58.0, `Active enemy should stay within 58m, got ${dist}`);
  }

  // Relocate one enemy beyond 58.0m -> should despawn cleanly and stay <= 5
  const farEnemy = living[0];
  const farId = farEnemy.id;
  farEnemy.pos.x = st.player.pos.x + 68.0;
  farEnemy.pos.z = st.player.pos.z;
  stepBattleSimulation(st, 0.04);
  assert.equal(
    st.enemies.some((e) => e.id === farId),
    false,
    'Normal enemy beyond 58m must despawn',
  );
  assert.equal(st.enemyDefeatedCount, 0, 'Despawn must not increment defeated count');

  // Step forward -> replenishes back to 5 near player
  for (let i = 0; i < 150; i++) {
    st.player.hp = st.player.maxHp;
    stepBattleSimulation(st, 0.04);
  }
  assert.equal(st.enemies.filter((e) => e.hp > 0).length, 5);
});

test('Adventure enemy defeat drops heal_orb (50% rate) that restores +32 HP clamped to maxHp', () => {
  const origRandom = Math.random;
  Math.random = () => 0.1;
  try {
    const st = createBattleState('standard', 1.0, 'playing', 'wilderness', 'adventure');
    const target = st.enemies[0];
    target.hp = 0;
    stepBattleSimulation(st, 0.04);

    assert.equal(st.enemyDefeatedCount, 1);
    assert.ok(st.lootDrops.length >= 1, 'Expected heal_orb loot drop with Math.random=0.1');
    const orb = st.lootDrops[0];
    assert.equal(orb.kind, 'heal_orb');
    assert.equal(orb.healAmount, 32);

    // Move player to orb with HP 100 -> heals to 132
    st.player.hp = 100;
    st.player.pos.x = orb.pos.x;
    st.player.pos.z = orb.pos.z;
    stepBattleSimulation(st, 0.04);
    assert.equal(st.player.hp, 132);
    assert.equal(st.lootCollectedCount, 1);
    assert.equal(st.lootDrops.length, 0);

    // Drop a second orb and test clamp at maxHp=160
    const nextTarget = st.enemies.find((e) => e.hp > 0)!;
    assert.ok(nextTarget);
    nextTarget.hp = 0;
    stepBattleSimulation(st, 0.04);
    const orb2 = st.lootDrops[0];
    assert.ok(orb2);
    st.player.hp = 145;
    st.player.pos.x = orb2.pos.x;
    st.player.pos.z = orb2.pos.z;
    stepBattleSimulation(st, 0.04);
    assert.equal(st.player.hp, 160);
    assert.equal(st.lootCollectedCount, 2);
  } finally {
    Math.random = origRandom;
  }
});

test('Adventure mode never transitions to victory even after clearing multiple waves', () => {
  const st = createBattleState('standard', 1.0, 'playing', 'wilderness', 'adventure');
  for (let wave = 0; wave < 4; wave++) {
    for (const e of st.enemies) {
      e.hp = 0;
    }
    stepBattleSimulation(st, 0.04);
    assert.equal(st.phase, 'playing');
    for (let i = 0; i < 120; i++) {
      st.player.hp = st.player.maxHp;
      stepBattleSimulation(st, 0.04);
    }
    assert.equal(st.phase, 'playing');
  }
  assert.ok(st.enemyDefeatedCount >= 6);
});

test('Enemy strength selector scales Duel, Skirmish, Adventure stats, spell H, and sandbox hot-swap', () => {
  assert.equal(ENEMY_STRENGTHS.length, 4);

  // 1. Duel scaling across all 4 tiers (default = normal keeps canonical 100T / H=1.0)
  const stMild = createBattleState('standard', 1.0, 'playing', 'sanctuary', 'duel', 'mild');
  const stNormal = createBattleState('standard', 1.0, 'playing', 'sanctuary', 'duel', 'normal');
  const stHard = createBattleState('standard', 1.0, 'playing', 'sanctuary', 'duel', 'hard');
  const stFierce = createBattleState('standard', 1.0, 'playing', 'sanctuary', 'duel', 'fierce');

  assert.equal(stNormal.strengthId, 'normal');
  assert.equal(stNormal.enemy.maxHp, 100);
  assert.equal(stNormal.enemies[0].hValue, 1.0);
  assert.ok(stMild.enemy.maxHp < stNormal.enemy.maxHp);
  assert.ok(stNormal.enemy.maxHp < stHard.enemy.maxHp);
  assert.ok(stHard.enemy.maxHp < stFierce.enemy.maxHp);
  assert.ok(stHard.enemies[0].hValue > stNormal.enemies[0].hValue);
  assert.ok(stFierce.enemies[0].hValue > stHard.enemies[0].hValue);

  // Actual cast energy on Hard/Fierce reflects duelHMult
  executeCast(stNormal, 'enemy', 'fire', 4.0, 'attack', DEFAULT_MODIFIERS);
  executeCast(stFierce, 'enemy', 'fire', 4.0, 'attack', DEFAULT_MODIFIERS);
  assert.ok(
    stFierce.projectiles[0].energy > stNormal.projectiles[0].energy * 1.15,
    `Fierce duel cast energy (${stFierce.projectiles[0].energy}) should exceed normal (${stNormal.projectiles[0].energy})`,
  );

  // 2. Squad (Skirmish / Adventure) scaling
  const sqMild = createBattleState('standard', 1.0, 'playing', 'woodland', 'skirmish', 'mild');
  const sqNormal = createBattleState('standard', 1.0, 'playing', 'woodland', 'skirmish', 'normal');
  const sqFierce = createBattleState('standard', 1.0, 'playing', 'woodland', 'skirmish', 'fierce');
  assert.ok(sqMild.enemies[0].maxHp < sqNormal.enemies[0].maxHp);
  assert.ok(sqNormal.enemies[0].maxHp < sqFierce.enemies[0].maxHp);
  assert.ok(sqMild.enemies[0].hValue < sqNormal.enemies[0].hValue);
  assert.ok(sqNormal.enemies[0].hValue < sqFierce.enemies[0].hValue);

  const advFierce = createBattleState('standard', 1.0, 'playing', 'wilderness', 'adventure', 'fierce');
  assert.equal(advFierce.strengthId, 'fierce');
  assert.ok(
    advFierce.enemies[0].hValue >= getEnemyStrengthSpec('fierce').squadHAdd + 0.8,
    'Adventure spawns inherit fierce strength modifiers',
  );

  // 3. Sandbox live strength switching updates boss stats & state.strengthId
  const stBox = createBattleState('ansant', 1.0, 'playing', 'pillars', 'sandbox', 'normal');
  assert.equal(stBox.enemy.maxHp, 210);
  switchSandboxSetup(stBox, { strengthId: 'fierce' });
  assert.equal(stBox.strengthId, 'fierce');
  assert.equal(stBox.enemy.maxHp, Math.round(210 * getEnemyStrengthSpec('fierce').duelHpMult));
});

test('Boosted Adventure normal AI casts higher-impact spells (>= 2.0 S) and supports 3 concurrent telegraphs', () => {
  const st = createBattleState('standard', 1.0, 'playing', 'wilderness', 'adventure', 'normal');
  // Place all active enemies on clear open sightline ~26m from player
  const targetSpots = [
    { x: -12, z: -12 },
    { x: 0, z: -14 },
    { x: 12, z: -12 },
    { x: -16, z: 4 },
    { x: 16, z: 4 },
  ];
  // Replenish to 5 enemies
  for (let i = 0; i < 120; i++) {
    st.player.hp = st.player.maxHp;
    stepBattleSimulation(st, 0.04);
  }
  st.enemies.slice(0, 5).forEach((e, idx) => {
    const spot = targetSpots[idx % targetSpots.length];
    e.pos = { x: spot.x, y: getTerrainHeight('wilderness', spot.x, spot.z), z: spot.z };
    e.telegraph = null;
    e.decisionCooldown = 0.01;
    e.recastTimer = 0;
  });

  let maxTelegraphsObserved = 0;
  let maxEnemySpellAin = 0;
  for (let i = 0; i < 90; i++) {
    st.player.hp = st.player.maxHp;
    stepBattleSimulation(st, 0.04);
    const activeTels = st.enemies.filter((e) => e.hp > 0 && e.telegraph !== null).length;
    if (activeTels > maxTelegraphsObserved) maxTelegraphsObserved = activeTels;
    for (const p of st.projectiles) {
      if (p.owner === 'enemy' && p.ain > maxEnemySpellAin) {
        maxEnemySpellAin = p.ain;
      }
    }
  }

  assert.ok(
    maxTelegraphsObserved >= 3,
    `Boosted normal multi-enemy AI should allow >= 3 concurrent casts, saw ${maxTelegraphsObserved}`,
  );
  assert.ok(
    maxEnemySpellAin >= 2.0,
    `Boosted multi-enemy AI should cast >= 2.0 S spells, saw ${maxEnemySpellAin}`,
  );
});





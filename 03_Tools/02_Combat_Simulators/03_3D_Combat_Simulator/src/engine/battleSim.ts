import {
  ArenaId,
  checkProjectileObstacleHit,
  getArenaMoveRadius,
  getArenaProjectileBounds,
  getTerrainHeight,
  hasLineOfSight,
  resolveActorObstacles,
} from './arenaTerrain';
import {
  CounterKind,
  DEFAULT_ENEMY_STRENGTH,
  DEFAULT_MODIFIERS,
  ELEMENT_BY_ID,
  ElementId,
  EnemyStrengthId,
  EnemyStrengthSpec,
  MODIFIER_SPECS,
  ModifierFlags,
  OPPONENT_ARCHETYPES,
  OpponentArchetype,
  SKIRMISH_ENEMY_TEMPLATES,
  SkirmishEnemyRole,
  SpellKind,
  getElementH,
  getEnemyStrengthSpec,
} from './iphcedicaData';
import {
  FRA_DURATION_SEC,
  buildIncantation,
  calcAout,
  calcCost,
  calcCounterCost,
  calcDamagePhaseRad,
  calcEnergy,
  calcIntrinsicLoadF,
  calcRecastSec,
  getCounterIncantation,
  getStrongCounterElements,
  invertEnergy,
  resolveSpellCollision,
} from './iphcedicaMath';
import { ChargeState, INITIAL_CHARGE_STATE, resetAfterCast } from './inputState';

export type Side = 'player' | 'enemy';
export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';
export type GameMode = 'duel' | 'skirmish' | 'adventure' | 'sandbox';
export type SandboxEnemyMode = 'idle' | 'shield' | 'attack' | 'dual';

export interface SandboxConfig {
  infiniteMana: boolean;
  noRecast: boolean;
  immortal: boolean;
  enemyAiMode: SandboxEnemyMode;
}

export const DEFAULT_SANDBOX_CONFIG: SandboxConfig = {
  infiniteMana: true,
  noRecast: false,
  immortal: true,
  enemyAiMode: 'idle',
};

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Combatant {
  side: Side;
  name: string;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  manaRegen: number;
  gapDeg: number;
  gdpDeg: number;
  recastTimer: number;
  maxRecast: number;
  pos: Vec3;
  targetX: number;
  hitFlash: number;
  castPulse: number;
  koProgress: number;
}

export interface EnemyUnit extends Combatant {
  id: number;
  role: 'boss' | SkirmishEnemyRole;
  isBoss?: boolean;
  defeatedHandled?: boolean;
  hValue: number;
  primaryColor: string;
  accentColor: string;
  moveSpeed: number;
  preferredRange: number;
  fireIntervalMin: number;
  fireIntervalMax: number;
  elements: readonly ElementId[];
  canShield: boolean;
  targetZ: number;
  patrolPhase: number;
  telegraph: EnemyTelegraph | null;
  decisionCooldown: number;
}

export type LootKind = 'heal_orb';

export interface LootDrop {
  id: number;
  kind: LootKind;
  pos: Vec3;
  healAmount: number;
  ageSec: number;
  maxAgeSec: number;
}

export interface ProjectileSpell {
  id: number;
  owner: Side;
  sourceEnemyId?: number;
  targetEnemyId?: number;
  isAoE?: boolean;
  element: ElementId;
  ain: number;
  energy: number;
  initialEnergy: number;
  initialCost: number;
  casterH: number;
  loadF: number;
  modifiers: ModifierFlags;
  incantation: string;
  pos: Vec3;
  vel: Vec3;
  startY: number;
  targetY: number;
  speed: number;
  homing: boolean;
  gasDeg: number;
  penetrationGdsDeg: number;
  age: number;
  radius: number;
}

export interface PersistentShield {
  id: number;
  owner: Side;
  ownerUnitId?: number;
  element: ElementId;
  energy: number;
  maxEnergy: number;
  incantation: string;
  emes: boolean;
  deployDelay: number;
  age: number;
  hitFlash: number;
  slotIndex: number; // 0, 1, 2
}

export interface TimedBarrier {
  id: number;
  owner: Side;
  element: ElementId;
  energy: number;
  incantation: string;
  emes: boolean;
  deployDelay: number;
  remainingSec: number;
  maxSec: number;
  hitFlash: number;
}

export interface SecondaryShotSpec {
  element: ElementId;
  ain: number;
  modifiers: ModifierFlags;
  lateralOffset: number;
  leadFactor: number;
  spreadAngleRad: number;
}

export interface EnemyTelegraph {
  element: ElementId;
  ain: number;
  kind: SpellKind;
  modifiers: ModifierFlags;
  barrierFra: 1 | 2 | 3;
  incantation: string;
  remainingSec: number;
  totalSec: number;
  leadFactor?: number;
  dualSecond?: SecondaryShotSpec;
  followUpBurst?: SecondaryShotSpec;
}

export type VfxEventType =
  | 'cast'
  | 'aoe_cast'
  | 'shield_deploy'
  | 'barrier_deploy'
  | 'clash'
  | 'shield_hit'
  | 'shield_break'
  | 'barrier_filter'
  | 'obstacle_hit'
  | 'body_hit'
  | 'heal_pickup'
  | 'counter_noi'
  | 'counter_rutesia'
  | 'counter_mittis'
  | 'counter_zelis';

export interface VfxEvent {
  type: VfxEventType;
  pos: Vec3;
  element: ElementId;
  secondaryElement?: ElementId;
  intensity: number; // 0.3 .. 2.5
  label?: string;
}

export interface ChantEvent {
  side: Side;
  archetypeId: OpponentArchetype['id'];
  incantation: string;
  secondaryIncantation?: string;
  element: ElementId;
  kind: SpellKind | CounterKind;
}

export interface BattleLogEntry {
  id: number;
  time: number;
  side: Side | 'system';
  incantation: string;
  detail: string;
  accentHex: string;
}

export interface BattleStats {
  elapsedSec: number;
  damageDealt: number;
  damageTaken: number;
  manaSpent: number;
  spellsCast: number;
  clashesWon: number;
  countersExecuted: number;
}

export interface BattleState {
  phase: GamePhase;
  mode: GameMode;
  sandbox: SandboxConfig;
  arenaId: ArenaId;
  strengthId: EnemyStrengthId;
  spatialN: number;
  archetype: OpponentArchetype;
  player: Combatant;
  /** Primary / focused enemy reference (in Duel/Sandbox this is enemies[0]) */
  enemy: Combatant;
  /** All enemy units on the battlefield (1 in Duel/Sandbox, 10 in Skirmish) */
  enemies: EnemyUnit[];
  focusedEnemyId: number;
  visibleEnemyIds: number[];
  enemyTotalCount: number;
  enemyDefeatedCount: number;
  lootDrops: LootDrop[];
  lootCollectedCount: number;
  adventureSpawnCooldownSec: number;
  charge: ChargeState;
  projectiles: ProjectileSpell[];
  shields: PersistentShield[];
  barriers: Record<Side, TimedBarrier | null>;
  enemyTelegraph: EnemyTelegraph | null;
  enemyPendingBurst: SecondaryShotSpec | null;
  enemyDecisionCooldown: number;
  enemyAttackCount: number;
  hitstopSec: number;
  cameraTrauma: number;
  endDelaySec: number;
  nextId: number;
  stats: BattleStats;
  logs: BattleLogEntry[];
  pendingVfx: VfxEvent[];
  pendingChants: ChantEvent[];
  playerMove: { x: number; z: number };
  playerVel: { x: number; z: number };
  feedbackToast: { text: string; tone: 'info' | 'warn' | 'clash'; remaining: number } | null;
}

export const PLAYER_Z = 11.5;
export const ENEMY_Z = -11.5;
export const SHIELD_OFFSET_Z = 3.2;
export const BARRIER_RADIUS = 2.05;
export const ARENA_MOVE_RADIUS = 15.6;
export const PLAYER_MOVE_SPEED = 7.4;
const WOODLAND_PLAYER_SPEED = 8.4;
const BASE_PROJECTILE_SPEED = 11.2;

export const ADVENTURE_MAX_ACTIVE_ENEMIES = 5;
export const ADVENTURE_SPAWN_MIN_DIST = 22.0;
export const ADVENTURE_SPAWN_MAX_DIST = 42.0;
export const ADVENTURE_DESPAWN_RADIUS = 58.0;
export const ADVENTURE_SPAWN_INTERVAL_SEC = 1.4;
export const ADVENTURE_HEAL_DROP_CHANCE = 0.5;
export const ADVENTURE_HEAL_AMOUNT = 32.0;
export const ADVENTURE_LOOT_PICKUP_RADIUS = 2.2;
export const ADVENTURE_LOOT_MAX_AGE_SEC = 35.0;
export const ADVENTURE_LOOT_DESPAWN_RADIUS = 65.0;
export const ADVENTURE_MAX_LOOT_DROPS = 10;

function isMultiEnemyMode(mode: GameMode): boolean {
  return mode === 'skirmish' || mode === 'adventure';
}

function isWideArena(arenaId: ArenaId): boolean {
  return arenaId === 'woodland' || arenaId === 'wilderness';
}

const SKIRMISH_WOODLAND_SPAWNS: ReadonlyArray<{
  role: SkirmishEnemyRole;
  x: number;
  z: number;
  tag: string;
}> = [
  // Open plaza / northern approach (visible from start for immediate engagement & B-key demo)
  { role: 'acolyte', x: -5.4, z: -10.5, tag: '見習い術師 I' },
  { role: 'scout', x: 5.8, z: -10.8, tag: '森林斥候 I' },
  { role: 'warden', x: 0.4, z: -18.5, tag: '集落衛士 I' },
  // Tucked behind stone buildings (initially occluded — move around cover to gain 360° LOS)
  { role: 'acolyte', x: -17.0, z: -19.5, tag: '見習い術師 II' },
  { role: 'scout', x: 17.5, z: -18.0, tag: '森林斥候 II' },
  { role: 'scout', x: -26.5, z: 5.5, tag: '森林斥候 III' },
  { role: 'acolyte', x: 26.2, z: 7.2, tag: '見習い術師 III' },
  // Northern watchtower rear & southern woodland flanks (true 360° surround!)
  { role: 'warden', x: 0.0, z: -31.8, tag: '集落衛士 II' },
  { role: 'scout', x: -16.5, z: 27.5, tag: '森林斥候 IV' },
  { role: 'acolyte', x: 17.5, z: 27.2, tag: '見習い術師 IV' },
];

const SKIRMISH_COMPACT_SPAWNS: ReadonlyArray<{
  role: SkirmishEnemyRole;
  x: number;
  z: number;
  tag: string;
}> = [
  { role: 'acolyte', x: -8.5, z: -9.5, tag: '見習い術師 I' },
  { role: 'scout', x: 8.5, z: -9.5, tag: '森林斥候 I' },
  { role: 'warden', x: 0.0, z: -12.0, tag: '集落衛士 I' },
  { role: 'scout', x: -11.0, z: -1.5, tag: '森林斥候 II' },
  { role: 'acolyte', x: 11.0, z: -1.5, tag: '見習い術師 II' },
  { role: 'scout', x: -9.5, z: 8.5, tag: '森林斥候 III' },
  { role: 'acolyte', x: 9.5, z: 8.5, tag: '見習い術師 III' },
  { role: 'warden', x: 0.0, z: -6.5, tag: '集落衛士 II' },
];

function applyDuelEnemyStrength(
  unit: EnemyUnit,
  archetype: OpponentArchetype,
  strength: EnemyStrengthSpec,
): void {
  const hp = Math.max(20, Math.round(archetype.hp * strength.duelHpMult));
  const mana = Math.max(60, Math.round(archetype.mana * strength.duelManaMult));
  unit.name = archetype.name;
  unit.maxHp = hp;
  unit.hp = hp;
  unit.maxMana = mana;
  unit.mana = mana;
  unit.manaRegen = archetype.manaRegen * strength.duelManaRegenMult;
  unit.hValue = Number((archetype.defaultH * strength.duelHMult).toFixed(4));
  unit.primaryColor = archetype.primaryColor;
  unit.accentColor = archetype.accentColor;
  unit.fireIntervalMin = 1.0 * strength.fireIntervalMult;
  unit.fireIntervalMax = 1.4 * strength.fireIntervalMult;
  unit.gapDeg = Math.max(50, archetype.gapDeg + strength.duelGapAddDeg);
  unit.gdpDeg = Math.max(5, archetype.gdpDeg + strength.duelGdpAddDeg);
  unit.telegraph = null;
}

function createDuelEnemyUnit(
  archetype: OpponentArchetype,
  arenaId: ArenaId,
  id: number,
  strength: EnemyStrengthSpec,
): EnemyUnit {
  const slid = resolveActorObstacles(arenaId, 0, ENEMY_Z, 0.72);
  const startY = getTerrainHeight(arenaId, slid.x, slid.z);
  const unit: EnemyUnit = {
    id,
    side: 'enemy',
    role: 'boss',
    name: archetype.name,
    hp: archetype.hp,
    maxHp: archetype.hp,
    mana: archetype.mana,
    maxMana: archetype.mana,
    manaRegen: archetype.manaRegen,
    hValue: archetype.defaultH,
    primaryColor: archetype.primaryColor,
    accentColor: archetype.accentColor,
    moveSpeed: 3.2,
    preferredRange: 18,
    fireIntervalMin: 1.0,
    fireIntervalMax: 1.4,
    elements: ['fire', 'water', 'wind', 'earth', 'ice'],
    canShield: true,
    gapDeg: archetype.gapDeg,
    gdpDeg: archetype.gdpDeg,
    recastTimer: 0,
    maxRecast: 0,
    pos: { x: slid.x, y: startY, z: slid.z },
    targetX: slid.x,
    targetZ: slid.z,
    patrolPhase: 0,
    telegraph: null,
    decisionCooldown: 1.25 * strength.aiCooldownMult,
    hitFlash: 0,
    castPulse: 0,
    koProgress: 0,
  };
  applyDuelEnemyStrength(unit, archetype, strength);
  return unit;
}

function buildSquadEnemyUnit(
  role: SkirmishEnemyRole,
  name: string,
  pos: Vec3,
  id: number,
  strength: EnemyStrengthSpec,
  patrolPhase: number,
  decisionCooldown: number,
): EnemyUnit {
  const tpl = SKIRMISH_ENEMY_TEMPLATES[role];
  const hp = Math.max(10, Math.round(tpl.hp * strength.squadHpMult));
  const mana = Math.max(40, Math.round(tpl.mana * strength.squadManaMult));
  const aggDelta = strength.aggressionScore - 1;
  return {
    id,
    side: 'enemy',
    role,
    isBoss: false,
    name,
    hp,
    maxHp: hp,
    mana,
    maxMana: mana,
    manaRegen: tpl.manaRegen * strength.squadManaRegenMult,
    hValue: Math.max(0.55, Number((tpl.hValue + strength.squadHAdd).toFixed(4))),
    primaryColor: tpl.primaryColor,
    accentColor: tpl.accentColor,
    moveSpeed: tpl.moveSpeed * strength.squadSpeedMult,
    preferredRange: tpl.preferredRange,
    fireIntervalMin: tpl.fireIntervalMin * strength.fireIntervalMult,
    fireIntervalMax: tpl.fireIntervalMax * strength.fireIntervalMult,
    elements: tpl.elements,
    canShield: tpl.canShield || (role === 'acolyte' && strength.aggressionScore >= 2),
    gapDeg: Math.max(45, tpl.gapDeg + aggDelta * 5),
    gdpDeg: Math.max(4, tpl.gdpDeg + aggDelta * 3),
    recastTimer: 0,
    maxRecast: 0,
    pos,
    targetX: pos.x,
    targetZ: pos.z,
    patrolPhase,
    telegraph: null,
    decisionCooldown,
    hitFlash: 0,
    castPulse: 0,
    koProgress: 0,
  };
}

function createSkirmishSquad(arenaId: ArenaId, strength: EnemyStrengthSpec): EnemyUnit[] {
  const spawns = arenaId === 'woodland' ? SKIRMISH_WOODLAND_SPAWNS : SKIRMISH_COMPACT_SPAWNS;
  return spawns.map((sp, idx) => {
    const slid = resolveActorObstacles(arenaId, sp.x, sp.z, 0.72);
    const y = getTerrainHeight(arenaId, slid.x, slid.z);
    return buildSquadEnemyUnit(
      sp.role,
      sp.tag,
      { x: slid.x, y, z: slid.z },
      100 + idx,
      strength,
      idx * 1.15,
      (1.15 + (idx % 5) * 0.45) * strength.aiCooldownMult,
    );
  });
}

/** Return all living enemies currently visible from the player's eye in 360° (not occluded by cover or terrain) */
export function getVisibleEnemies(state: BattleState): EnemyUnit[] {
  const eyeFrom: Vec3 = {
    x: state.player.pos.x,
    y: state.player.pos.y + 1.85,
    z: state.player.pos.z,
  };
  const visible: EnemyUnit[] = [];
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue;
    const eyeTo: Vec3 = {
      x: enemy.pos.x,
      y: enemy.pos.y + 1.85,
      z: enemy.pos.z,
    };
    if (hasLineOfSight(state.arenaId, eyeFrom, eyeTo)) {
      visible.push(enemy);
    }
  }
  return visible;
}

/** Recompute 360° visible enemy IDs, defeated count, and focused single-target enemy */
export function refreshEnemyVisibilityAndFocus(state: BattleState): void {
  const visible = getVisibleEnemies(state);
  state.visibleEnemyIds = visible.map((e) => e.id);
  if (state.mode !== 'adventure') {
    state.enemyDefeatedCount = state.enemies.filter((e) => e.hp <= 0).length;
  }

  // Prefer closest visible living enemy; fall back to closest living enemy overall
  const pool = visible.length > 0 ? visible : state.enemies.filter((e) => e.hp > 0);
  if (pool.length > 0) {
    let best = pool[0];
    let bestDistSq = Infinity;
    for (const e of pool) {
      const dx = e.pos.x - state.player.pos.x;
      const dz = e.pos.z - state.player.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        best = e;
      }
    }
    state.focusedEnemyId = best.id;
    state.enemy = best;
  }
}

export function createBattleState(
  archetypeId: OpponentArchetype['id'] = 'standard',
  spatialN = 1.0,
  startPhase: GamePhase = 'title',
  arenaId: ArenaId = 'sanctuary',
  mode: GameMode = 'duel',
  strengthId: EnemyStrengthId = DEFAULT_ENEMY_STRENGTH,
): BattleState {
  const archetype = OPPONENT_ARCHETYPES.find((a) => a.id === archetypeId) ?? OPPONENT_ARCHETYPES[0];
  const strength = getEnemyStrengthSpec(strengthId);
  const playerSlid = resolveActorObstacles(arenaId, 0, PLAYER_Z, 0.72);
  const playerStartY = getTerrainHeight(arenaId, playerSlid.x, playerSlid.z);

  const isSkirmish = mode === 'skirmish';
  const isAdventure = mode === 'adventure';
  const isSquadMode = isSkirmish || isAdventure;

  const placeholderEnemy = createDuelEnemyUnit(archetype, arenaId, 100, strength);
  const enemies = isSkirmish
    ? createSkirmishSquad(arenaId, strength)
    : isAdventure
      ? []
      : [placeholderEnemy];

  const state: BattleState = {
    phase: startPhase,
    mode,
    sandbox: { ...DEFAULT_SANDBOX_CONFIG },
    arenaId,
    strengthId: strength.id,
    spatialN,
    archetype,
    player: {
      side: 'player',
      name: 'あなた (術師)',
      hp: isSquadMode ? 160 : 150,
      maxHp: isSquadMode ? 160 : 150,
      mana: isSquadMode ? 220 : 180,
      maxMana: isSquadMode ? 220 : 180,
      manaRegen: isSquadMode ? 7.4 : 4.8,
      gapDeg: 100,
      gdpDeg: 20,
      recastTimer: 0,
      maxRecast: 0,
      pos: { x: playerSlid.x, y: playerStartY, z: playerSlid.z },
      targetX: 0,
      hitFlash: 0,
      castPulse: 0,
      koProgress: 0,
    },
    enemy: enemies[0] ?? placeholderEnemy,
    enemies,
    focusedEnemyId: (enemies[0] ?? placeholderEnemy).id,
    visibleEnemyIds: [],
    enemyTotalCount: isAdventure ? 0 : enemies.length,
    enemyDefeatedCount: 0,
    lootDrops: [],
    lootCollectedCount: 0,
    adventureSpawnCooldownSec: ADVENTURE_SPAWN_INTERVAL_SEC,
    charge: { ...INITIAL_CHARGE_STATE, modifiers: { ...DEFAULT_MODIFIERS } },
    projectiles: [],
    shields: [],
    barriers: { player: null, enemy: null },
    enemyTelegraph: null,
    enemyPendingBurst: null,
    enemyDecisionCooldown: 1.25 * strength.aiCooldownMult,
    enemyAttackCount: 0,
    hitstopSec: 0,
    cameraTrauma: 0,
    endDelaySec: 0,
    nextId: 200,
    stats: {
      elapsedSec: 0,
      damageDealt: 0,
      damageTaken: 0,
      manaSpent: 0,
      spellsCast: 0,
      clashesWon: 0,
      countersExecuted: 0,
    },
    logs: [],
    pendingVfx: [],
    pendingChants: [],
    playerMove: { x: 0, z: 0 },
    playerVel: { x: 0, z: 0 },
    feedbackToast: null,
  };

  if (isAdventure) {
    for (let i = 0; i < 3; i++) {
      spawnAdventureEnemy(state, true);
    }
    if (state.enemies.length > 0) {
      state.enemy = state.enemies[0];
      state.focusedEnemyId = state.enemies[0].id;
    }
  }

  refreshEnemyVisibilityAndFocus(state);
  return state;
}

function pickAdventureRole(defeatedCount: number, aggressionScore: number): SkirmishEnemyRole {
  const r = Math.random();
  if (aggressionScore >= 2) {
    if (defeatedCount < 4) {
      if (r < 0.32) return 'scout';
      if (r < 0.78) return 'acolyte';
      return 'warden';
    }
    if (r < 0.2) return 'scout';
    if (r < 0.58) return 'acolyte';
    return 'warden';
  }
  if (defeatedCount < 5) {
    if (r < 0.5) return 'scout';
    if (r < 0.9) return 'acolyte';
    return 'warden';
  }
  if (r < 0.3) return 'scout';
  if (r < 0.7) return 'acolyte';
  return 'warden';
}

export function spawnAdventureEnemy(state: BattleState, isInitial = false): EnemyUnit | null {
  const living = state.enemies.filter((e) => e.hp > 0);
  if (living.length >= ADVENTURE_MAX_ACTIVE_ENEMIES) return null;

  const strength = getEnemyStrengthSpec(state.strengthId);
  const moveRadius = getArenaMoveRadius(state.arenaId);
  const maxSpawnRad = Math.max(10.0, moveRadius - 3.0);
  const px = state.player.pos.x;
  const pz = state.player.pos.z;
  const speed = Math.hypot(state.playerVel.x, state.playerVel.z);
  const moveHeading = speed > 0.5 ? Math.atan2(state.playerVel.z, state.playerVel.x) : 0;

  let chosenX = px;
  let chosenZ = pz - ADVENTURE_SPAWN_MIN_DIST;

  for (let attempt = 0; attempt < 12; attempt++) {
    let angle: number;
    if (isInitial) {
      angle = -Math.PI * 0.5 + ((state.enemies.length % 3) - 1) * 1.15 + (Math.random() - 0.5) * 0.35;
    } else if (speed > 0.5 && Math.random() < 0.7) {
      angle = moveHeading + (Math.random() - 0.5) * 2 * ((100 * Math.PI) / 180);
    } else {
      angle = Math.random() * Math.PI * 2;
    }

    const maxR = isInitial ? 38.0 : ADVENTURE_SPAWN_MAX_DIST;
    const dist = ADVENTURE_SPAWN_MIN_DIST + Math.random() * (maxR - ADVENTURE_SPAWN_MIN_DIST);
    let candX = px + Math.cos(angle) * dist;
    let candZ = pz + Math.sin(angle) * dist;

    const arenaDist = Math.hypot(candX, candZ);
    if (arenaDist > maxSpawnRad) {
      candX = (candX / arenaDist) * maxSpawnRad;
      candZ = (candZ / arenaDist) * maxSpawnRad;
    }

    const slid = resolveActorObstacles(state.arenaId, candX, candZ, 0.72);
    const distFromPlayer = Math.hypot(slid.x - px, slid.z - pz);
    const tooCloseToEnemy = living.some((e) => Math.hypot(slid.x - e.pos.x, slid.z - e.pos.z) < 4.5);
    chosenX = slid.x;
    chosenZ = slid.z;

    if (distFromPlayer >= 14.0 && !tooCloseToEnemy) {
      break;
    }
  }

  const role = pickAdventureRole(state.enemyDefeatedCount, strength.aggressionScore);
  const tpl = SKIRMISH_ENEMY_TEMPLATES[role];
  const y = getTerrainHeight(state.arenaId, chosenX, chosenZ);
  const unitId = state.nextId++;
  const initialCooldown = (isInitial ? 0.9 + Math.random() * 0.9 : 0.55 + Math.random() * 0.75) * strength.aiCooldownMult;

  const unit = buildSquadEnemyUnit(
    role,
    `${tpl.name}`,
    { x: chosenX, y, z: chosenZ },
    unitId,
    strength,
    Math.random() * Math.PI * 2,
    initialCooldown,
  );

  state.enemies.push(unit);
  return unit;
}

function updateAdventureSpawningAndDespawn(state: BattleState, dt: number): void {
  const px = state.player.pos.x;
  const pz = state.player.pos.z;

  const removedIds = new Set<number>();
  state.enemies = state.enemies.filter((unit) => {
    if (unit.hp <= 0) {
      if (!unit.defeatedHandled) {
        unit.defeatedHandled = true;
        unit.telegraph = null;
        state.enemyDefeatedCount += 1;
        maybeDropAdventureLoot(state, unit.pos);
      }
      if (unit.koProgress >= 1.0) {
        removedIds.add(unit.id);
        return false;
      }
      return true;
    }

    if (!unit.isBoss) {
      const dist = Math.hypot(unit.pos.x - px, unit.pos.z - pz);
      if (dist > ADVENTURE_DESPAWN_RADIUS) {
        unit.telegraph = null;
        removedIds.add(unit.id);
        return false;
      }
    }
    return true;
  });

  if (removedIds.size > 0) {
    state.shields = state.shields.filter(
      (s) => !(s.owner === 'enemy' && s.ownerUnitId !== undefined && removedIds.has(s.ownerUnitId)),
    );
  }

  const livingCount = state.enemies.filter((e) => e.hp > 0).length;
  if (livingCount < ADVENTURE_MAX_ACTIVE_ENEMIES) {
    state.adventureSpawnCooldownSec -= dt;
    if (state.adventureSpawnCooldownSec <= 0) {
      spawnAdventureEnemy(state, false);
      state.adventureSpawnCooldownSec = ADVENTURE_SPAWN_INTERVAL_SEC;
    }
  } else {
    state.adventureSpawnCooldownSec = ADVENTURE_SPAWN_INTERVAL_SEC;
  }
}

function maybeDropAdventureLoot(state: BattleState, enemyPos: Vec3): void {
  if (Math.random() >= ADVENTURE_HEAL_DROP_CHANCE) return;
  if (state.lootDrops.length >= ADVENTURE_MAX_LOOT_DROPS) {
    state.lootDrops.shift();
  }
  const y = getTerrainHeight(state.arenaId, enemyPos.x, enemyPos.z) + 0.9;
  state.lootDrops.push({
    id: state.nextId++,
    kind: 'heal_orb',
    pos: { x: enemyPos.x, y, z: enemyPos.z },
    healAmount: ADVENTURE_HEAL_AMOUNT,
    ageSec: 0,
    maxAgeSec: ADVENTURE_LOOT_MAX_AGE_SEC,
  });
}

function updateAdventureLootDrops(state: BattleState, dt: number): void {
  if (state.lootDrops.length === 0) return;

  const px = state.player.pos.x;
  const pz = state.player.pos.z;
  const remaining: LootDrop[] = [];

  for (const drop of state.lootDrops) {
    drop.ageSec += dt;
    const dx = px - drop.pos.x;
    const dz = pz - drop.pos.z;
    const dist = Math.hypot(dx, dz);

    if (drop.ageSec >= drop.maxAgeSec || dist > ADVENTURE_LOOT_DESPAWN_RADIUS) {
      continue;
    }

    // Gentle magnetic pull within 2.5m
    if (dist > 0.05 && dist < 2.5) {
      const pull = Math.min(dist, 6.5 * dt);
      drop.pos.x += (dx / dist) * pull;
      drop.pos.z += (dz / dist) * pull;
      drop.pos.y = getTerrainHeight(state.arenaId, drop.pos.x, drop.pos.z) + 0.9;
    }

    if (Math.hypot(px - drop.pos.x, pz - drop.pos.z) <= ADVENTURE_LOOT_PICKUP_RADIUS) {
      const prevHp = state.player.hp;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + drop.healAmount);
      const healed = state.player.hp - prevHp;
      state.lootCollectedCount += 1;
      state.pendingVfx.push({
        type: 'heal_pickup',
        pos: { x: state.player.pos.x, y: state.player.pos.y + 1.8, z: state.player.pos.z },
        element: 'wind',
        intensity: 1.25,
        label: `+${(healed > 0 ? healed : drop.healAmount).toFixed(0)} T 回復`,
      });
      pushLog(
        state,
        'system',
        '癒しのエーテル',
        `戦利品回収 HP +${healed.toFixed(1)} T (${state.player.hp.toFixed(0)}/${state.player.maxHp} T)`,
        '#34d399',
      );
      setToast(state, `戦利品回収！ HP +${healed.toFixed(0)} T`, 'info', 1.35);
      continue;
    }

    remaining.push(drop);
  }

  state.lootDrops = remaining;
}

function pushLog(
  state: BattleState,
  side: Side | 'system',
  incantation: string,
  detail: string,
  accentHex: string,
) {
  state.logs.unshift({
    id: state.nextId++,
    time: state.stats.elapsedSec,
    side,
    incantation,
    detail,
    accentHex,
  });
  if (state.logs.length > 6) {
    state.logs.length = 6;
  }
}

function setToast(state: BattleState, text: string, tone: 'info' | 'warn' | 'clash', duration = 1.9) {
  state.feedbackToast = { text, tone, remaining: duration };
}

/** Find the closest incoming hostile projectile heading toward `defenderSide` */
export function findClosestThreat(state: BattleState, defenderSide: Side): ProjectileSpell | null {
  const defender = defenderSide === 'player' ? state.player : state.enemy;
  let best: ProjectileSpell | null = null;
  let bestDist = Infinity;
  for (const p of state.projectiles) {
    if (p.owner === defenderSide) continue;
    const dist = Math.hypot(p.pos.x - defender.pos.x, p.pos.z - defender.pos.z);
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }
  return best;
}

/** Update player WASD movement direction vector (-1..1 on X and Z) */
export function setPlayerMoveInput(state: BattleState, x: number, z: number): void {
  state.playerMove.x = x;
  state.playerMove.z = z;
}

export interface CastAimOptions {
  /** 0 = aim at current position, 1 = full velocity-predictive intercept */
  leadFactor?: number;
  /** Lateral spawn offset (meters perpendicular to line of fire) for dual-casts */
  lateralOffset?: number;
  /** Angular spread offset in radians for pincer/crossfire shots */
  spreadAngleRad?: number;
  /** True for the simultaneous second spell in Ansant Rutesia's dual-cast */
  bypassRecast?: boolean;
  /** Optional prefix in battle log (e.g. '【同時二連】') */
  logPrefix?: string;
  /** Suppress individual speech chant (used on 2nd half of simultaneous dual-cast or weak mob fire) */
  suppressChant?: boolean;
  /** Combined second incantation spoken right after primary in simultaneous dual-cast */
  secondaryChant?: string;
  /** Specific EnemyUnit casting the spell (for multi-enemy skirmish mode) */
  sourceEnemyUnit?: EnemyUnit;
}

/**
 * Predict intercept point (x, y, z) for a projectile fired from `casterPos` at a moving `targetPos`
 * with velocity `targetVel` using 2-pass iterative time-of-flight estimation.
 */
export function computeLeadTarget(
  arenaId: ArenaId,
  casterPos: Vec3,
  targetPos: Vec3,
  targetVel: { x: number; z: number },
  projSpeed: number,
  leadFactor: number,
  spreadAngleRad = 0,
): Vec3 {
  const moveRadius = getArenaMoveRadius(arenaId);
  let predX = targetPos.x;
  let predZ = targetPos.z;

  if (leadFactor > 0.01 && Math.hypot(targetVel.x, targetVel.z) > 0.15) {
    // 2-iteration intercept refinement
    for (let iter = 0; iter < 2; iter++) {
      const dist = Math.hypot(predX - casterPos.x, predZ - casterPos.z);
      const tFlight = Math.min(1.75, dist / Math.max(4.0, projSpeed));
      predX = targetPos.x + targetVel.x * tFlight * leadFactor;
      predZ = targetPos.z + targetVel.z * tFlight * leadFactor;
    }
    const r = Math.hypot(predX, predZ);
    if (r > moveRadius) {
      predX = (predX / r) * moveRadius;
      predZ = (predZ / r) * moveRadius;
    }
  }

  // Optional angular spread around caster -> predicted point (used in dual/burst pincer shots)
  if (Math.abs(spreadAngleRad) > 1e-4) {
    const dx = predX - casterPos.x;
    const dz = predZ - casterPos.z;
    const c = Math.cos(spreadAngleRad);
    const s = Math.sin(spreadAngleRad);
    predX = casterPos.x + dx * c - dz * s;
    predZ = casterPos.z + dx * s + dz * c;
  }

  const predY = getTerrainHeight(arenaId, predX, predZ) + 1.85;
  return { x: predX, y: predY, z: predZ };
}

/** Execute a spell cast (Single Attack, 360° Visible All-Enemies Attack [B], Persistent Shield, or Timed Barrier) */
export function executeCast(
  state: BattleState,
  side: Side,
  element: ElementId,
  ain: number,
  kind: SpellKind,
  modifiers: ModifierFlags,
  barrierFra: 1 | 2 | 3 = 1,
  aimOptions?: CastAimOptions,
): { ok: boolean; reason?: string; targetsHitCount?: number } {
  if (state.phase !== 'playing') return { ok: false, reason: '戦闘中ではありません' };
  const sourceEnemy = side === 'enemy' ? aimOptions?.sourceEnemyUnit : undefined;
  const caster: Combatant = side === 'player' ? state.player : sourceEnemy ?? state.enemy;
  if (caster.hp <= 0) return { ok: false, reason: '戦闘不能' };

  const ignoreRecast =
    aimOptions?.bypassRecast === true ||
    (state.mode === 'sandbox' && side === 'player' && state.sandbox.noRecast);
  if (!ignoreRecast && caster.recastTimer > 0) {
    if (side === 'player') setToast(state, `硬直中 (${caster.recastTimer.toFixed(1)}s)`, 'warn', 0.9);
    return { ok: false, reason: 'リキャスト中' };
  }

  // For B-key All-Visible-Enemies Attack, compute exact 360° LOS targets right now
  let aoeTargets: EnemyUnit[] = [];
  if (kind === 'attack_all') {
    refreshEnemyVisibilityAndFocus(state);
    aoeTargets = getVisibleEnemies(state);
    if (aoeTargets.length === 0) {
      if (side === 'player') {
        setToast(state, '視界内(360°)に敵がいません — 遮蔽物の外へ移動してください', 'warn', 1.5);
      }
      return { ok: false, reason: '視界内に敵なし' };
    }
  }

  const targetCount = kind === 'attack_all' ? aoeTargets.length : 1;
  const load = calcIntrinsicLoadF(element, kind, modifiers, barrierFra, targetCount, 1.0);
  const cost = calcCost(ain, load.f);
  const freeMana = state.mode === 'sandbox' && state.sandbox.infiniteMana;
  if (!freeMana && caster.mana < cost) {
    if (side === 'player') {
      const scopeHint = kind === 'attack_all' ? `全体${targetCount}体 ` : '';
      setToast(
        state,
        `魔力不足 (${scopeHint}必要 ${cost.toFixed(1)} Ar / 残 ${caster.mana.toFixed(1)} Ar)`,
        'warn',
        1.5,
      );
    }
    return { ok: false, reason: '魔力不足' };
  }

  const strengthSpec = getEnemyStrengthSpec(state.strengthId);
  const casterH =
    side === 'enemy'
      ? sourceEnemy && sourceEnemy.role !== 'boss'
        ? sourceEnemy.hValue
        : getElementH(state.archetype, element) * strengthSpec.duelHMult
      : 1.0;
  const aout = calcAout(ain);
  const energy = calcEnergy(aout, state.spatialN, casterH);
  const incantation = buildIncantation(element, ain, kind, modifiers);
  const spec = ELEMENT_BY_ID[element];

  if (!freeMana) {
    caster.mana -= cost;
  }
  caster.castPulse = 1.0;
  const recast =
    state.mode === 'sandbox' && side === 'player' && state.sandbox.noRecast
      ? 0
      : calcRecastSec(ain, kind, modifiers);
  caster.recastTimer = aimOptions?.bypassRecast ? Math.max(caster.recastTimer, recast) : recast;
  caster.maxRecast = Math.max(caster.recastTimer, recast);

  if (side === 'player') {
    state.stats.manaSpent += cost;
    state.stats.spellsCast += 1;
    state.charge = resetAfterCast(state.charge);
  }

  if (kind === 'attack_all') {
    // Launch simultaneous projectiles in 360° toward every visible enemy!
    let speedMult = 1.0;
    if (modifiers.legtha) speedMult *= MODIFIER_SPECS.legtha.speedMult;
    if (modifiers.maias) speedMult *= MODIFIER_SPECS.maias.speedMult;
    const speed = BASE_PROJECTILE_SPEED * 1.08 * speedMult;
    const radius = Math.min(0.92, 0.28 + Math.sqrt(Math.max(0.1, energy)) * 0.13);
    const startY = caster.pos.y + 1.95;

    for (const tgt of aoeTargets) {
      const targetY = tgt.pos.y + 1.85;
      const toDx = tgt.pos.x - caster.pos.x;
      const toDz = tgt.pos.z - caster.pos.z;
      const toLen = Math.hypot(toDx, toDz) || 1;
      const dirX = toDx / toLen;
      const dirZ = toDz / toLen;

      const startPos: Vec3 = {
        x: caster.pos.x + dirX * 1.45,
        y: startY,
        z: caster.pos.z + dirZ * 1.45,
      };
      const dx = tgt.pos.x - startPos.x;
      const dy = targetY - startY;
      const dz = tgt.pos.z - startPos.z;
      const lenXZ = Math.hypot(dx, dz) || 1;
      const flightTime = Math.max(0.18, lenXZ / speed);

      state.projectiles.push({
        id: state.nextId++,
        owner: side,
        targetEnemyId: tgt.id,
        isAoE: true,
        element,
        ain,
        energy,
        initialEnergy: energy,
        initialCost: cost / targetCount,
        casterH,
        loadF: load.f / targetCount,
        modifiers: { ...modifiers },
        incantation,
        pos: startPos,
        vel: { x: (dx / lenXZ) * speed, y: dy / flightTime, z: (dz / lenXZ) * speed },
        startY,
        targetY,
        speed,
        homing: modifiers.maias,
        gasDeg: load.gasDeg,
        penetrationGdsDeg: 0,
        age: 0,
        radius,
      });
    }

    state.pendingVfx.push({
      type: 'aoe_cast',
      pos: { x: caster.pos.x, y: caster.pos.y + 1.65, z: caster.pos.z },
      element,
      intensity: Math.min(2.4, 0.9 + targetCount * 0.16),
      label: `${incantation} (${targetCount}体捕捉)`,
    });
    state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.24);

    pushLog(
      state,
      side,
      incantation,
      `敵全体攻撃(${targetCount}体) E=${energy.toFixed(1)}R / C=${cost.toFixed(1)}Ar`,
      spec.colorHex,
    );
    if (side === 'player') {
      setToast(state, `${incantation} — 視界内 ${targetCount}体へ一斉発動！`, 'clash', 1.45);
    }
  } else if (kind === 'attack') {
    const focusedTarget =
      side === 'player'
        ? state.enemies.find((e) => e.id === state.focusedEnemyId && e.hp > 0) ??
          state.enemies.find((e) => e.hp > 0) ??
          state.enemy
        : state.player;
    const targetEnemyId =
      side === 'player' && 'id' in focusedTarget ? (focusedTarget as EnemyUnit).id : undefined;

    let speedMult = 1.0;
    if (modifiers.legtha) speedMult *= MODIFIER_SPECS.legtha.speedMult;
    if (modifiers.maias) speedMult *= MODIFIER_SPECS.maias.speedMult;
    const speed = BASE_PROJECTILE_SPEED * speedMult;

    const leadFactor = aimOptions?.leadFactor ?? 0;
    const spreadRad = aimOptions?.spreadAngleRad ?? 0;
    const lateralOffset = aimOptions?.lateralOffset ?? 0;
    const targetVel = side === 'enemy' ? state.playerVel : { x: 0, z: 0 };

    const aimPoint = computeLeadTarget(
      state.arenaId,
      caster.pos,
      focusedTarget.pos,
      targetVel,
      speed,
      leadFactor,
      spreadRad,
    );

    const toDx = aimPoint.x - caster.pos.x;
    const toDz = aimPoint.z - caster.pos.z;
    const toLen = Math.hypot(toDx, toDz) || 1;
    const dirX = toDx / toLen;
    const dirZ = toDz / toLen;
    const rightX = -dirZ;
    const rightZ = dirX;

    const startY = caster.pos.y + 1.85;
    const targetY = aimPoint.y;
    const startPos: Vec3 = {
      x: caster.pos.x + dirX * 1.4 + rightX * lateralOffset,
      y: startY,
      z: caster.pos.z + dirZ * 1.4 + rightZ * lateralOffset,
    };
    const dx = aimPoint.x - startPos.x;
    const dy = targetY - startY;
    const dz = aimPoint.z - startPos.z;
    const lenXZ = Math.hypot(dx, dz) || 1;
    const flightTime = Math.max(0.2, lenXZ / speed);

    const radius = Math.min(0.95, 0.28 + Math.sqrt(Math.max(0.1, energy)) * 0.14);

    state.projectiles.push({
      id: state.nextId++,
      owner: side,
      sourceEnemyId: sourceEnemy?.id,
      targetEnemyId,
      element,
      ain,
      energy,
      initialEnergy: energy,
      initialCost: cost,
      casterH,
      loadF: load.f,
      modifiers: { ...modifiers },
      incantation,
      pos: startPos,
      vel: { x: (dx / lenXZ) * speed, y: dy / flightTime, z: (dz / lenXZ) * speed },
      startY,
      targetY,
      speed,
      homing: modifiers.maias,
      gasDeg: load.gasDeg,
      penetrationGdsDeg: 0,
      age: 0,
      radius,
    });

    state.pendingVfx.push({
      type: 'cast',
      pos: { ...startPos },
      element,
      intensity: Math.min(2.2, 0.5 + ain * 0.18),
      label: aimOptions?.logPrefix ? `${aimOptions.logPrefix} ${incantation}` : incantation,
    });

    const hNote = casterH > 1.001 ? ` H=${casterH.toFixed(2)}` : '';
    const prefix = aimOptions?.logPrefix ? `${aimOptions.logPrefix} ` : '';
    pushLog(
      state,
      side,
      incantation,
      `${prefix}攻撃 E=${energy.toFixed(1)}R${hNote} / C=${cost.toFixed(1)}Ar`,
      spec.colorHex,
    );
  } else if (kind === 'shield') {
    const ownerUnitId = sourceEnemy?.id;
    const myShields = state.shields.filter(
      (s) => s.owner === side && (side === 'player' || s.ownerUnitId === ownerUnitId),
    );
    const maxShields = side === 'enemy' && isMultiEnemyMode(state.mode) ? 1 : 3;
    if (myShields.length >= maxShields) {
      const oldest = myShields[0];
      const idx = state.shields.indexOf(oldest);
      if (idx >= 0) state.shields.splice(idx, 1);
    }

    const usedSlots = new Set(
      state.shields
        .filter((s) => s.owner === side && (side === 'player' || s.ownerUnitId === ownerUnitId))
        .map((s) => s.slotIndex),
    );
    const slotIndex = [0, 1, 2].find((i) => !usedSlots.has(i)) ?? 0;

    const delay = modifiers.esse ? 0.0 : 0.22;
    const shield: PersistentShield = {
      id: state.nextId++,
      owner: side,
      ownerUnitId,
      element,
      energy,
      maxEnergy: energy,
      incantation,
      emes: modifiers.emes,
      deployDelay: delay,
      age: 0,
      hitFlash: 0,
      slotIndex,
    };
    state.shields.push(shield);

    const foe = side === 'player' ? state.enemy : state.player;
    const fdx = foe.pos.x - caster.pos.x;
    const fdz = foe.pos.z - caster.pos.z;
    const flen = Math.hypot(fdx, fdz) || 1;
    state.pendingVfx.push({
      type: 'shield_deploy',
      pos: {
        x: caster.pos.x + (fdx / flen) * SHIELD_OFFSET_Z,
        y: caster.pos.y + 1.7,
        z: caster.pos.z + (fdz / flen) * SHIELD_OFFSET_Z,
      },
      element,
      intensity: Math.min(2.0, 0.5 + ain * 0.16),
      label: incantation,
    });

    pushLog(
      state,
      side,
      incantation,
      `常設防御 E=${energy.toFixed(1)}R / C=${cost.toFixed(1)}Ar`,
      spec.colorHex,
    );
  } else {
    // Timed Unbreakable Barrier (1 base per side)
    const duration = barrierFra * FRA_DURATION_SEC;
    const delay = modifiers.esse ? 0.0 : 0.28;
    state.barriers[side] = {
      id: state.nextId++,
      owner: side,
      element,
      energy,
      incantation,
      emes: modifiers.emes,
      deployDelay: delay,
      remainingSec: duration,
      maxSec: duration,
      hitFlash: 0,
    };

    state.pendingVfx.push({
      type: 'barrier_deploy',
      pos: { x: caster.pos.x, y: caster.pos.y + 1.6, z: caster.pos.z },
      element,
      intensity: Math.min(2.2, 0.7 + ain * 0.16),
      label: incantation,
    });

    pushLog(
      state,
      side,
      incantation,
      `結界(${barrierFra}fra) E=${energy.toFixed(1)}R / C=${cost.toFixed(1)}Ar`,
      spec.colorHex,
    );
  }

  if (!aimOptions?.suppressChant) {
    state.pendingChants.push({
      side,
      archetypeId: state.archetype.id,
      incantation,
      secondaryIncantation: aimOptions?.secondaryChant,
      element,
      kind,
    });
  }

  return { ok: true, targetsHitCount: targetCount };
}

/** Execute Immediate Counter-Arcane Art (Digit 1-4: Noi, Rutesia, Mittis, Zelis) */
export function executeCounterMagic(
  state: BattleState,
  side: Side,
  counter: CounterKind,
): { ok: boolean; reason?: string } {
  if (state.phase !== 'playing') return { ok: false, reason: '戦闘中ではありません' };
  const caster = side === 'player' ? state.player : state.enemy;
  const targetSpell = findClosestThreat(state, side);
  if (!targetSpell) {
    if (side === 'player') setToast(state, '対抗対象の飛来敵弾がありません', 'warn', 1.0);
    return { ok: false, reason: '対象なし' };
  }

  const res = calcCounterCost(
    counter,
    targetSpell.element,
    targetSpell.energy,
    targetSpell.initialCost,
    targetSpell.loadF,
    state.spatialN,
    targetSpell.casterH,
  );

  if (!res.valid) {
    if (side === 'player') {
      setToast(state, `Rutesia不可: ${ELEMENT_BY_ID[targetSpell.element].name}は基礎5属性外`, 'warn', 1.4);
    }
    return { ok: false, reason: res.reason };
  }

  const freeMana = state.mode === 'sandbox' && state.sandbox.infiniteMana;
  if (!freeMana && caster.mana < res.cost) {
    if (side === 'player') {
      setToast(state, `対抗魔力不足 (必要 ${res.cost.toFixed(1)} Ar)`, 'warn', 1.4);
    }
    return { ok: false, reason: '魔力不足' };
  }

  if (!freeMana) {
    caster.mana -= res.cost;
  }
  caster.castPulse = 1.0;

  if (side === 'player') {
    state.stats.manaSpent += res.cost;
    state.stats.countersExecuted += 1;
  }

  const chant = getCounterIncantation(counter);
  const spec = ELEMENT_BY_ID[targetSpell.element];

  if (counter === 'zelis') {
    // Reverse ownership and trajectory back at the shooter!
    targetSpell.owner = side;
    const reflectedEnemy =
      side === 'player'
        ? state.enemies.find((e) => e.id === targetSpell.sourceEnemyId && e.hp > 0) ??
          state.enemies.find((e) => e.hp > 0) ??
          state.enemy
        : state.player;
    if (side === 'player' && 'id' in reflectedEnemy) {
      targetSpell.targetEnemyId = (reflectedEnemy as EnemyUnit).id;
    }
    const dx = reflectedEnemy.pos.x - targetSpell.pos.x;
    const dz = reflectedEnemy.pos.z - targetSpell.pos.z;
    const len = Math.hypot(dx, dz) || 1;
    targetSpell.vel.x = (dx / len) * targetSpell.speed * 1.15;
    targetSpell.vel.z = (dz / len) * targetSpell.speed * 1.15;
    targetSpell.incantation = `Zelis (${targetSpell.incantation})`;

    state.pendingVfx.push({
      type: 'counter_zelis',
      pos: { ...targetSpell.pos },
      element: targetSpell.element,
      intensity: 1.8,
      label: chant,
    });
    state.hitstopSec = Math.max(state.hitstopSec, 0.045);
    state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.38);

    pushLog(state, side, chant, `反転逆流 E=${targetSpell.energy.toFixed(1)}R / C=${res.cost.toFixed(1)}Ar`, '#f5d782');
    if (side === 'player') setToast(state, `Zelis iste — 敵弾を反転逆流！`, 'clash', 1.6);
  } else {
    // Remove spell from battlefield
    const idx = state.projectiles.indexOf(targetSpell);
    if (idx >= 0) state.projectiles.splice(idx, 1);

    const vfxType: VfxEventType =
      counter === 'noi' ? 'counter_noi' : counter === 'rutesia' ? 'counter_rutesia' : 'counter_mittis';
    state.pendingVfx.push({
      type: vfxType,
      pos: { ...targetSpell.pos },
      element: targetSpell.element,
      intensity: 1.4,
      label: chant,
    });
    state.hitstopSec = Math.max(state.hitstopSec, 0.03);
    state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.22);

    const labelMap: Record<Exclude<CounterKind, 'zelis'>, string> = {
      noi: '否定解体',
      rutesia: 'ルテシア対消滅',
      mittis: '半反転相殺',
    };
    pushLog(state, side, chant, `${labelMap[counter]} C=${res.cost.toFixed(1)}Ar`, spec.colorHex);
    if (side === 'player') setToast(state, `${chant} — ${labelMap[counter]} (${res.cost.toFixed(1)} Ar)`, 'clash', 1.5);
  }

  state.pendingChants.push({
    side,
    archetypeId: state.archetype.id,
    incantation: chant,
    element: targetSpell.element,
    kind: counter,
  });

  return { ok: true };
}

/**
 * Sandbox utilities: restore vitality, trigger enemy test attacks (single / min-interval burst / simultaneous dual),
 * or hot-swap archetype/arena/ERI n live.
 */
export function resetSandboxCombatants(state: BattleState): void {
  state.player.hp = state.player.maxHp;
  state.player.mana = state.player.maxMana;
  state.player.recastTimer = 0;
  for (const e of state.enemies) {
    e.hp = e.maxHp;
    e.mana = e.maxMana;
    e.recastTimer = 0;
    e.koProgress = 0;
    e.telegraph = null;
  }
  state.projectiles = [];
  state.shields = [];
  state.barriers = { player: null, enemy: null };
  state.enemyTelegraph = null;
  state.enemyPendingBurst = null;
  refreshEnemyVisibilityAndFocus(state);
  setToast(state, 'サンドボックス状態をリセットしました', 'info', 1.4);
}

export function switchSandboxSetup(
  state: BattleState,
  next: {
    archetypeId?: OpponentArchetype['id'];
    arenaId?: ArenaId;
    spatialN?: number;
    strengthId?: EnemyStrengthId;
  },
): void {
  const archChanged = Boolean(next.archetypeId && next.archetypeId !== state.archetype.id);
  const strengthChanged = Boolean(next.strengthId && next.strengthId !== state.strengthId);
  if (archChanged && next.archetypeId) {
    state.archetype = OPPONENT_ARCHETYPES.find((a) => a.id === next.archetypeId) ?? OPPONENT_ARCHETYPES[0];
  }
  if (strengthChanged && next.strengthId) {
    state.strengthId = next.strengthId;
  }
  if (archChanged || strengthChanged) {
    const arch = state.archetype;
    const strength = getEnemyStrengthSpec(state.strengthId);
    const main = state.enemies[0];
    if (main) {
      applyDuelEnemyStrength(main, arch, strength);
      state.enemy = main;
    }
    state.enemyTelegraph = null;
    state.enemyPendingBurst = null;
  }
  if (next.arenaId && next.arenaId !== state.arenaId) {
    state.arenaId = next.arenaId;
    const moveRad = getArenaMoveRadius(state.arenaId);
    const clampPos = (x: number, z: number) => {
      const r = Math.hypot(x, z);
      const cx = r > moveRad ? (x / r) * moveRad : x;
      const cz = r > moveRad ? (z / r) * moveRad : z;
      return resolveActorObstacles(state.arenaId, cx, cz, 0.72);
    };
    const pSlid = clampPos(state.player.pos.x, state.player.pos.z);
    state.player.pos.x = pSlid.x;
    state.player.pos.z = pSlid.z;
    state.player.pos.y = getTerrainHeight(state.arenaId, pSlid.x, pSlid.z);
    for (const e of state.enemies) {
      const eSlid = clampPos(e.pos.x, e.pos.z);
      e.pos.x = eSlid.x;
      e.pos.z = eSlid.z;
      e.pos.y = getTerrainHeight(state.arenaId, eSlid.x, eSlid.z);
    }
    state.projectiles = [];
    refreshEnemyVisibilityAndFocus(state);
  }
  if (typeof next.spatialN === 'number') {
    state.spatialN = next.spatialN;
  }
}

export function triggerEnemyTestVolley(
  state: BattleState,
  volley: 'single' | 'burst' | 'dual',
): boolean {
  if (state.phase !== 'playing') return false;
  state.enemy.recastTimer = 0;
  state.enemyTelegraph = null;
  state.enemyPendingBurst = null;
  const elem1: ElementId =
    state.archetype.id === 'ansant' ? 'fire' : state.archetype.id === 'ryusenika' ? 'lightning' : 'fire';
  const elem2: ElementId =
    state.archetype.id === 'ansant' ? 'wind' : state.archetype.id === 'ryusenika' ? 'ice' : 'earth';
  const mods1: ModifierFlags = { ...DEFAULT_MODIFIERS, legtha: volley !== 'single' };
  const mods2: ModifierFlags = { ...DEFAULT_MODIFIERS };

  if (volley === 'dual') {
    const secondChant = buildIncantation(elem2, 2.0, 'attack', mods2);
    const r1 = executeCast(state, 'enemy', elem1, 4.0, 'attack', mods1, 1, {
      leadFactor: 0.95,
      lateralOffset: 1.05,
      spreadAngleRad: 0.04,
      logPrefix: '【同時二連①】',
      secondaryChant: secondChant,
    });
    const r2 = executeCast(state, 'enemy', elem2, 2.0, 'attack', mods2, 1, {
      leadFactor: 0.15,
      lateralOffset: -1.05,
      spreadAngleRad: -0.07,
      bypassRecast: true,
      logPrefix: '【同時二連②】',
      suppressChant: true,
    });
    if (r1.ok && r2.ok) {
      setToast(state, `${state.enemy.name} — 完全同時二連詠唱！`, 'clash', 1.6);
      return true;
    }
    return false;
  }

  if (volley === 'burst') {
    const r1 = executeCast(state, 'enemy', elem1, 2.0, 'attack', mods1, 1, {
      leadFactor: 0.92,
      spreadAngleRad: 0.05,
      logPrefix: '【連射①】',
    });
    if (r1.ok) {
      state.enemyPendingBurst = {
        element: elem2,
        ain: 2.0,
        modifiers: mods2,
        lateralOffset: -0.45,
        leadFactor: 0.35,
        spreadAngleRad: -0.08,
      };
      setToast(state, `${state.enemy.name} — 最小時間差2連射！`, 'clash', 1.4);
      return true;
    }
    return false;
  }

  const r1 = executeCast(state, 'enemy', elem1, 4.0, 'attack', mods1, 1, {
    leadFactor: 0.9,
  });
  return r1.ok;
}

function getArchetypeLeadFactor(archetypeId: OpponentArchetype['id']): number {
  if (archetypeId === 'ryusenika') return 1.0;
  if (archetypeId === 'ansant') return 0.92;
  return 0.72;
}

function pickSquadAttackSpec(
  role: 'boss' | SkirmishEnemyRole,
  agg: 0 | 1 | 2 | 3,
): { ain: number; mods: ModifierFlags; leadBase: number } {
  const mods: ModifierFlags = { ...DEFAULT_MODIFIERS };
  const r = Math.random();
  if (agg === 0) {
    const ain = role === 'warden' ? 2.5 : role === 'acolyte' ? 2.0 : r < 0.5 ? 1.5 : 2.0;
    return { ain, mods, leadBase: role === 'warden' ? 0.4 : 0.22 };
  }
  if (agg === 1) {
    const ain =
      role === 'warden'
        ? r < 0.55
          ? 4.0
          : 3.5
        : role === 'acolyte'
          ? r < 0.55
            ? 3.5
            : 3.0
          : r < 0.45
            ? 3.0
            : 2.0;
    if (role === 'scout' && Math.random() < 0.28) mods.legtha = true;
    if (role === 'warden' && Math.random() < 0.24) mods.legtha = true;
    return { ain, mods, leadBase: role === 'warden' ? 0.62 : 0.44 };
  }
  if (agg === 2) {
    const ain =
      role === 'warden'
        ? r < 0.55
          ? 4.5
          : 4.0
        : role === 'acolyte'
          ? r < 0.6
            ? 4.0
            : 3.5
          : r < 0.6
            ? 3.5
            : 3.0;
    if (role === 'scout' && Math.random() < 0.48) mods.legtha = true;
    if (role === 'acolyte') {
      if (Math.random() < 0.28) mods.legtha = true;
      if (ain <= 4.0 && Math.random() < 0.15) mods.maias = true;
    }
    if (role === 'warden') {
      if (Math.random() < 0.4) mods.legtha = true;
      if (ain <= 4.0 && Math.random() < 0.24) mods.maias = true;
    }
    return { ain, mods, leadBase: role === 'warden' ? 0.72 : 0.54 };
  }
  const ain =
    role === 'warden'
      ? r < 0.55
        ? 5.0
        : 4.5
      : role === 'acolyte'
        ? r < 0.6
          ? 4.5
          : 4.0
        : r < 0.65
          ? 4.0
          : 3.5;
  if (role === 'scout' && Math.random() < 0.65) mods.legtha = true;
  if (role === 'acolyte') {
    if (Math.random() < 0.45) mods.legtha = true;
    if (ain <= 4.5 && Math.random() < 0.28) mods.maias = true;
  }
  if (role === 'warden') {
    if (Math.random() < 0.55) mods.legtha = true;
    if (ain <= 4.5 && Math.random() < 0.35) mods.maias = true;
  }
  return { ain, mods, leadBase: role === 'warden' ? 0.8 : 0.64 };
}

/** Skirmish & Adventure Multi-Enemy AI scaled by strength tier */
function stepSkirmishEnemiesAI(state: BattleState, dt: number): void {
  const strength = getEnemyStrengthSpec(state.strengthId);
  const agg = strength.aggressionScore;
  const moveRadius = getArenaMoveRadius(state.arenaId);
  const playerEye: Vec3 = {
    x: state.player.pos.x,
    y: state.player.pos.y + 1.85,
    z: state.player.pos.z,
  };

  let activeTelegraphs = state.enemies.filter((e) => e.hp > 0 && e.telegraph !== null).length;
  const livingCount = state.enemies.filter((e) => e.hp > 0).length;
  const baseCap = livingCount > 6 ? 4 : 3;
  const maxConcurrentCasts = Math.max(2, Math.min(5, baseCap + strength.maxConcurrentCastsBonus));

  for (const unit of state.enemies) {
    if (unit.hp <= 0) continue;

    // 1. Movement: gently flank/advance around buildings & trees toward sightlines
    const dx = state.player.pos.x - unit.pos.x;
    const dz = state.player.pos.z - unit.pos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const dirX = dx / dist;
    const dirZ = dz / dist;
    const rightX = -dirZ;
    const rightZ = dirX;

    const unitEye: Vec3 = { x: unit.pos.x, y: unit.pos.y + 1.85, z: unit.pos.z };
    const canSeePlayer = hasLineOfSight(state.arenaId, unitEye, playerEye);

    unit.patrolPhase += dt * 0.55;
    const strafeSign = Math.sin(unit.patrolPhase) >= 0 ? 1 : -1;

    let vx = 0;
    let vz = 0;
    if (!canSeePlayer) {
      // Advance + flank laterally so enemies emerge around houses and tree groves
      vx = (dirX * 0.62 + rightX * strafeSign * 0.78) * unit.moveSpeed;
      vz = (dirZ * 0.62 + rightZ * strafeSign * 0.78) * unit.moveSpeed;
    } else if (dist > unit.preferredRange + 4.5) {
      vx = (dirX * 0.85 + rightX * strafeSign * 0.35) * unit.moveSpeed;
      vz = (dirZ * 0.85 + rightZ * strafeSign * 0.35) * unit.moveSpeed;
    } else if (dist < 8.5) {
      vx = (-dirX * 0.65 + rightX * strafeSign * 0.65) * unit.moveSpeed;
      vz = (-dirZ * 0.65 + rightZ * strafeSign * 0.65) * unit.moveSpeed;
    } else {
      vx = rightX * strafeSign * unit.moveSpeed * 0.42;
      vz = rightZ * strafeSign * unit.moveSpeed * 0.42;
    }

    // Slow slightly while telegraphing
    const speedScale = unit.telegraph ? 0.35 : 1.0;
    unit.pos.x += vx * speedScale * dt;
    unit.pos.z += vz * speedScale * dt;

    // Soft separation from other living enemies so squads fan out naturally
    for (const other of state.enemies) {
      if (other.id === unit.id || other.hp <= 0) continue;
      const sx = unit.pos.x - other.pos.x;
      const sz = unit.pos.z - other.pos.z;
      const sd = Math.hypot(sx, sz);
      if (sd > 0.01 && sd < 3.4) {
        const push = (3.4 - sd) * 2.2 * dt;
        unit.pos.x += (sx / sd) * push;
        unit.pos.z += (sz / sd) * push;
      }
    }

    // Clamp inside arena radius & slide around buildings/trees
    const r = Math.hypot(unit.pos.x, unit.pos.z);
    if (r > moveRadius - 0.8) {
      unit.pos.x = (unit.pos.x / r) * (moveRadius - 0.8);
      unit.pos.z = (unit.pos.z / r) * (moveRadius - 0.8);
    }
    const slid = resolveActorObstacles(state.arenaId, unit.pos.x, unit.pos.z, 0.72);
    unit.pos.x = slid.x;
    unit.pos.z = slid.z;
    unit.pos.y = getTerrainHeight(state.arenaId, slid.x, slid.z);

    // 2. Active Telegraph Countdown
    if (unit.telegraph) {
      unit.telegraph.remainingSec -= dt;
      if (unit.telegraph.remainingSec <= 0) {
        const tele = unit.telegraph;
        unit.telegraph = null;
        activeTelegraphs = Math.max(0, activeTelegraphs - 1);
        executeCast(
          state,
          'enemy',
          tele.element,
          tele.ain,
          tele.kind,
          tele.modifiers,
          1,
          {
            sourceEnemyUnit: unit,
            leadFactor: tele.leadFactor ?? 0.32,
            suppressChant: state.mode !== 'adventure', // Speak Zundamon chants in Adventure mode
          },
        );
      }
      continue;
    }

    // 3. Decision Cooldown & Action Selection
    unit.decisionCooldown -= dt;
    if (unit.decisionCooldown > 0 || unit.recastTimer > 0) continue;

    // Wardens (and high-strength acolytes) deploy a shield against incoming player projectiles
    if (unit.canShield) {
      const hasShield = state.shields.some((s) => s.owner === 'enemy' && s.ownerUnitId === unit.id);
      if (!hasShield && unit.mana >= 12) {
        const closePlayerShot = state.projectiles.find(
          (p) =>
            p.owner === 'player' &&
            Math.hypot(p.pos.x - unit.pos.x, p.pos.z - unit.pos.z) < 14.0,
        );
        const shieldChance = Math.min(0.8, 0.36 + agg * 0.12);
        if (closePlayerShot && Math.random() < shieldChance) {
          const defElem = getStrongCounterElements(closePlayerShot.element)[0] ?? 'water';
          const shieldAin = agg >= 2 && unit.role === 'warden' && unit.mana >= 28 ? 3.5 : 2.0;
          executeCast(state, 'enemy', defElem, shieldAin, 'shield', { ...DEFAULT_MODIFIERS, esse: true }, 1, {
            sourceEnemyUnit: unit,
            suppressChant: true,
          });
          unit.decisionCooldown = 2.0 * strength.aiCooldownMult;
          continue;
        }
      }
    }

    // Only fire if unit has clear 360° line of sight, is within engagement distance, and under volley cap
    if (!canSeePlayer || dist > 44.0 || activeTelegraphs >= maxConcurrentCasts) {
      unit.decisionCooldown = 0.42 * strength.aiCooldownMult;
      continue;
    }

    const elem = unit.elements[Math.floor(Math.random() * unit.elements.length)] ?? 'fire';
    const picked = pickSquadAttackSpec(unit.role, agg);
    let ain = picked.ain;
    let mods = picked.mods;
    let load = calcIntrinsicLoadF(elem, 'attack', mods, 1);
    if (unit.mana < calcCost(ain, load.f)) {
      mods = { ...DEFAULT_MODIFIERS };
      load = calcIntrinsicLoadF(elem, 'attack', mods, 1);
      if (unit.mana < calcCost(ain, load.f)) {
        ain = 2.0;
      }
    }
    if (unit.mana < calcCost(ain, load.f)) {
      unit.decisionCooldown = 0.9 * strength.aiCooldownMult;
      continue;
    }

    const teleDur = Math.max(0.3, 0.48 * strength.telegraphMult);
    const leadFactor = Math.max(0.12, Math.min(0.95, picked.leadBase + strength.leadBonus));
    unit.telegraph = {
      element: elem,
      ain,
      kind: 'attack',
      modifiers: mods,
      barrierFra: 1,
      incantation: buildIncantation(elem, ain, 'attack', mods),
      remainingSec: teleDur,
      totalSec: teleDur,
      leadFactor,
    };
    activeTelegraphs += 1;
    unit.decisionCooldown =
      unit.fireIntervalMin + Math.random() * (unit.fireIntervalMax - unit.fireIntervalMin);
  }

  // Mirror focused enemy's telegraph (or closest active telegraph) to state.enemyTelegraph
  const focused = state.enemies.find((e) => e.id === state.focusedEnemyId);
  if (focused?.telegraph) {
    state.enemyTelegraph = focused.telegraph;
  } else {
    const anyTele = state.enemies.find((e) => e.hp > 0 && e.telegraph !== null);
    state.enemyTelegraph = anyTele?.telegraph ?? null;
  }
}

/** Enemy AI tactical planner (1v1 Duel / Sandbox) */
function stepEnemyAI(state: BattleState, dt: number) {
  if (isMultiEnemyMode(state.mode)) {
    stepSkirmishEnemiesAI(state, dt);
    return;
  }

  const enemy = state.enemy;
  if (enemy.hp <= 0) return;

  // Sandbox AI overrides
  if (state.mode === 'sandbox') {
    if (state.sandbox.enemyAiMode === 'idle') {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + dt * 12);
      return;
    }
    if (state.sandbox.enemyAiMode === 'shield') {
      const myShields = state.shields.filter((s) => s.owner === 'enemy');
      if (myShields.length === 0 && enemy.recastTimer <= 0) {
        const shElem: ElementId = state.archetype.id === 'ansant' ? 'fire' : 'water';
        executeCast(state, 'enemy', shElem, 4.0, 'shield', { ...DEFAULT_MODIFIERS, esse: true });
      }
      return;
    }
  }

  // 0. Fire queued minimum-interval 2nd burst shot immediately the instant recastTimer hits 0!
  if (state.enemyPendingBurst && enemy.recastTimer <= 0) {
    const second = state.enemyPendingBurst;
    state.enemyPendingBurst = null;
    executeCast(state, 'enemy', second.element, second.ain, 'attack', second.modifiers, 1, {
      leadFactor: second.leadFactor,
      lateralOffset: second.lateralOffset,
      spreadAngleRad: second.spreadAngleRad,
      logPrefix: '【追撃②】',
    });
    return;
  }

  // Handle active cast telegraph countdown
  if (state.enemyTelegraph) {
    state.enemyTelegraph.remainingSec -= dt;
    if (state.enemyTelegraph.remainingSec <= 0) {
      const tele = state.enemyTelegraph;
      state.enemyTelegraph = null;

      if (tele.kind === 'attack' && tele.dualSecond) {
        const secondChant = buildIncantation(
          tele.dualSecond.element,
          tele.dualSecond.ain,
          'attack',
          tele.dualSecond.modifiers,
        );
        const first = executeCast(state, 'enemy', tele.element, tele.ain, 'attack', tele.modifiers, 1, {
          leadFactor: tele.leadFactor ?? 0.92,
          lateralOffset: 1.05,
          spreadAngleRad: 0.04,
          logPrefix: '【同時二連①】',
          secondaryChant: secondChant,
        });
        if (first.ok) {
          const second = executeCast(
            state,
            'enemy',
            tele.dualSecond.element,
            tele.dualSecond.ain,
            'attack',
            tele.dualSecond.modifiers,
            1,
            {
              leadFactor: tele.dualSecond.leadFactor,
              lateralOffset: tele.dualSecond.lateralOffset,
              spreadAngleRad: tele.dualSecond.spreadAngleRad,
              bypassRecast: true,
              logPrefix: '【同時二連②】',
              suppressChant: true,
            },
          );
          if (second.ok) {
            setToast(state, `${enemy.name} — 完全同時二連詠唱！`, 'clash', 1.7);
          }
        }
      } else {
        const res = executeCast(
          state,
          'enemy',
          tele.element,
          tele.ain,
          tele.kind,
          tele.modifiers,
          tele.barrierFra,
          tele.kind === 'attack'
            ? {
                leadFactor: tele.leadFactor ?? getArchetypeLeadFactor(state.archetype.id),
                spreadAngleRad: tele.followUpBurst ? 0.05 : 0,
                logPrefix: tele.followUpBurst ? '【連射①】' : undefined,
              }
            : undefined,
        );
        if (res.ok && tele.followUpBurst) {
          state.enemyPendingBurst = tele.followUpBurst;
        }
      }
    }
    return;
  }

  state.enemyDecisionCooldown -= dt;
  if (state.enemyDecisionCooldown > 0 || enemy.recastTimer > 0) return;

  const strength = getEnemyStrengthSpec(state.strengthId);
  const agg = strength.aggressionScore;
  const isSandboxDualFocus = state.mode === 'sandbox' && state.sandbox.enemyAiMode === 'dual';

  // 1. Check incoming player threat
  const threat = findClosestThreat(state, 'enemy');
  const enemyShields = state.shields.filter((s) => s.owner === 'enemy');
  const enemyBarrier = state.barriers.enemy;

  if (threat && !isSandboxDualFocus) {
    const dist = Math.hypot(threat.pos.x - enemy.pos.x, threat.pos.z - enemy.pos.z);
    const hasDefense = enemyShields.length > 0 || enemyBarrier !== null;

    if (dist < 18.5 && (!hasDefense || threat.energy > 6.5)) {
      const counterChance =
        state.archetype.id === 'ryusenika'
          ? 0.4 + agg * 0.12
          : state.archetype.id === 'ansant'
            ? 0.28 + agg * 0.1
            : agg >= 1
              ? 0.1 + (agg - 1) * 0.08
              : 0;
      const counterDist = agg >= 2 ? 15.0 : 12.5;
      if (threat.energy >= 6.0 && dist < counterDist && Math.random() < counterChance) {
        let preferredCounter: CounterKind = ELEMENT_BY_ID[threat.element].rutesiaValid
          ? 'rutesia'
          : 'mittis';
        if (state.archetype.id === 'ryusenika' && enemy.mana > 85 && Math.random() < 0.28 + agg * 0.07) {
          preferredCounter = 'zelis';
        }
        const res = executeCounterMagic(state, 'enemy', preferredCounter);
        if (res.ok) {
          state.enemyDecisionCooldown = 0.65 * strength.aiCooldownMult;
          return;
        }
      }

      const counters = getStrongCounterElements(threat.element);
      let defElem: ElementId = counters[0] ?? 'water';
      if (state.archetype.id === 'standard' && threat.element === 'fire') defElem = 'water';
      if (state.archetype.id === 'ansant' && threat.element === 'ice') defElem = 'fire';
      if (state.archetype.id === 'ryusenika' && (threat.element === 'light' || threat.element === 'dark')) {
        defElem = threat.element === 'light' ? 'dark' : 'light';
      }

      const targetAin = threat.energy >= (agg >= 2 ? 8.5 : 10.5) ? 4.0 : 2.0;
      const mods: ModifierFlags = { ...DEFAULT_MODIFIERS, esse: dist < 12.0 || agg >= 2 };
      const load = calcIntrinsicLoadF(defElem, 'shield', mods, 1);
      if (enemy.mana >= calcCost(targetAin, load.f)) {
        const incantation = buildIncantation(defElem, targetAin, 'shield', mods);
        const teleDur = (mods.esse ? 0.14 : 0.28) * strength.telegraphMult;
        state.enemyTelegraph = {
          element: defElem,
          ain: targetAin,
          kind: 'shield',
          modifiers: mods,
          barrierFra: 1,
          incantation,
          remainingSec: teleDur,
          totalSec: teleDur,
        };
        state.enemyDecisionCooldown = 0.72 * strength.aiCooldownMult;
        return;
      }
    }
  }

  // 2. Deploy barrier occasionally when healthy on mana
  const barrierProb = 0.1 + agg * 0.06;
  if (!isSandboxDualFocus && !enemyBarrier && enemy.mana > 55 && Math.random() < barrierProb) {
    const barElem: ElementId =
      state.archetype.id === 'ansant' ? 'fire' : state.archetype.id === 'ryusenika' ? 'ice' : 'water';
    const mods: ModifierFlags = {
      ...DEFAULT_MODIFIERS,
      emes: state.archetype.id === 'ryusenika' || (state.archetype.id === 'ansant' && agg >= 2),
    };
    const ain = 2.0;
    const incantation = buildIncantation(barElem, ain, 'barrier', mods);
    const teleDur = 0.42 * strength.telegraphMult;
    state.enemyTelegraph = {
      element: barElem,
      ain,
      kind: 'barrier',
      modifiers: mods,
      barrierFra: 2,
      incantation,
      remainingSec: teleDur,
      totalSec: teleDur,
    };
    state.enemyDecisionCooldown = 1.05 * strength.aiCooldownMult;
    return;
  }

  // 3. Plan offensive spell
  state.enemyAttackCount += 1;
  let elem: ElementId = 'fire';
  let ain = 2.0;
  const mods: ModifierFlags = { ...DEFAULT_MODIFIERS };

  const playerShields = state.shields.filter((s) => s.owner === 'player');
  const frontPlayerShield = playerShields[playerShields.length - 1];

  if (state.archetype.id === 'standard') {
    const pool: ElementId[] = ['fire', 'earth', 'wind', 'water', 'ice'];
    const counterPickProb = 0.5 + agg * 0.11;
    if (frontPlayerShield) {
      const counters = getStrongCounterElements(frontPlayerShield.element);
      elem =
        counters.length > 0 && Math.random() < counterPickProb
          ? counters[0]
          : pool[Math.floor(Math.random() * pool.length)];
    } else {
      elem = pool[Math.floor(Math.random() * pool.length)];
    }
    const r = Math.random();
    const deg3Chance = agg === 0 ? 0.15 : 0.22 + (agg - 1) * 0.1;
    const deg2Chance = agg === 0 ? 0.55 : 0.78 + (agg - 1) * 0.08;
    if (enemy.mana > 62 && r < deg3Chance) ain = 6.0;
    else if (enemy.mana > 26 && r < deg2Chance) ain = 4.0;
    else ain = agg >= 1 ? 3.0 : 2.0;
    if (ain <= 4.0 && Math.random() < 0.25 + agg * 0.14) mods.legtha = true;
    if (agg >= 2 && ain <= 4.0 && enemy.mana > 48 && Math.random() < 0.24) mods.maias = true;
  } else if (state.archetype.id === 'ansant') {
    const pool: ElementId[] = ['fire', 'fire', 'fire', 'wind', 'ice', 'earth'];
    if (frontPlayerShield?.element === 'water') elem = 'wind';
    else elem = pool[Math.floor(Math.random() * pool.length)];

    const r = Math.random();
    const deg3Chance = agg === 0 ? 0.28 : 0.4 + (agg - 1) * 0.1;
    const deg2Chance = agg === 0 ? 0.75 : 0.88;
    if (enemy.mana > 60 && r < deg3Chance) ain = 6.0;
    else if (enemy.mana > 28 && r < deg2Chance) ain = 4.0;
    else ain = agg >= 1 ? 3.0 : 2.5;
    if (Math.random() < 0.42 + agg * 0.12) mods.legtha = true;
    if (ain <= 4.5 && enemy.mana > 48 && Math.random() < (state.arenaId !== 'sanctuary' ? 0.35 : 0.22) + agg * 0.1) {
      mods.maias = true;
    }
  } else {
    const pool: ElementId[] = ['ice', 'light', 'dark', 'lightning', 'fire', 'water'];
    if (frontPlayerShield?.element === 'water') elem = 'lightning';
    else if (frontPlayerShield?.element === 'dark') elem = 'light';
    else if (frontPlayerShield?.element === 'light') elem = 'dark';
    else elem = pool[Math.floor(Math.random() * pool.length)];

    if (elem === 'light' || elem === 'dark') {
      ain = enemy.mana > 45 ? (agg >= 2 ? 5.0 : 4.5) : 3.0;
    } else {
      ain = enemy.mana > 62 && Math.random() < 0.36 + agg * 0.1 ? 6.0 : 4.0;
    }
    if (Math.random() < 0.38 + agg * 0.12) mods.legtha = true;
    if (ain <= 5.0 && enemy.mana > 55 && Math.random() < 0.24 + agg * 0.1) mods.maias = true;
  }

  const load = calcIntrinsicLoadF(elem, 'attack', mods, 1);
  if (enemy.mana < calcCost(ain, load.f)) {
    ain = 2.0;
    mods.legtha = false;
    mods.maias = false;
  }
  const fallbackLoad = calcIntrinsicLoadF(elem, 'attack', mods, 1);
  const firstCost = calcCost(ain, fallbackLoad.f);
  if (enemy.mana < firstCost) {
    state.enemyDecisionCooldown = 0.65 * strength.aiCooldownMult;
    return;
  }

  const baseLead =
    state.archetype.id === 'standard' ? 0.82 : getArchetypeLeadFactor(state.archetype.id);
  const leadFactor = Math.max(0.35, Math.min(1.0, baseLead + strength.leadBonus));
  let dualSecond: SecondaryShotSpec | undefined;
  let followUpBurst: SecondaryShotSpec | undefined;

  const wantAnsantDual =
    state.archetype.id === 'ansant' &&
    (isSandboxDualFocus ? Math.random() < 0.65 : Math.random() < 0.2 + agg * 0.08);

  if (wantAnsantDual) {
    const secondElem: ElementId = elem === 'fire' ? (Math.random() < 0.55 ? 'fire' : 'wind') : 'fire';
    const secondAin = ain >= 4.0 ? (agg >= 2 ? 2.5 : 2.0) : 2.5;
    const secondMods: ModifierFlags = { ...DEFAULT_MODIFIERS, legtha: !mods.legtha && Math.random() < 0.55 };
    const secondLoad = calcIntrinsicLoadF(secondElem, 'attack', secondMods, 1);
    const secondCost = calcCost(secondAin, secondLoad.f);
    if (enemy.mana >= firstCost + secondCost) {
      dualSecond = {
        element: secondElem,
        ain: secondAin,
        modifiers: secondMods,
        lateralOffset: -1.05,
        leadFactor: Math.min(0.65, 0.2 + agg * 0.1),
        spreadAngleRad: -0.07,
      };
    }
  }

  if (!dualSecond) {
    const archBurst =
      state.archetype.id === 'ryusenika'
        ? 0.55
        : state.archetype.id === 'ansant'
          ? 0.44
          : 0.34;
    const burstChance = isSandboxDualFocus
      ? 0.9
      : Math.max(0.18, Math.min(0.85, archBurst + (agg - 1) * 0.1));
    if (Math.random() < burstChance && ain <= 4.5) {
      const burstElem: ElementId =
        state.archetype.id === 'ryusenika'
          ? elem === 'light'
            ? 'dark'
            : elem === 'dark'
              ? 'light'
              : 'lightning'
          : state.archetype.id === 'ansant'
            ? 'fire'
            : elem;
      const burstAin = agg >= 2 ? 2.5 : 2.0;
      const burstMods: ModifierFlags = { ...DEFAULT_MODIFIERS, legtha: Math.random() < 0.35 + agg * 0.1 };
      const burstLoad = calcIntrinsicLoadF(burstElem, 'attack', burstMods, 1);
      const burstCost = calcCost(burstAin, burstLoad.f);
      if (enemy.mana >= firstCost + burstCost) {
        followUpBurst = {
          element: burstElem,
          ain: burstAin,
          modifiers: burstMods,
          lateralOffset: -0.4,
          leadFactor: Math.max(0.3, leadFactor * 0.55),
          spreadAngleRad: -0.06,
        };
      }
    }
  }

  const baseTelegraph = dualSecond
    ? 0.54
    : ain >= 6.0
      ? 0.64
      : ain >= 4.0
        ? 0.46
        : 0.34;
  const telegraphTime = Math.max(0.24, baseTelegraph * strength.telegraphMult);
  const baseIncantation = buildIncantation(elem, ain, 'attack', mods);
  const incantation = dualSecond
    ? `【同時二連】 ${baseIncantation} ＋ ${buildIncantation(dualSecond.element, dualSecond.ain, 'attack', dualSecond.modifiers)}`
    : followUpBurst
      ? `【2連射】 ${baseIncantation}`
      : baseIncantation;

  state.enemyTelegraph = {
    element: elem,
    ain,
    kind: 'attack',
    modifiers: mods,
    barrierFra: 1,
    incantation,
    remainingSec: telegraphTime,
    totalSec: telegraphTime,
    leadFactor,
    dualSecond,
    followUpBurst,
  };

  enemy.targetX = (Math.random() - 0.5) * 6.5;
  const baseCooldown = isSandboxDualFocus
    ? 0.9
    : state.archetype.id === 'ryusenika'
      ? 0.76
      : state.archetype.id === 'ansant'
        ? 0.88
        : 1.08;
  state.enemyDecisionCooldown = baseCooldown * strength.aiCooldownMult;
}

/** Advance simulation by dt seconds (clamped to <= 0.05s) */
export function stepBattleSimulation(state: BattleState, rawDt: number): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);

  // Decay camera trauma and flashes even during hitstop
  state.cameraTrauma = Math.max(0, state.cameraTrauma - dt * 1.45);
  state.player.hitFlash = Math.max(0, state.player.hitFlash - dt * 4.5);
  state.player.castPulse = Math.max(0, state.player.castPulse - dt * 3.0);
  for (const e of state.enemies) {
    e.hitFlash = Math.max(0, e.hitFlash - dt * 4.5);
    e.castPulse = Math.max(0, e.castPulse - dt * 3.0);
    if (e.hp <= 0) {
      e.koProgress = Math.min(1, e.koProgress + dt * 2.2);
    }
  }

  if (state.feedbackToast) {
    state.feedbackToast.remaining -= dt;
    if (state.feedbackToast.remaining <= 0) state.feedbackToast = null;
  }

  if (state.phase === 'victory' || state.phase === 'defeat') {
    if (state.player.hp <= 0) state.player.koProgress = Math.min(1, state.player.koProgress + dt * 2.2);
    return;
  }

  if (state.phase !== 'playing') return;

  // Hitstop freeze
  if (state.hitstopSec > 0) {
    state.hitstopSec = Math.max(0, state.hitstopSec - dt);
    return;
  }

  state.stats.elapsedSec += dt;

  // Regenerate mana & tick recast timers
  const allCombatants: Combatant[] = [state.player, ...state.enemies];
  for (const c of allCombatants) {
    if (c.hp <= 0) continue;
    if (state.mode === 'sandbox' && state.sandbox.infiniteMana) {
      c.mana = c.maxMana;
    } else {
      c.mana = Math.min(c.maxMana, c.mana + c.manaRegen * dt);
    }
    c.recastTimer = Math.max(0, c.recastTimer - dt);
  }

  // Player WASD movement + velocity tracking for predictive lead aim
  const moveRadius = getArenaMoveRadius(state.arenaId);
  const playerSpeed = isWideArena(state.arenaId) ? WOODLAND_PLAYER_SPEED : PLAYER_MOVE_SPEED;
  const prevPx = state.player.pos.x;
  const prevPz = state.player.pos.z;
  const mx = state.playerMove.x;
  const mz = state.playerMove.z;
  const mLen = Math.hypot(mx, mz);
  if (mLen > 0.01 && state.player.hp > 0) {
    const nx = mx / mLen;
    const nz = mz / mLen;
    state.player.pos.x += nx * playerSpeed * dt;
    state.player.pos.z += nz * playerSpeed * dt;

    const rad = Math.hypot(state.player.pos.x, state.player.pos.z);
    if (rad > moveRadius) {
      state.player.pos.x = (state.player.pos.x / rad) * moveRadius;
      state.player.pos.z = (state.player.pos.z / rad) * moveRadius;
    }

    const slid = resolveActorObstacles(state.arenaId, state.player.pos.x, state.player.pos.z, 0.72);
    state.player.pos.x = slid.x;
    state.player.pos.z = slid.z;

    // Soft separation from living enemies
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      const sepX = state.player.pos.x - e.pos.x;
      const sepZ = state.player.pos.z - e.pos.z;
      const sepDist = Math.hypot(sepX, sepZ);
      const minSep = 2.6;
      if (sepDist > 0.001 && sepDist < minSep) {
        state.player.pos.x = e.pos.x + (sepX / sepDist) * minSep;
        state.player.pos.z = e.pos.z + (sepZ / sepDist) * minSep;
      }
    }
  }

  if (dt > 1e-4) {
    const instVx = (state.player.pos.x - prevPx) / dt;
    const instVz = (state.player.pos.z - prevPz) / dt;
    const vAlpha = 1 - Math.exp(-14 * dt);
    state.playerVel.x += (instVx - state.playerVel.x) * vAlpha;
    state.playerVel.z += (instVz - state.playerVel.z) * vAlpha;
  }

  // Duel / Sandbox single enemy subtle strafe + obstacle avoidance
  if (!isMultiEnemyMode(state.mode)) {
    state.enemy.pos.x += (state.enemy.targetX - state.enemy.pos.x) * (1 - Math.exp(-2.8 * dt));
    const enemySlid = resolveActorObstacles(state.arenaId, state.enemy.pos.x, state.enemy.pos.z, 0.72);
    state.enemy.pos.x = enemySlid.x;
    state.enemy.pos.z = enemySlid.z;
    state.enemy.pos.y = getTerrainHeight(state.arenaId, state.enemy.pos.x, state.enemy.pos.z);
  }

  // Adventure Mode dynamic spawn / far-enemy despawn & loot orb pickup
  if (state.mode === 'adventure') {
    updateAdventureSpawningAndDespawn(state, dt);
    updateAdventureLootDrops(state, dt);
  }

  // Update 3D terrain elevation for player
  state.player.pos.y = getTerrainHeight(state.arenaId, state.player.pos.x, state.player.pos.z);

  // Update shields (prune enemy shields belonging to defeated units)
  for (let i = state.shields.length - 1; i >= 0; i--) {
    const s = state.shields[i];
    if (s.owner === 'enemy' && s.ownerUnitId !== undefined) {
      const ownerUnit = state.enemies.find((e) => e.id === s.ownerUnitId);
      if (!ownerUnit || ownerUnit.hp <= 0) {
        state.shields.splice(i, 1);
        continue;
      }
    }
    s.age += dt;
    if (s.deployDelay > 0) s.deployDelay = Math.max(0, s.deployDelay - dt);
    s.hitFlash = Math.max(0, s.hitFlash - dt * 4.0);
  }

  // Update timed unbreakable barriers
  for (const side of ['player', 'enemy'] as const) {
    const b = state.barriers[side];
    if (!b) continue;
    if (b.deployDelay > 0) {
      b.deployDelay = Math.max(0, b.deployDelay - dt);
    } else {
      b.remainingSec -= dt;
    }
    b.hitFlash = Math.max(0, b.hitFlash - dt * 4.0);
    if (b.remainingSec <= 0) {
      state.barriers[side] = null;
    }
  }

  // Step Enemy AI (moves skirmish squad & fires spells)
  stepEnemyAI(state, dt);

  // Refresh 360° Line-of-Sight visibility & focus target after movement
  refreshEnemyVisibilityAndFocus(state);

  // Move projectiles in 3D
  for (const p of state.projectiles) {
    p.age += dt;
    if (p.homing) {
      const target =
        p.owner === 'player'
          ? state.enemies.find((e) => e.id === p.targetEnemyId && e.hp > 0) ??
            state.enemies.find((e) => e.hp > 0) ??
            state.enemy
          : state.player;
      const dx = target.pos.x - p.pos.x;
      const dz = target.pos.z - p.pos.z;
      const len = Math.hypot(dx, dz) || 1;
      const desiredVx = (dx / len) * p.speed;
      const desiredVz = (dz / len) * p.speed;
      const turn = 1 - Math.exp(-6.5 * dt);
      p.vel.x += (desiredVx - p.vel.x) * turn;
      p.vel.z += (desiredVz - p.vel.z) * turn;
      const desiredY = target.pos.y + 1.85;
      p.vel.y = (desiredY - p.pos.y) * 2.5;
    }
    p.pos.x += p.vel.x * dt;
    p.pos.y += p.vel.y * dt;
    p.pos.z += p.vel.z * dt;
    const groundY = getTerrainHeight(state.arenaId, p.pos.x, p.pos.z);
    if (p.pos.y < groundY + 0.85) {
      p.pos.y = groundY + 0.85;
    }
  }

  // 1. Midair Projectile vs Projectile Collisions
  const removedIds = new Set<number>();
  for (let i = 0; i < state.projectiles.length; i++) {
    const a = state.projectiles[i];
    if (removedIds.has(a.id)) continue;
    for (let j = i + 1; j < state.projectiles.length; j++) {
      const b = state.projectiles[j];
      if (removedIds.has(b.id) || a.owner === b.owner) continue;
      const dx = a.pos.x - b.pos.x;
      const dz = a.pos.z - b.pos.z;
      const hitDist = a.radius + b.radius + 0.65;
      if (dx * dx + dz * dz <= hitDist * hitDist) {
        const outcome = resolveSpellCollision(a.element, a.energy, b.element, b.energy);
        const midPos: Vec3 = {
          x: (a.pos.x + b.pos.x) * 0.5,
          y: (a.pos.y + b.pos.y) * 0.5,
          z: (a.pos.z + b.pos.z) * 0.5,
        };

        state.pendingVfx.push({
          type: 'clash',
          pos: midPos,
          element: outcome.winner === 'b' ? b.element : a.element,
          secondaryElement: outcome.winner === 'b' ? a.element : b.element,
          intensity: Math.min(2.4, 0.8 + Math.max(a.energy, b.energy) * 0.08),
          label: outcome.ruleLabel,
        });

        state.hitstopSec = Math.max(state.hitstopSec, 0.04);
        state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.35);

        if (outcome.winner === 'tie') {
          removedIds.add(a.id);
          removedIds.add(b.id);
          pushLog(state, 'system', outcome.ruleLabel, '空中完全相殺 (0.0 R)', '#94a3b8');
          setToast(state, `${outcome.ruleLabel} — 空中完全相殺！`, 'clash', 1.4);
          break;
        } else if (outcome.winner === 'a') {
          a.energy = outcome.remainingEnergy;
          a.radius = Math.max(0.24, 0.25 + Math.sqrt(Math.max(0.1, a.energy)) * 0.14);
          removedIds.add(b.id);
          if (a.owner === 'player') state.stats.clashesWon += 1;
          pushLog(
            state,
            a.owner,
            outcome.ruleLabel,
            `${ELEMENT_BY_ID[a.element].name}貫通 残${outcome.remainingEnergy.toFixed(1)}R`,
            ELEMENT_BY_ID[a.element].colorHex,
          );
        } else {
          b.energy = outcome.remainingEnergy;
          b.radius = Math.max(0.24, 0.25 + Math.sqrt(Math.max(0.1, b.energy)) * 0.14);
          removedIds.add(a.id);
          if (b.owner === 'player') state.stats.clashesWon += 1;
          pushLog(
            state,
            b.owner,
            outcome.ruleLabel,
            `${ELEMENT_BY_ID[b.element].name}貫通 残${outcome.remainingEnergy.toFixed(1)}R`,
            ELEMENT_BY_ID[b.element].colorHex,
          );
          break;
        }
      }
    }
  }

  // 2. Projectile vs Arena Obstacles, Shields, Barriers, and Combatants
  const projBound = getArenaProjectileBounds(state.arenaId);
  for (const p of state.projectiles) {
    if (removedIds.has(p.id)) continue;

    if (Math.hypot(p.pos.x, p.pos.z) > projBound) {
      removedIds.add(p.id);
      continue;
    }

    // 2.0. Check Solid Arena Cover Obstacles (pillars / bastions / buildings / walls / tree trunks)
    const hitObs = checkProjectileObstacleHit(state.arenaId, p.pos, p.radius);
    if (hitObs) {
      removedIds.add(p.id);
      state.pendingVfx.push({
        type: 'obstacle_hit',
        pos: { ...p.pos },
        element: p.element,
        intensity: Math.min(1.8, 0.7 + p.energy * 0.06),
        label: hitObs.style === 'tree' ? '樹木命中' : hitObs.style === 'building' || hitObs.style === 'tower' ? '建物命中' : '遮蔽物命中',
      });
      state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.1);
      if (!isMultiEnemyMode(state.mode)) {
        pushLog(state, 'system', p.incantation, '障害物に命中・消散', '#94a3b8');
      }
      continue;
    }

    const defenderSide: Side = p.owner === 'player' ? 'enemy' : 'player';
    const attacker: Combatant =
      p.owner === 'player'
        ? state.player
        : state.enemies.find((e) => e.id === p.sourceEnemyId) ?? state.enemy;

    const candidateDefenders: Array<{ unit: Combatant; unitId?: number }> =
      defenderSide === 'player'
        ? [{ unit: state.player }]
        : state.enemies
            .filter((e) => e.hp > 0)
            .map((e) => ({ unit: e, unitId: e.id }));

    for (const { unit: defender, unitId } of candidateDefenders) {
      if (removedIds.has(p.id)) break;

      const relX = p.pos.x - defender.pos.x;
      const relZ = p.pos.z - defender.pos.z;
      const distToDefender = Math.hypot(relX, relZ);

      // Quick radial early-out (shields sit within ~5m of defender)
      if (distToDefender > SHIELD_OFFSET_Z + 3.2) continue;

      // Shield facing direction: toward attacker (or toward incoming spell in multi-enemy mode for player)
      const faceRefX =
        defenderSide === 'player' && isMultiEnemyMode(state.mode)
          ? state.enemy.pos.x - defender.pos.x
          : attacker.pos.x - defender.pos.x;
      const faceRefZ =
        defenderSide === 'player' && isMultiEnemyMode(state.mode)
          ? state.enemy.pos.z - defender.pos.z
          : attacker.pos.z - defender.pos.z;
      const flen = Math.hypot(faceRefX, faceRefZ) || 1;
      const fwdX = faceRefX / flen;
      const fwdZ = faceRefZ / flen;
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const alongFwd = relX * fwdX + relZ * fwdZ;
      const alongRight = relX * rightX + relZ * rightZ;

      // In multi-enemy modes, player's persistent shields protect a generous radius around player
      const reachedShield =
        defenderSide === 'player' && isMultiEnemyMode(state.mode)
          ? distToDefender >= SHIELD_OFFSET_Z - 1.3 && distToDefender <= SHIELD_OFFSET_Z + 1.4
          : alongFwd >= SHIELD_OFFSET_Z - 1.1 &&
            alongFwd <= SHIELD_OFFSET_Z + 1.4 &&
            Math.abs(alongRight) <= 2.35 + p.radius;

      if (reachedShield) {
        const activeShields = state.shields.filter(
          (s) =>
            s.owner === defenderSide &&
            s.deployDelay <= 0 &&
            (defenderSide === 'player' || s.ownerUnitId === undefined || s.ownerUnitId === unitId),
        );
        for (const sh of activeShields) {
          if (removedIds.has(p.id)) break;
          const outcome = resolveSpellCollision(sh.element, sh.energy, p.element, p.energy);
          const hitPos: Vec3 = { x: p.pos.x, y: p.pos.y, z: p.pos.z };

          if (outcome.winner === 'a') {
            sh.energy = outcome.remainingEnergy;
            sh.hitFlash = 1.0;
            removedIds.add(p.id);
            if (defenderSide === 'player') state.stats.clashesWon += 1;

            state.pendingVfx.push({
              type: 'shield_hit',
              pos: hitPos,
              element: sh.element,
              secondaryElement: p.element,
              intensity: 1.2,
              label: `${outcome.ruleLabel} (盾残 ${sh.energy.toFixed(1)}R)`,
            });
            state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.18);
            pushLog(
              state,
              defenderSide,
              sh.incantation,
              `${outcome.ruleLabel} 盾残${sh.energy.toFixed(1)}R`,
              ELEMENT_BY_ID[sh.element].colorHex,
            );
            break;
          } else if (outcome.winner === 'tie') {
            const sIdx = state.shields.indexOf(sh);
            if (sIdx >= 0) state.shields.splice(sIdx, 1);
            removedIds.add(p.id);
            state.pendingVfx.push({
              type: 'shield_break',
              pos: hitPos,
              element: sh.element,
              secondaryElement: p.element,
              intensity: 1.4,
              label: '防壁相殺',
            });
            state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.24);
            break;
          } else {
            const sIdx = state.shields.indexOf(sh);
            if (sIdx >= 0) state.shields.splice(sIdx, 1);
            p.energy = outcome.remainingEnergy;
            p.radius = Math.max(0.24, 0.25 + Math.sqrt(Math.max(0.1, p.energy)) * 0.14);
            if (sh.emes) p.penetrationGdsDeg += MODIFIER_SPECS.emes.gdsDeg;

            state.pendingVfx.push({
              type: 'shield_break',
              pos: hitPos,
              element: p.element,
              secondaryElement: sh.element,
              intensity: 1.5,
              label: sh.emes ? '防壁貫通(Emes減衰)' : '防壁破壊',
            });
            state.hitstopSec = Math.max(state.hitstopSec, 0.03);
            state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.26);
          }
        }
      }

      if (removedIds.has(p.id)) break;

      // 2b. Timed Unbreakable Barrier
      const barrier =
        defenderSide === 'player'
          ? state.barriers.player
          : !isMultiEnemyMode(state.mode)
            ? state.barriers.enemy
            : null;
      const reachedBarrier = distToDefender <= BARRIER_RADIUS + p.radius;

      if (barrier && barrier.deployDelay <= 0 && reachedBarrier) {
        const outcome = resolveSpellCollision(barrier.element, barrier.energy, p.element, p.energy);
        barrier.hitFlash = 1.0;
        const hitPos: Vec3 = { x: p.pos.x, y: p.pos.y, z: p.pos.z };

        if (outcome.winner === 'a' || outcome.winner === 'tie') {
          removedIds.add(p.id);
          if (defenderSide === 'player') state.stats.clashesWon += 1;
          state.pendingVfx.push({
            type: 'barrier_filter',
            pos: hitPos,
            element: barrier.element,
            secondaryElement: p.element,
            intensity: 1.15,
            label: '結界完封',
          });
          pushLog(
            state,
            defenderSide,
            barrier.incantation,
            `結界完封 (${outcome.ruleLabel})`,
            ELEMENT_BY_ID[barrier.element].colorHex,
          );
          break;
        } else {
          p.energy = outcome.remainingEnergy;
          if (barrier.emes) p.penetrationGdsDeg += MODIFIER_SPECS.emes.gdsDeg;
          state.pendingVfx.push({
            type: 'barrier_filter',
            pos: hitPos,
            element: p.element,
            secondaryElement: barrier.element,
            intensity: 1.25,
            label: `結界減算 → 残${p.energy.toFixed(1)}R`,
          });
        }
      }

      // 2c. Body Impact
      const reachedBody = distToDefender <= 0.98 + p.radius;
      if (reachedBody) {
        removedIds.add(p.id);
        const gsDeg = Math.max(-15, Math.min(20, (attacker.pos.y - defender.pos.y) * 8));
        const phaseRad = calcDamagePhaseRad({
          gapDeg: attacker.gapDeg,
          attackerHp: attacker.hp,
          attackerMaxHp: attacker.maxHp,
          gasDeg: p.gasDeg,
          gdpDeg: defender.gdpDeg,
          gdsDeg: p.penetrationGdsDeg,
          gsDeg,
        });
        const { damageRem } = invertEnergy(p.energy, p.loadF, phaseRad, state.spatialN, p.casterH);
        const dmg = Math.max(0.1, damageRem * p.casterH);

        const minHp = state.mode === 'sandbox' && state.sandbox.immortal ? 1.0 : 0;
        const wasAlive = defender.hp > 0;
        defender.hp = Math.max(minHp, defender.hp - dmg);
        defender.hitFlash = 1.0;

        if (defenderSide === 'enemy') {
          state.stats.damageDealt += dmg;
        } else {
          state.stats.damageTaken += dmg;
        }

        const phaseDeg = Math.round((phaseRad * 180) / Math.PI);
        state.pendingVfx.push({
          type: 'body_hit',
          pos: { x: defender.pos.x, y: defender.pos.y + 1.75, z: defender.pos.z },
          element: p.element,
          intensity: Math.min(2.5, 0.7 + dmg * 0.03),
          label: `-${dmg.toFixed(1)} T (G=${phaseDeg}°)`,
        });

        if (dmg >= 15) {
          state.hitstopSec = Math.max(state.hitstopSec, p.isAoE ? 0.025 : 0.055);
          state.cameraTrauma = Math.min(1, state.cameraTrauma + (p.isAoE ? 0.28 : 0.55));
        } else {
          state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.18);
        }

        pushLog(
          state,
          p.owner,
          p.incantation,
          `${defenderSide === 'enemy' && isMultiEnemyMode(state.mode) ? `${defender.name}へ` : ''}命中 -${dmg.toFixed(1)}T (位相G=${phaseDeg}°)`,
          ELEMENT_BY_ID[p.element].colorHex,
        );

        if (wasAlive && defender.hp <= 0) {
          if (defenderSide === 'enemy' && state.mode === 'adventure') {
            const defeatedUnit = state.enemies.find((e) => e.id === unitId);
            if (defeatedUnit && !defeatedUnit.defeatedHandled) {
              defeatedUnit.defeatedHandled = true;
              defeatedUnit.telegraph = null;
              maybeDropAdventureLoot(state, defeatedUnit.pos);
              state.enemyDefeatedCount += 1;
              setToast(state, `${defender.name} 撃破 (累計 ${state.enemyDefeatedCount}体)`, 'info', 1.15);
            }
          } else if (defenderSide === 'enemy' && state.mode === 'skirmish') {
            const defeatedUnit = state.enemies.find((e) => e.id === unitId);
            if (defeatedUnit) defeatedUnit.telegraph = null;
            const remaining = state.enemies.filter((e) => e.hp > 0).length;
            state.enemyDefeatedCount = state.enemyTotalCount - remaining;
            if (remaining === 0) {
              state.endDelaySec = 0.55;
              setToast(state, '全敵撃破！ 森林古都を制圧しました！', 'clash', 2.2);
            } else {
              setToast(state, `${defender.name} 撃破 — 残り ${remaining} 体`, 'info', 1.25);
            }
          } else {
            state.endDelaySec = 0.45;
          }
        }
        break;
      }
    }
  }

  if (removedIds.size > 0) {
    state.projectiles = state.projectiles.filter((p) => !removedIds.has(p.id));
  }

  // Re-sync visibility & focus after potential KOs
  refreshEnemyVisibilityAndFocus(state);

  // Check Victory / Defeat transition (Adventure mode never ends on victory)
  const allEnemiesDefeated = state.mode !== 'adventure' && state.enemies.every((e) => e.hp <= 0);
  if (state.player.hp <= 0 || allEnemiesDefeated) {
    if (state.player.hp <= 0) state.player.koProgress = Math.min(1, state.player.koProgress + dt * 2.2);
    state.endDelaySec -= dt;
    if (state.endDelaySec <= 0) {
      state.phase = allEnemiesDefeated ? 'victory' : 'defeat';
    }
  }
}

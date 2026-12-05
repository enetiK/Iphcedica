export type ArenaId = 'sanctuary' | 'pillars' | 'terraces' | 'woodland' | 'wilderness';

export type ObstacleStyle = 'pillar' | 'bastion' | 'building' | 'tower' | 'wall' | 'tree';

export interface ArenaObstacle {
  id: string;
  x: number;
  z: number;
  /** Cylinder radius (used when shape is omitted or 'cylinder') */
  radius: number;
  /** Optional AABB half-width along X and half-depth along Z (used when shape === 'box') */
  shape?: 'cylinder' | 'box';
  halfW?: number;
  halfD?: number;
  height: number;
  baseY: number;
  style: ObstacleStyle;
  /** Optional roof / timber variant index for buildings & trees */
  variant?: number;
}

export interface ArenaSpec {
  id: ArenaId;
  name: string;
  shortName: string;
  tag: string;
  description: string;
  hasObstacles: boolean;
  hasElevation: boolean;
  moveRadius: number;
  projectileBounds: number;
  isLargeOpen: boolean;
}

export const ARENA_SPECS: readonly ArenaSpec[] = [
  {
    id: 'sanctuary',
    name: '星盤聖域',
    shortName: '星盤聖域',
    tag: '平地・遮蔽なし',
    description: '障害物のない完全平面の星盤決闘場。純粋な術式詠唱と相殺速度が勝敗を決する。',
    hasObstacles: false,
    hasElevation: false,
    moveRadius: 15.6,
    projectileBounds: 22.0,
    isLargeOpen: false,
  },
  {
    id: 'pillars',
    name: '列柱の廃墟',
    shortName: '列柱の廃墟',
    tag: '遮蔽柱 × 6',
    description: '6本の玄武岩列柱が立つ古代遺跡。直線攻撃を柱で防ぎつつ追尾(Maias)で回り込む戦術場。',
    hasObstacles: true,
    hasElevation: false,
    moveRadius: 15.6,
    projectileBounds: 22.0,
    isLargeOpen: false,
  },
  {
    id: 'terraces',
    name: '段丘の古戦場',
    shortName: '段丘の古戦場',
    tag: '高低差 + 胸壁 × 4',
    description: '中央高台(+2.4m)と両翼の低地・胸壁が交錯する立体戦場。高所からの攻撃はダメージ位相(Gs)が上昇する。',
    hasObstacles: true,
    hasElevation: true,
    moveRadius: 15.6,
    projectileBounds: 22.0,
    isLargeOpen: false,
  },
  {
    id: 'woodland',
    name: '森林と古都の広域戦場',
    shortName: '森林の古都',
    tag: '広域・建物+森林',
    description: '石造建築・物見櫓・深い森林が広がる広大な戦場。遮蔽物を回り込み視界(360°)を広げて敵全体攻撃[B]を叩き込め。',
    hasObstacles: true,
    hasElevation: true,
    moveRadius: 42.0,
    projectileBounds: 56.0,
    isLargeOpen: true,
  },
  {
    id: 'wilderness',
    name: '果てなき魔導荒野・大森林',
    shortName: '魔導荒野(10倍)',
    tag: '超広域・霧+冒険',
    description: '森林古都の約10倍の面積（半径135m）を持つ霧深い大森林と遺跡群。遠景が霞む広野を駆け、際限なく現れる敵と戦い抜け。',
    hasObstacles: true,
    hasElevation: true,
    moveRadius: 135.0,
    projectileBounds: 165.0,
    isLargeOpen: true,
  },
] as const;

export const ARENA_BY_ID: Record<ArenaId, ArenaSpec> = Object.fromEntries(
  ARENA_SPECS.map((a) => [a.id, a]),
) as Record<ArenaId, ArenaSpec>;

export function getArenaMoveRadius(arenaId: ArenaId): number {
  return ARENA_BY_ID[arenaId].moveRadius;
}

export function getArenaProjectileBounds(arenaId: ArenaId): number {
  return ARENA_BY_ID[arenaId].projectileBounds;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Continuous 3D terrain elevation y(x, z) for any arena.
 * Shared identically by gameplay physics, 360° LOS checks, and Three.js terrain mesh generation.
 */
export function getTerrainHeight(arenaId: ArenaId, x: number, z: number): number {
  if (arenaId === 'wilderness') {
    const r = Math.hypot(x, z);
    const courtyardBlend = smoothstep(10.0, 22.0, r);
    const macroHills =
      (Math.sin(x * 0.032 + 0.4) * Math.cos(z * 0.032 - 0.25) * 2.1 +
        Math.sin((x - z) * 0.024 + 1.1) * 1.15 +
        Math.cos((x + z) * 0.058) * 0.55) *
      courtyardBlend;
    const northRidge = 2.4 * (1 - smoothstep(12.0, 34.0, Math.hypot(x, z + 68)));
    const westRise = 1.9 * (1 - smoothstep(10.0, 28.0, Math.hypot(x + 64, z - 16)));
    const eastRise = 1.8 * (1 - smoothstep(10.0, 28.0, Math.hypot(x - 66, z + 20)));
    return 0.22 * (1 - courtyardBlend) + macroHills + northRidge + westRise + eastRise;
  }

  if (arenaId === 'woodland') {
    const r = Math.hypot(x, z);
    // Keep central cobblestone courtyard relatively level around y = 0.25m
    const courtyardBlend = smoothstep(7.5, 16.5, r);
    // Gentle rolling meadow & woodland undulation
    const hills =
      (Math.sin(x * 0.085 + 0.5) * Math.cos(z * 0.085 - 0.3) * 0.72 +
        Math.sin((x + z) * 0.055) * 0.42) *
      courtyardBlend;
    // Slight northern watchtower knoll (+1.35m around (0, -26))
    const northKnoll = 1.35 * (1 - smoothstep(5.0, 14.5, Math.hypot(x, z + 26)));
    // Slight western woodland rise (+0.95m around (-24, 6))
    const westKnoll = 0.95 * (1 - smoothstep(4.5, 13.0, Math.hypot(x + 24, z - 6)));
    return 0.22 * (1 - courtyardBlend) + hills + northKnoll + westKnoll;
  }

  if (arenaId !== 'terraces') return 0;

  const r = Math.hypot(x, z);

  // Central Citadel Plateau (+2.4m within r <= 4.4, smooth ramp out to r = 7.8)
  const centerPlateau = 2.4 * (1 - smoothstep(4.2, 7.8, r));

  // North & South starting overlook terraces (+1.25m near z = ±11.5)
  const northRidge = 1.25 * (1 - smoothstep(2.8, 6.2, Math.hypot(x * 0.65, z + 11.5)));
  const southRidge = 1.25 * (1 - smoothstep(2.8, 6.2, Math.hypot(x * 0.65, z - 11.5)));

  // Sunken flanking trenches along east/west outer arcs (-0.65m around |x| >= 9, |z| <= 7)
  const sideDip =
    -0.65 *
    smoothstep(6.2, 10.0, Math.abs(x)) *
    (1 - smoothstep(4.5, 9.0, Math.abs(z)));

  return centerPlateau + northRidge + southRidge + sideDip;
}

const PILLAR_OBSTACLES: readonly ArenaObstacle[] = [
  { id: 'p-w-mid', x: -5.2, z: 0.0, radius: 1.05, height: 5.4, baseY: 0, style: 'pillar' },
  { id: 'p-e-mid', x: 5.2, z: 0.0, radius: 1.05, height: 5.4, baseY: 0, style: 'pillar' },
  { id: 'p-nw', x: -6.4, z: -5.8, radius: 0.95, height: 4.8, baseY: 0, style: 'pillar' },
  { id: 'p-ne', x: 6.4, z: -5.8, radius: 0.95, height: 4.8, baseY: 0, style: 'pillar' },
  { id: 'p-sw', x: -6.4, z: 5.8, radius: 0.95, height: 4.8, baseY: 0, style: 'pillar' },
  { id: 'p-se', x: 6.4, z: 5.8, radius: 0.95, height: 4.8, baseY: 0, style: 'pillar' },
];

const TERRACE_OBSTACLES: readonly ArenaObstacle[] = [
  {
    id: 't-nw',
    x: -5.6,
    z: -4.4,
    radius: 1.1,
    height: 2.35,
    baseY: getTerrainHeight('terraces', -5.6, -4.4),
    style: 'bastion',
  },
  {
    id: 't-ne',
    x: 5.6,
    z: -4.4,
    radius: 1.1,
    height: 2.35,
    baseY: getTerrainHeight('terraces', 5.6, -4.4),
    style: 'bastion',
  },
  {
    id: 't-sw',
    x: -5.6,
    z: 4.4,
    radius: 1.1,
    height: 2.35,
    baseY: getTerrainHeight('terraces', -5.6, 4.4),
    style: 'bastion',
  },
  {
    id: 't-se',
    x: 5.6,
    z: 4.4,
    radius: 1.1,
    height: 2.35,
    baseY: getTerrainHeight('terraces', 5.6, 4.4),
    style: 'bastion',
  },
];

function makeBoxObstacle(
  id: string,
  x: number,
  z: number,
  halfW: number,
  halfD: number,
  height: number,
  style: 'building' | 'tower' | 'wall',
  variant = 0,
): ArenaObstacle {
  return {
    id,
    x,
    z,
    radius: Math.hypot(halfW, halfD),
    shape: 'box',
    halfW,
    halfD,
    height,
    baseY: getTerrainHeight('woodland', x, z),
    style,
    variant,
  };
}

function makeTreeObstacle(
  id: string,
  x: number,
  z: number,
  trunkRadius: number,
  height: number,
  variant = 0,
): ArenaObstacle {
  return {
    id,
    x,
    z,
    radius: trunkRadius,
    shape: 'cylinder',
    height,
    baseY: getTerrainHeight('woodland', x, z),
    style: 'tree',
    variant,
  };
}

/**
 * Wide Woodland & Ruined Village Battlefield (playable radius 42m):
 * - Central open crossroads plaza around (0, 0) where player begins (0, 11.5)
 * - 7 stone cottages / guild halls + 1 northern stone watchtower + 4 courtyard walls
 * - 26 sturdy woodland trees forming tactical forest groves & sightline corridors
 */
const WOODLAND_OBSTACLES: readonly ArenaObstacle[] = [
  // --- Buildings & Fortified Structures ---
  // North Watchtower overlooking the plaza
  makeBoxObstacle('w-tower-n', 0, -25.5, 2.8, 2.8, 8.6, 'tower', 0),
  // Northwest Guild House
  makeBoxObstacle('w-bld-nw', -14.5, -13.5, 3.8, 2.8, 5.4, 'building', 0),
  // Northeast Timber Cottage
  makeBoxObstacle('w-bld-ne', 15.0, -12.0, 3.2, 2.6, 4.8, 'building', 1),
  // West Village Manor
  makeBoxObstacle('w-bld-w', -21.0, 5.5, 3.0, 4.0, 5.2, 'building', 2),
  // East Granary / Lodge
  makeBoxObstacle('w-bld-e', 20.5, 6.5, 3.4, 2.7, 5.0, 'building', 1),
  // Southwest Chapel Ruin
  makeBoxObstacle('w-bld-sw', -14.0, 22.0, 3.3, 2.6, 4.7, 'building', 0),
  // Southeast Guardhouse
  makeBoxObstacle('w-bld-se', 14.5, 23.0, 3.0, 2.5, 4.6, 'building', 2),
  // Deep North-East Forest Cabin
  makeBoxObstacle('w-bld-nne', 24.5, -23.5, 2.8, 2.4, 4.5, 'building', 1),

  // Low/Mid Stone Courtyard Walls (solid cover + LOS occlusion around plaza avenues)
  makeBoxObstacle('w-wall-nw', -7.2, -5.0, 2.6, 0.65, 2.5, 'wall', 0),
  makeBoxObstacle('w-wall-ne', 7.4, -4.5, 2.4, 0.65, 2.5, 'wall', 1),
  makeBoxObstacle('w-wall-w', -10.5, 11.0, 0.7, 2.7, 2.4, 'wall', 0),
  makeBoxObstacle('w-wall-e', 10.8, 10.5, 0.7, 2.7, 2.4, 'wall', 1),

  // --- Playable Forest Trees (Sturdy trunks block movement, projectiles & LOS) ---
  // Northwest Pine Grove
  makeTreeObstacle('w-tr-01', -26.5, -17.5, 0.85, 9.2, 0),
  makeTreeObstacle('w-tr-02', -22.5, -24.5, 0.9, 10.4, 1),
  makeTreeObstacle('w-tr-03', -11.0, -28.0, 0.8, 8.8, 2),
  makeTreeObstacle('w-tr-04', -30.0, -7.5, 0.92, 10.2, 0),
  makeTreeObstacle('w-tr-05', -18.0, -4.2, 0.78, 8.4, 1),

  // Northeast Timberland
  makeTreeObstacle('w-tr-06', 11.5, -27.5, 0.86, 9.8, 2),
  makeTreeObstacle('w-tr-07', 26.5, -11.5, 0.88, 9.6, 0),
  makeTreeObstacle('w-tr-08', 31.5, -2.5, 0.9, 10.5, 1),
  makeTreeObstacle('w-tr-09', 18.5, -2.2, 0.76, 8.2, 2),
  makeTreeObstacle('w-tr-10', 6.5, -17.2, 0.76, 8.6, 0),

  // Western Ancient Woods
  makeTreeObstacle('w-tr-11', -32.5, 5.5, 0.94, 10.6, 1),
  makeTreeObstacle('w-tr-12', -29.0, 16.5, 0.86, 9.4, 2),
  makeTreeObstacle('w-tr-13', -23.0, 26.0, 0.88, 9.8, 0),
  makeTreeObstacle('w-tr-14', -14.5, 4.0, 0.74, 8.0, 1),

  // Eastern Birch & Cedar Grove
  makeTreeObstacle('w-tr-15', 31.0, 12.5, 0.92, 10.1, 2),
  makeTreeObstacle('w-tr-16', 25.5, 22.5, 0.86, 9.5, 0),
  makeTreeObstacle('w-tr-17', 16.0, 14.8, 0.76, 8.4, 1),
  makeTreeObstacle('w-tr-18', 28.5, 2.5, 0.84, 9.1, 2),

  // Southern Woodland Edge (behind player start so 360° retreats have natural cover)
  makeTreeObstacle('w-tr-19', -7.5, 29.5, 0.86, 9.4, 0),
  makeTreeObstacle('w-tr-20', 2.5, 31.5, 0.9, 10.0, 1),
  makeTreeObstacle('w-tr-21', 12.0, 32.0, 0.84, 9.2, 2),
  makeTreeObstacle('w-tr-22', -20.5, 16.0, 0.78, 8.5, 0),
  makeTreeObstacle('w-tr-23', 6.5, 20.5, 0.75, 8.1, 1),
  makeTreeObstacle('w-tr-24', -6.2, 19.5, 0.75, 8.3, 2),
  makeTreeObstacle('w-tr-25', -6.5, -16.5, 0.76, 8.5, 1),
  makeTreeObstacle('w-tr-26', -4.2, -21.5, 0.72, 7.9, 0),
];

/**
 * Deterministic seeded procedural obstacles for the 10x-area Wilderness Adventure battlefield (radius 135m):
 * - Keeps central start plaza (r < 12.5m around player start (0, 11.5)) open
 * - Places cardinal ruin towers/buildings, stone walls, and ~104 sturdy forest trees across rings
 */
function buildWildernessObstacles(): readonly ArenaObstacle[] {
  const list: ArenaObstacle[] = [];
  let seed = 48271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const pushBox = (
    id: string,
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    height: number,
    style: ObstacleStyle,
    variant: number,
  ) => {
    list.push({
      id,
      x,
      z,
      radius: Math.max(halfW, halfD),
      shape: 'box',
      halfW,
      halfD,
      height,
      baseY: getTerrainHeight('wilderness', x, z),
      style,
      variant,
    });
  };

  const pushTree = (id: string, x: number, z: number, trunkRadius: number, height: number, variant: number) => {
    list.push({
      id,
      x,
      z,
      radius: trunkRadius,
      shape: 'cylinder',
      height,
      baseY: getTerrainHeight('wilderness', x, z),
      style: 'tree',
      variant,
    });
  };

  const landmarks: Array<[string, number, number, number, number, number, ObstacleStyle, number]> = [
    ['f-tower-n', 0, -34, 3.0, 3.0, 9.2, 'tower', 0],
    ['f-tower-far-n', -6, -78, 3.4, 3.4, 10.6, 'tower', 0],
    ['f-tower-e', 66, -14, 3.0, 3.0, 9.0, 'tower', 0],
    ['f-tower-w', -68, 18, 3.0, 3.0, 9.0, 'tower', 0],
    ['f-tower-s', 8, 76, 3.2, 3.2, 9.4, 'tower', 0],
    ['f-bld-nw1', -20, -18, 3.6, 2.8, 5.4, 'building', 0],
    ['f-bld-ne1', 21, -16, 3.2, 2.6, 4.9, 'building', 1],
    ['f-bld-sw1', -24, 26, 3.4, 2.8, 5.1, 'building', 2],
    ['f-bld-se1', 25, 24, 3.2, 2.5, 4.8, 'building', 1],
    ['f-bld-nw2', -56, -52, 3.8, 3.0, 5.5, 'building', 0],
    ['f-bld-ne2', 54, -56, 3.6, 2.8, 5.2, 'building', 2],
    ['f-bld-sw2', -52, 62, 3.5, 2.7, 5.0, 'building', 1],
    ['f-bld-se2', 58, 56, 3.4, 2.9, 5.3, 'building', 0],
    ['f-bld-far-w', -98, -18, 3.6, 2.8, 5.2, 'building', 2],
    ['f-bld-far-e', 96, 26, 3.5, 2.8, 5.0, 'building', 1],
    ['f-wall-n1', -11, -9, 2.8, 0.7, 2.6, 'wall', 0],
    ['f-wall-n2', 11.5, -8.5, 2.6, 0.7, 2.6, 'wall', 1],
    ['f-wall-w1', -38, -2, 0.75, 3.2, 2.7, 'wall', 0],
    ['f-wall-e1', 39, 4, 0.75, 3.2, 2.7, 'wall', 1],
    ['f-wall-s1', -16, 44, 3.2, 0.75, 2.5, 'wall', 0],
    ['f-wall-s2', 18, 46, 3.0, 0.75, 2.5, 'wall', 1],
  ];
  for (const lm of landmarks) {
    pushBox(...lm);
  }

  let treeIdx = 1;
  for (let attempt = 0; attempt < 420 && treeIdx <= 104; attempt++) {
    const r = 18 + Math.sqrt(rand()) * 110;
    const ang = rand() * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;

    if (Math.hypot(x, z - 11.5) < 12.5) continue;

    let tooClose = false;
    for (const obs of list) {
      const minGap = obs.style === 'tree' ? 6.2 : obs.radius + 4.8;
      if (Math.hypot(x - obs.x, z - obs.z) < minGap) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const trunkR = 0.76 + rand() * 0.24;
    const height = 8.2 + rand() * 3.2;
    const variant = treeIdx % 3;
    pushTree(`f-tr-${String(treeIdx).padStart(3, '0')}`, Number(x.toFixed(1)), Number(z.toFixed(1)), Number(trunkR.toFixed(2)), Number(height.toFixed(1)), variant);
    treeIdx++;
  }

  return list;
}

const WILDERNESS_OBSTACLES: readonly ArenaObstacle[] = buildWildernessObstacles();

export function getArenaObstacles(arenaId: ArenaId): readonly ArenaObstacle[] {
  if (arenaId === 'pillars') return PILLAR_OBSTACLES;
  if (arenaId === 'terraces') return TERRACE_OBSTACLES;
  if (arenaId === 'woodland') return WOODLAND_OBSTACLES;
  if (arenaId === 'wilderness') return WILDERNESS_OBSTACLES;
  return [];
}

/** Smoothly slide an actor out of solid obstacle cylinders and rectangular buildings */
export function resolveActorObstacles(
  arenaId: ArenaId,
  x: number,
  z: number,
  actorRadius = 0.72,
): { x: number; z: number } {
  const obstacles = getArenaObstacles(arenaId);
  let rx = x;
  let rz = z;
  for (const obs of obstacles) {
    if (obs.shape === 'box' && obs.halfW && obs.halfD) {
      const minX = obs.x - obs.halfW;
      const maxX = obs.x + obs.halfW;
      const minZ = obs.z - obs.halfD;
      const maxZ = obs.z + obs.halfD;

      const closestX = Math.max(minX, Math.min(maxX, rx));
      const closestZ = Math.max(minZ, Math.min(maxZ, rz));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < actorRadius * actorRadius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          rx = closestX + (dx / dist) * actorRadius;
          rz = closestZ + (dz / dist) * actorRadius;
        } else {
          // Center is inside AABB — push out along shallowest axis
          const penLeft = Math.abs(rx - minX);
          const penRight = Math.abs(maxX - rx);
          const penTop = Math.abs(rz - minZ);
          const penBot = Math.abs(maxZ - rz);
          const m = Math.min(penLeft, penRight, penTop, penBot);
          if (m === penLeft) rx = minX - actorRadius;
          else if (m === penRight) rx = maxX + actorRadius;
          else if (m === penTop) rz = minZ - actorRadius;
          else rz = maxZ + actorRadius;
        }
      }
      continue;
    }

    const dx = rx - obs.x;
    const dz = rz - obs.z;
    const dist = Math.hypot(dx, dz);
    const minDist = obs.radius + actorRadius;
    if (dist < minDist) {
      if (dist > 1e-4) {
        rx = obs.x + (dx / dist) * minDist;
        rz = obs.z + (dz / dist) * minDist;
      } else {
        rx = obs.x + minDist;
      }
    }
  }
  return { x: rx, z: rz };
}

/** Check true 3D collision between a flying projectile and arena cover obstacles (cylinders & buildings) */
export function checkProjectileObstacleHit(
  arenaId: ArenaId,
  pos: { x: number; y: number; z: number },
  projRadius: number,
): ArenaObstacle | null {
  const obstacles = getArenaObstacles(arenaId);
  const pad = projRadius * 0.75;
  for (const obs of obstacles) {
    const topY = obs.baseY + obs.height + projRadius * 0.4;
    if (pos.y > topY) continue;

    if (obs.shape === 'box' && obs.halfW && obs.halfD) {
      const closestX = Math.max(obs.x - obs.halfW, Math.min(obs.x + obs.halfW, pos.x));
      const closestZ = Math.max(obs.z - obs.halfD, Math.min(obs.z + obs.halfD, pos.z));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      if (dx * dx + dz * dz <= pad * pad) {
        return obs;
      }
      continue;
    }

    const dx = pos.x - obs.x;
    const dz = pos.z - obs.z;
    const hitR = obs.radius + pad;
    if (dx * dx + dz * dz <= hitR * hitR) {
      return obs;
    }
  }
  return null;
}

/** 2D segment (ax,az)->(bx,bz) vs AABB [minX,maxX] x [minZ,maxZ]; returns entry parameter t in [0,1] or null */
function segmentIntersectsBox2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): number | null {
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (ax < minX || ax > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ax) * inv;
    let t2 = (maxX - ax) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (az < minZ || az > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - az) * inv;
    let t2 = (maxZ - az) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (tMax < 0 || tMin > 1) return null;
  return Math.max(0, Math.min(1, tMin));
}

/**
 * True 360° 3D Line-of-Sight check between `from` (e.g. player eye) and `to` (e.g. enemy chest/eye).
 * No camera-cone restriction: any 360° direction is visible unless occluded by a solid building,
 * wall, pillar, tree trunk, or intervening terrain crest.
 */
export function hasLineOfSight(
  arenaId: ArenaId,
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const lenSq2D = dx * dx + dz * dz;
  if (lenSq2D < 1e-4) return true;

  const obstacles = getArenaObstacles(arenaId);
  for (const obs of obstacles) {
    if (obs.shape === 'box' && obs.halfW && obs.halfD) {
      const tHit = segmentIntersectsBox2D(
        from.x,
        from.z,
        to.x,
        to.z,
        obs.x - obs.halfW,
        obs.x + obs.halfW,
        obs.z - obs.halfD,
        obs.z + obs.halfD,
      );
      if (tHit !== null) {
        const yAtT = from.y + dy * tHit;
        if (yAtT <= obs.baseY + obs.height) {
          return false;
        }
      }
      continue;
    }

    // Cylinder obstacle (pillar, bastion, tree trunk)
    const fx = obs.x - from.x;
    const fz = obs.z - from.z;
    const t = Math.max(0, Math.min(1, (fx * dx + fz * dz) / lenSq2D));
    const closestX = from.x + dx * t;
    const closestZ = from.z + dz * t;
    const distSq = (obs.x - closestX) * (obs.x - closestX) + (obs.z - closestZ) * (obs.z - closestZ);
    const effR = obs.radius * 0.92;
    if (distSq <= effR * effR) {
      const yAtT = from.y + dy * t;
      if (yAtT <= obs.baseY + obs.height) {
        return false;
      }
    }
  }

  // Check intervening terrain hills / central plateau crest occlusion
  if (ARENA_BY_ID[arenaId].hasElevation) {
    const samples = 8;
    for (let i = 1; i < samples; i++) {
      const t = i / samples;
      const sx = from.x + dx * t;
      const sy = from.y + dy * t;
      const sz = from.z + dz * t;
      if (getTerrainHeight(arenaId, sx, sz) > sy + 0.12) {
        return false;
      }
    }
  }

  return true;
}

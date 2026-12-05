import * as THREE from 'three';
import { ArenaId, getArenaObstacles, getTerrainHeight } from '../engine/arenaTerrain';
import { ArenaTextures } from './textures';

export interface BuiltArena {
  group: THREE.Group;
  floatingSpires: THREE.Mesh[];
  spatialRingMat: THREE.MeshStandardMaterial;
  spireCrystalMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

/**
 * Build a displaced radial disc BufferGeometry matching getTerrainHeight('terraces', x, z)
 * so visual elevation matches WASD physics & 3D projectile clearance 1:1.
 */
function createTerracedFloorGeometry(radius: number, radialSegs: number, angularSegs: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let ir = 0; ir <= radialSegs; ir++) {
    const r = (ir / radialSegs) * radius;
    for (let ia = 0; ia <= angularSegs; ia++) {
      const theta = (ia / angularSegs) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = getTerrainHeight('terraces', x, z) + 0.01;
      positions.push(x, y, z);
      uvs.push(0.5 + x / (radius * 2), 0.5 + z / (radius * 2));

      // Subtle elevation tinting: bright warm slate on plateau, darker basalt in trenches
      const hNorm = Math.max(0, Math.min(1, (y + 0.7) / 3.2));
      const cR = 0.62 + hNorm * 0.38;
      const cG = 0.65 + hNorm * 0.35;
      const cB = 0.74 + hNorm * 0.22;
      colors.push(cR, cG, cB);
    }
  }

  const rowStride = angularSegs + 1;
  for (let ir = 0; ir < radialSegs; ir++) {
    for (let ia = 0; ia < angularSegs; ia++) {
      const a = ir * rowStride + ia;
      const b = (ir + 1) * rowStride + ia;
      const c = (ir + 1) * rowStride + (ia + 1);
      const d = ir * rowStride + (ia + 1);
      indices.push(a, c, b);
      indices.push(a, d, c);
    }
  }

  // Add an outer perimeter skirt dropping from the edge down to y = -1.1 so the sculpted disc meets the recessed plinth cleanly
  const skirtStartIdx = positions.length / 3;
  const outerRingStart = radialSegs * rowStride;
  for (let ia = 0; ia <= angularSegs; ia++) {
    const theta = (ia / angularSegs) * Math.PI * 2;
    const x = Math.cos(theta) * radius;
    const z = Math.sin(theta) * radius;
    positions.push(x, -1.1, z);
    uvs.push(0.5 + x / (radius * 2), 0.5 + z / (radius * 2));
    colors.push(0.42, 0.46, 0.55);
  }
  for (let ia = 0; ia < angularSegs; ia++) {
    const topA = outerRingStart + ia;
    const topB = outerRingStart + ia + 1;
    const botA = skirtStartIdx + ia;
    const botB = skirtStartIdx + ia + 1;
    indices.push(topA, topB, botA);
    indices.push(topB, botB, botA);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createTerrainContourTube(
  radius: number,
  tubeRadius: number,
  yOffset: number,
  segments: number,
  arenaId: ArenaId = 'terraces',
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const x = Math.cos(theta) * radius;
    const z = Math.sin(theta) * radius;
    const y = getTerrainHeight(arenaId, x, z) + yOffset;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  return new THREE.TubeGeometry(curve, segments * 2, tubeRadius, 8, true);
}

/**
 * Build a wide sculpted radial BufferGeometry matching getTerrainHeight('woodland', x, z)
 * with vertex-colored central cobblestone plaza, cardinal roads, and mossy highland meadows.
 */
function createWoodlandFloorGeometry(
  radius: number,
  radialSegs: number,
  angularSegs: number,
  arenaId: 'woodland' | 'wilderness' = 'woodland',
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let ir = 0; ir <= radialSegs; ir++) {
    const r = (ir / radialSegs) * radius;
    for (let ia = 0; ia <= angularSegs; ia++) {
      const theta = (ia / angularSegs) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = getTerrainHeight(arenaId, x, z) + 0.01;
      positions.push(x, y, z);
      // Tiled UVs for crisp stone/grass bump relief across the wide 46m radius
      uvs.push(x * 0.09, z * 0.09);

      // Blend cobblestone central plaza & crossroads into mossy twilight forest grass
      const plazaBlend = Math.max(0, Math.min(1, (11.6 - r) / 2.8));
      const onRoadNS = Math.abs(x) < 2.8 && r < 34.0 ? Math.max(0, 1 - Math.abs(x) / 2.8) * 0.72 : 0;
      const onRoadEW = Math.abs(z) < 2.8 && r < 34.0 ? Math.max(0, 1 - Math.abs(z) / 2.8) * 0.72 : 0;
      const stoneMix = Math.min(1, Math.max(plazaBlend, onRoadNS, onRoadEW));

      const hNorm = Math.max(0, Math.min(1, (y + 0.4) / 2.6));
      const grassR = 0.14 + hNorm * 0.09;
      const grassG = 0.25 + hNorm * 0.13;
      const grassB = 0.18 + hNorm * 0.06;

      const stoneR = 0.34 + hNorm * 0.08;
      const stoneG = 0.36 + hNorm * 0.07;
      const stoneB = 0.41 + hNorm * 0.06;

      colors.push(
        grassR * (1 - stoneMix) + stoneR * stoneMix,
        grassG * (1 - stoneMix) + stoneG * stoneMix,
        grassB * (1 - stoneMix) + stoneB * stoneMix,
      );
    }
  }

  const rowStride = angularSegs + 1;
  for (let ir = 0; ir < radialSegs; ir++) {
    for (let ia = 0; ia < angularSegs; ia++) {
      const a = ir * rowStride + ia;
      const b = (ir + 1) * rowStride + ia;
      const c = (ir + 1) * rowStride + (ia + 1);
      const d = ir * rowStride + (ia + 1);
      indices.push(a, c, b);
      indices.push(a, d, c);
    }
  }

  // Grounded outer skirt meeting extended outer meadow plane cleanly
  const skirtStartIdx = positions.length / 3;
  const outerRingStart = radialSegs * rowStride;
  for (let ia = 0; ia <= angularSegs; ia++) {
    const theta = (ia / angularSegs) * Math.PI * 2;
    const x = Math.cos(theta) * radius;
    const z = Math.sin(theta) * radius;
    positions.push(x, -1.6, z);
    uvs.push(x * 0.09, z * 0.09);
    colors.push(0.11, 0.18, 0.14);
  }
  for (let ia = 0; ia < angularSegs; ia++) {
    const topA = outerRingStart + ia;
    const topB = outerRingStart + ia + 1;
    const botA = skirtStartIdx + ia;
    const botB = skirtStartIdx + ia + 1;
    indices.push(topA, topB, botA);
    indices.push(topB, botB, botA);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWoodlandArena(
  textures: ArenaTextures,
  arenaId: 'woodland' | 'wilderness' = 'woodland',
): BuiltArena {
  const isWilderness = arenaId === 'wilderness';
  const floorRadius = isWilderness ? 142.0 : 46.5;
  const moveBoundary = isWilderness ? 135.1 : 42.1;
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const floatingSpires: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Wide Twilight Sky Dome
  const skyGeo = trackGeo(new THREE.SphereGeometry(isWilderness ? 320 : 225, 24, 16));
  const skyMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.skyGradient,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    }),
  );
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // 2. Extended Outer Woodland Meadow Plane (fades smoothly into distant horizon fog)
  const outerGeo = trackGeo(new THREE.CircleGeometry(isWilderness ? 260 : 175, 48));
  outerGeo.rotateX(-Math.PI / 2);
  const outerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16221c,
      roughness: 0.94,
      metalness: 0.02,
      bumpMap: textures.stoneBump,
      bumpScale: 0.06,
    }),
  );
  const outerGround = new THREE.Mesh(outerGeo, outerMat);
  outerGround.position.y = -1.35;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // 3. Sculpted Woodland Terrain Disc (matching getTerrainHeight 1:1)
  const floorGeo = trackGeo(
    createWoodlandFloorGeometry(floorRadius, isWilderness ? 64 : 48, isWilderness ? 96 : 84, arenaId),
  );
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      bumpMap: textures.stoneBump,
      bumpScale: 0.055,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Shared Architectural & Woodland Materials (calibrated roughness contrast)
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd1a75c,
      roughness: 0.28,
      metalness: 0.84,
    }),
  );
  const spatialRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf5d782,
      emissive: 0xc9963b,
      emissiveIntensity: 1.3,
      roughness: 0.25,
      metalness: 0.5,
    }),
  );
  const spireCrystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdceeff,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.4,
      roughness: 0.14,
      metalness: 0.25,
    }),
  );
  const foundationMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2b313e,
      roughness: 0.88,
      metalness: 0.08,
      bumpMap: textures.stoneBump,
      bumpScale: 0.04,
    }),
  );
  const plasterStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f8778,
      roughness: 0.82,
      metalness: 0.04,
      bumpMap: textures.stoneBump,
      bumpScale: 0.03,
    }),
  );
  const ashlarStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x626b7a,
      roughness: 0.78,
      metalness: 0.08,
      bumpMap: textures.stoneBump,
      bumpScale: 0.035,
    }),
  );
  const timberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3f2d21,
      roughness: 0.9,
      metalness: 0.03,
    }),
  );
  const slateRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2e3b4e,
      roughness: 0.68,
      metalness: 0.16,
    }),
  );
  const terracottaRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f352c,
      roughness: 0.72,
      metalness: 0.08,
    }),
  );
  const windowGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.55,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );
  const darkIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2433,
      roughness: 0.42,
      metalness: 0.72,
    }),
  );
  const barkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x473325,
      roughness: 0.95,
      metalness: 0.02,
    }),
  );
  const foliageMats = [
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x214431,
        roughness: 0.86,
        metalness: 0.02,
        flatShading: true,
      }),
    ),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2c573c,
        roughness: 0.84,
        metalness: 0.02,
        flatShading: true,
      }),
    ),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1b3b2d,
        roughness: 0.88,
        metalness: 0.02,
        flatShading: true,
      }),
    ),
  ];

  // Central Plaza Engraved Astral Medallion + Courtyard Ring + Outer Playable Boundary Contour
  const plazaMedallionGeo = trackGeo(new THREE.CircleGeometry(6.8, 40));
  plazaMedallionGeo.rotateX(-Math.PI / 2);
  const plazaMedallionMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8dce4,
      map: textures.floorColor,
      bumpMap: textures.floorBump,
      bumpScale: 0.02,
      roughness: 0.68,
      metalness: 0.14,
    }),
  );
  const plazaMedallion = new THREE.Mesh(plazaMedallionGeo, plazaMedallionMat);
  plazaMedallion.position.y = 0.035;
  plazaMedallion.receiveShadow = true;
  group.add(plazaMedallion);

  const plazaRimGeo = trackGeo(createTerrainContourTube(10.6, 0.09, 0.05, 56, arenaId));
  group.add(new THREE.Mesh(plazaRimGeo, brassMat));

  const outerBoundaryGeo = trackGeo(
    createTerrainContourTube(moveBoundary, 0.12, 0.07, isWilderness ? 128 : 88, arenaId),
  );
  group.add(new THREE.Mesh(outerBoundaryGeo, spatialRingMat));

  // Shared reusable detail geometries for buildings & trees
  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const towerCrystalGeo = trackGeo(new THREE.OctahedronGeometry(0.55, 0));
  const towerBrazierGeo = trackGeo(new THREE.CylinderGeometry(0.95, 0.45, 0.55, 8));
  const towerHaloGeo = trackGeo(new THREE.TorusGeometry(0.95, 0.055, 6, 22));
  const treeTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.68, 1.18, 1.0, 8));
  const treeConeGeo = trackGeo(new THREE.ConeGeometry(1.0, 1.0, 7));

  // 4. Composite Playable Obstacles (Buildings, Watchtower, Courtyard Walls, Playable Forest Trees)
  const obstacles = getArenaObstacles(arenaId);
  for (let oi = 0; oi < obstacles.length; oi++) {
    const obs = obstacles[oi];
    const obsGroup = new THREE.Group();
    obsGroup.position.set(obs.x, obs.baseY, obs.z);

    if (obs.style === 'building') {
      const w = (obs.halfW ?? obs.radius) * 2;
      const d = (obs.halfD ?? obs.radius) * 2;
      const h = obs.height;
      const sink = 1.2;
      const variant = obs.variant ?? 0;
      const roofMat = variant % 2 === 0 ? slateRoofMat : terracottaRoofMat;
      const wallMat = variant % 3 === 1 ? ashlarStoneMat : plasterStoneMat;

      // Sunk stone foundation plinth so houses sit rock-solid on sloped ground
      const plinth = new THREE.Mesh(unitBoxGeo, foundationMat);
      plinth.scale.set(w + 0.36, sink + 0.55, d + 0.36);
      plinth.position.y = (0.55 - sink) * 0.5;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      obsGroup.add(plinth);

      // Main stone/plaster walls
      const wallH = h - 1.15;
      const walls = new THREE.Mesh(unitBoxGeo, wallMat);
      walls.scale.set(w, wallH, d);
      walls.position.y = 0.45 + wallH * 0.5;
      walls.castShadow = true;
      walls.receiveShadow = true;
      obsGroup.add(walls);

      // 4 Dark Timber Corner Posts + Horizontal Eave Fascia Band
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(unitBoxGeo, timberMat);
          post.scale.set(0.24, wallH + 0.1, 0.24);
          post.position.set(sx * (w * 0.5 - 0.04), 0.45 + wallH * 0.5, sz * (d * 0.5 - 0.04));
          obsGroup.add(post);
        }
      }
      const fascia = new THREE.Mesh(unitBoxGeo, timberMat);
      fascia.scale.set(w + 0.16, 0.22, d + 0.16);
      fascia.position.y = 0.45 + wallH;
      obsGroup.add(fascia);

      // Pitched Gabled Roof oriented along the longer footprint axis
      const ridgeAlongX = w >= d;
      const span = ridgeAlongX ? d : w;
      const length = ridgeAlongX ? w : d;
      const roofRise = Math.max(1.35, span * 0.38);
      const slopeLen = Math.hypot(span * 0.5 + 0.42, roofRise);
      const slopeAngle = Math.atan2(roofRise, span * 0.5 + 0.42);
      const roofBaseY = 0.45 + wallH;

      const roofGroup = new THREE.Group();
      roofGroup.position.y = roofBaseY;
      if (!ridgeAlongX) {
        roofGroup.rotation.y = Math.PI / 2;
      }

      for (const sideSign of [-1, 1]) {
        const slope = new THREE.Mesh(unitBoxGeo, roofMat);
        slope.scale.set(length + 0.65, 0.2, slopeLen);
        slope.position.set(0, roofRise * 0.5 + 0.04, sideSign * (span * 0.25 + 0.1));
        slope.rotation.x = sideSign * slopeAngle;
        slope.castShadow = true;
        slope.receiveShadow = true;
        roofGroup.add(slope);
      }

      // Solid ridge beam & stone gable core
      const ridgeBeam = new THREE.Mesh(unitBoxGeo, timberMat);
      ridgeBeam.scale.set(length + 0.72, 0.26, 0.26);
      ridgeBeam.position.set(0, roofRise + 0.06, 0);
      roofGroup.add(ridgeBeam);

      const gableCore = new THREE.Mesh(unitBoxGeo, wallMat);
      gableCore.scale.set(length - 0.16, roofRise * 0.62, span * 0.48);
      gableCore.position.set(0, roofRise * 0.31, 0);
      roofGroup.add(gableCore);

      // Stone chimney rising through the roof slope
      const chimney = new THREE.Mesh(unitBoxGeo, ashlarStoneMat);
      chimney.scale.set(0.68, roofRise + 1.15, 0.68);
      chimney.position.set(length * 0.24, roofRise * 0.55 + 0.35, span * 0.16);
      chimney.castShadow = true;
      roofGroup.add(chimney);

      obsGroup.add(roofGroup);

      // Warm Amber Illuminated Cottage Windows on Front & Back (Z faces) and Sides (X faces)
      const winY = 0.45 + wallH * 0.54;
      const zWinOffsets = w >= 6.4 ? [-w * 0.24, w * 0.24] : [0];
      for (const wx of zWinOffsets) {
        for (const sz of [-1, 1]) {
          const frame = new THREE.Mesh(unitBoxGeo, timberMat);
          frame.scale.set(0.92, 1.05, 0.12);
          frame.position.set(wx, winY, sz * (d * 0.5 + 0.03));
          obsGroup.add(frame);

          const pane = new THREE.Mesh(unitBoxGeo, windowGlowMat);
          pane.scale.set(0.68, 0.82, 0.14);
          pane.position.set(wx, winY, sz * (d * 0.5 + 0.05));
          obsGroup.add(pane);
        }
      }
      for (const sx of [-1, 1]) {
        const sidePane = new THREE.Mesh(unitBoxGeo, windowGlowMat);
        sidePane.scale.set(0.14, 0.78, 0.68);
        sidePane.position.set(sx * (w * 0.5 + 0.04), winY, 0);
        obsGroup.add(sidePane);
      }

      // Framed Timber Door facing toward the center plaza
      const doorFaceZ = obs.z < 0 ? d * 0.5 + 0.04 : -d * 0.5 - 0.04;
      const door = new THREE.Mesh(unitBoxGeo, timberMat);
      door.scale.set(1.05, 1.85, 0.14);
      door.position.set(w >= 6.4 ? 0 : w * 0.24, 1.32, doorFaceZ);
      obsGroup.add(door);
    } else if (obs.style === 'tower') {
      const w = (obs.halfW ?? obs.radius) * 2;
      const d = (obs.halfD ?? obs.radius) * 2;
      const h = obs.height;
      const sink = 1.4;

      // Grounded stone watchtower plinth & shaft
      const plinth = new THREE.Mesh(unitBoxGeo, foundationMat);
      plinth.scale.set(w + 0.55, sink + 0.85, d + 0.55);
      plinth.position.y = (0.85 - sink) * 0.5;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      obsGroup.add(plinth);

      const shaft = new THREE.Mesh(unitBoxGeo, ashlarStoneMat);
      shaft.scale.set(w, h - 0.6, d);
      shaft.position.y = (h - 0.6) * 0.5 + 0.2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      obsGroup.add(shaft);

      // Corner stone quoins & glowing narrow embrasure slits
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const quoin = new THREE.Mesh(unitBoxGeo, foundationMat);
          quoin.scale.set(0.45, h - 0.4, 0.45);
          quoin.position.set(sx * (w * 0.5 - 0.08), (h - 0.4) * 0.5 + 0.1, sz * (d * 0.5 - 0.08));
          obsGroup.add(quoin);
        }
      }
      for (const dir of [
        [0, d * 0.5 + 0.05, 0.24, 1.5, 0.1],
        [0, -d * 0.5 - 0.05, 0.24, 1.5, 0.1],
        [w * 0.5 + 0.05, 0, 0.1, 1.5, 0.24],
        [-w * 0.5 - 0.05, 0, 0.1, 1.5, 0.24],
      ]) {
        const slit = new THREE.Mesh(unitBoxGeo, windowGlowMat);
        slit.scale.set(dir[2], dir[3], dir[4]);
        slit.position.set(dir[0], h * 0.58, dir[1]);
        obsGroup.add(slit);
      }

      // Overhanging Parapet Deck + 8 Crenellated Merlons
      const deck = new THREE.Mesh(unitBoxGeo, foundationMat);
      deck.scale.set(w + 0.72, 0.48, d + 0.72);
      deck.position.y = h - 0.18;
      deck.castShadow = true;
      obsGroup.add(deck);

      const merlonCoords: Array<[number, number]> = [
        [-w * 0.46, -d * 0.46],
        [0, -d * 0.46],
        [w * 0.46, -d * 0.46],
        [w * 0.46, 0],
        [w * 0.46, d * 0.46],
        [0, d * 0.46],
        [-w * 0.46, d * 0.46],
        [-w * 0.46, 0],
      ];
      for (const [mx, mz] of merlonCoords) {
        const merlon = new THREE.Mesh(unitBoxGeo, ashlarStoneMat);
        merlon.scale.set(0.68, 0.65, 0.68);
        merlon.position.set(mx, h + 0.36, mz);
        obsGroup.add(merlon);
      }

      // Crown Iron Brazier + Animated Floating Watchtower Arcane Beacon
      const brazier = new THREE.Mesh(towerBrazierGeo, darkIronMat);
      brazier.position.y = h + 0.35;
      obsGroup.add(brazier);

      const beacon = new THREE.Mesh(towerCrystalGeo, spireCrystalMat);
      beacon.scale.set(0.85, 1.55, 0.85);
      beacon.position.y = h + 1.45;
      beacon.userData.baseY = h + 1.45;
      beacon.userData.phase = 0.6;
      obsGroup.add(beacon);
      floatingSpires.push(beacon);

      const halo = new THREE.Mesh(towerHaloGeo, brassMat);
      halo.position.y = h + 1.45;
      halo.rotation.x = Math.PI / 2;
      obsGroup.add(halo);
    } else if (obs.style === 'wall') {
      const w = (obs.halfW ?? obs.radius) * 2;
      const d = (obs.halfD ?? obs.radius) * 2;
      const h = obs.height;
      const sink = 0.9;

      const base = new THREE.Mesh(unitBoxGeo, foundationMat);
      base.scale.set(w + 0.24, sink + 0.35, d + 0.24);
      base.position.y = (0.35 - sink) * 0.5;
      base.receiveShadow = true;
      obsGroup.add(base);

      const body = new THREE.Mesh(unitBoxGeo, ashlarStoneMat);
      body.scale.set(w, h - 0.2, d);
      body.position.y = (h - 0.2) * 0.5 + 0.1;
      body.castShadow = true;
      body.receiveShadow = true;
      obsGroup.add(body);

      const cap = new THREE.Mesh(unitBoxGeo, plasterStoneMat);
      cap.scale.set(w + 0.18, 0.22, d + 0.18);
      cap.position.y = h;
      obsGroup.add(cap);

      // End stone piers with gilded brass caps
      const alongX = w >= d;
      for (const s of [-1, 1]) {
        const pier = new THREE.Mesh(unitBoxGeo, foundationMat);
        pier.scale.set(0.82, h + 0.42, 0.82);
        pier.position.set(alongX ? s * (w * 0.5) : 0, (h + 0.42) * 0.5 - 0.1, alongX ? 0 : s * (d * 0.5));
        pier.castShadow = true;
        obsGroup.add(pier);

        const finial = new THREE.Mesh(unitBoxGeo, brassMat);
        finial.scale.set(0.32, 0.26, 0.32);
        finial.position.set(
          alongX ? s * (w * 0.5) : 0,
          h + 0.42,
          alongX ? 0 : s * (d * 0.5),
        );
        obsGroup.add(finial);
      }
    } else if (obs.style === 'tree') {
      const trunkR = obs.radius;
      const h = obs.height;
      const variant = obs.variant ?? 0;
      const foliageMat = foliageMats[variant % foliageMats.length];

      // Tapered bark trunk grounded below baseY
      const trunkH = h * 0.48 + 0.7;
      const trunk = new THREE.Mesh(treeTrunkGeo, barkMat);
      trunk.scale.set(trunkR, trunkH, trunkR);
      trunk.position.y = trunkH * 0.5 - 0.55;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      obsGroup.add(trunk);

      // 3 Tiered Conifer / Woodland Foliage Crowns starting above eye level (y ~ 2.4m+)
      const crownBaseR = 1.85 + trunkR * 1.45;
      const tiers = [
        { y: h * 0.48, r: crownBaseR, ch: h * 0.38, rot: variant * 0.7 },
        { y: h * 0.69, r: crownBaseR * 0.76, ch: h * 0.34, rot: variant * 0.7 + 0.55 },
        { y: h * 0.88, r: crownBaseR * 0.48, ch: h * 0.28, rot: variant * 0.7 + 1.1 },
      ];
      for (const tier of tiers) {
        const cone = new THREE.Mesh(treeConeGeo, foliageMat);
        cone.scale.set(tier.r, tier.ch, tier.r);
        cone.position.y = tier.y;
        cone.rotation.y = tier.rot;
        cone.castShadow = true;
        cone.receiveShadow = true;
        obsGroup.add(cone);
      }
    }

    group.add(obsGroup);
  }

  // 5. Dense Outer Perimeter Conifer Forest Ring (InstancedMesh, 96 trees = 3 draw calls!)
  const seeded = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  const outerTreeCount = 96;
  const instTrunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x453124,
      roughness: 0.95,
      metalness: 0.02,
    }),
  );
  const instFoliageMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.87,
      metalness: 0.02,
      flatShading: true,
    }),
  );
  const trunkInst = new THREE.InstancedMesh(treeTrunkGeo, instTrunkMat, outerTreeCount);
  const crownLowInst = new THREE.InstancedMesh(treeConeGeo, instFoliageMat, outerTreeCount);
  const crownTopInst = new THREE.InstancedMesh(treeConeGeo, instFoliageMat, outerTreeCount);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < outerTreeCount; i++) {
    const angle = (i / outerTreeCount) * Math.PI * 2 + (seeded(i) - 0.5) * 0.11;
    const dist = (isWilderness ? floorRadius - 2.0 : 45.5) + seeded(i + 71) * 38.0;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    const ty = dist < floorRadius ? getTerrainHeight(arenaId, tx, tz) : -1.2;
    const scaleH = 7.5 + seeded(i + 141) * 7.0;
    const scaleR = 1.9 + seeded(i + 211) * 1.5;
    const rotY = seeded(i + 281) * Math.PI * 2;

    // Trunk
    dummy.position.set(tx, ty + scaleH * 0.22 - 0.4, tz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(scaleR * 0.22, scaleH * 0.46, scaleR * 0.22);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    // Lower Crown
    dummy.position.set(tx, ty + scaleH * 0.52, tz);
    dummy.rotation.set(0, rotY + 0.3, 0);
    dummy.scale.set(scaleR, scaleH * 0.52, scaleR);
    dummy.updateMatrix();
    crownLowInst.setMatrixAt(i, dummy.matrix);

    // Upper Crown
    dummy.position.set(tx, ty + scaleH * 0.8, tz);
    dummy.rotation.set(0, rotY + 0.9, 0);
    dummy.scale.set(scaleR * 0.66, scaleH * 0.44, scaleR * 0.66);
    dummy.updateMatrix();
    crownTopInst.setMatrixAt(i, dummy.matrix);

    const gShift = 0.08 + seeded(i + 351) * 0.14;
    tint.setRGB(gShift * 0.56, gShift * 1.18, gShift * 0.78);
    crownLowInst.setColorAt(i, tint);
    tint.setRGB(gShift * 0.68, gShift * 1.32, gShift * 0.86);
    crownTopInst.setColorAt(i, tint);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  crownLowInst.instanceMatrix.needsUpdate = true;
  crownTopInst.instanceMatrix.needsUpdate = true;
  if (crownLowInst.instanceColor) crownLowInst.instanceColor.needsUpdate = true;
  if (crownTopInst.instanceColor) crownTopInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownLowInst.computeBoundingSphere();
  crownTopInst.computeBoundingSphere();
  group.add(trunkInst, crownLowInst, crownTopInst);

  // 6. Mossy Outer Woodland Boulders (InstancedMesh, 48 boulders)
  const rockCount = 48;
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.03,
      flatShading: true,
    }),
  );
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  for (let i = 0; i < rockCount; i++) {
    const a = (i / rockCount) * Math.PI * 2 + (seeded(i + 500) - 0.5) * 0.14;
    const dist = (isWilderness ? floorRadius - 3.5 : 44.5) + seeded(i + 560) * 32.0;
    const rx = Math.cos(a) * dist;
    const rz = Math.sin(a) * dist;
    const sx = 1.6 + seeded(i + 610) * 2.8;
    const sy = 1.2 + seeded(i + 660) * 2.4;
    const sz = 1.5 + seeded(i + 710) * 2.6;
    dummy.position.set(rx, -1.0 + sy * 0.35, rz);
    dummy.rotation.set(
      (seeded(i + 760) - 0.5) * 0.4,
      seeded(i + 810) * Math.PI * 2,
      (seeded(i + 860) - 0.5) * 0.4,
    );
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);

    const lum = 0.045 + seeded(i + 910) * 0.04;
    tint.setRGB(lum * 0.85, lum * 1.05, lum * 0.92);
    rockInst.setColorAt(i, tint);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  return {
    group,
    floatingSpires,
    spatialRingMat,
    spireCrystalMat,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

/**
 * Builds the Outdoor Highland Astral Sanctuary Arena with selectable layouts:
 * - 'sanctuary': Flat octagonal engraved dais
 * - 'pillars': Engraved dais + 6 carved basalt monolith cover pillars
 * - 'terraces': Sculpted multi-elevation highland terrain (+2.4m central plateau, ridges, sunken flanks) + 4 bastion walls
 * - 'woodland': Wide 42m village & forest battlefield with 7 stone houses, watchtower, courtyard walls, and 26 playable forest trees
 */
export function buildBattleArena(textures: ArenaTextures, arenaId: ArenaId = 'sanctuary'): BuiltArena {
  if (arenaId === 'woodland' || arenaId === 'wilderness') {
    return buildWoodlandArena(textures, arenaId);
  }

  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const floatingSpires: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Sky Dome
  const skyGeo = trackGeo(new THREE.SphereGeometry(225, 24, 16));
  const skyMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.skyGradient,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    }),
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // 2. Extended Outdoor Highland Ground Plane (extends seamlessly into horizon fog)
  const outerTerrainGeo = trackGeo(new THREE.CircleGeometry(120, 48));
  outerTerrainGeo.rotateX(-Math.PI / 2);
  const outerTerrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c212c,
      roughness: 0.92,
      metalness: 0.05,
      bumpMap: textures.stoneBump,
      bumpScale: 0.08,
    }),
  );
  const outerTerrain = new THREE.Mesh(outerTerrainGeo, outerTerrainMat);
  outerTerrain.position.y = arenaId === 'terraces' ? -1.42 : -0.82;
  outerTerrain.receiveShadow = true;
  group.add(outerTerrain);

  // 3. Stepped Octagonal Stone Sanctuary Dais (recessed beneath sunken -0.65m trenches on terraces)
  const lowerStepGeo = trackGeo(new THREE.CylinderGeometry(20.6, 21.8, 0.44, 16));
  const basaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262b38,
      roughness: 0.78,
      metalness: 0.14,
      bumpMap: textures.stoneBump,
      bumpScale: 0.04,
    }),
  );
  const lowerStep = new THREE.Mesh(lowerStepGeo, basaltMat);
  lowerStep.position.y = arenaId === 'terraces' ? -1.18 : -0.58;
  lowerStep.receiveShadow = true;
  group.add(lowerStep);

  const upperStepGeo = trackGeo(new THREE.CylinderGeometry(18.6, 19.3, 0.34, 16));
  const trimStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x333a4a,
      roughness: 0.66,
      metalness: 0.2,
      bumpMap: textures.stoneBump,
      bumpScale: 0.03,
    }),
  );
  const upperStep = new THREE.Mesh(upperStepGeo, trimStoneMat);
  upperStep.position.y = arenaId === 'terraces' ? -0.94 : -0.22;
  upperStep.receiveShadow = true;
  group.add(upperStep);

  // Gilded Bronze Perimeter Rim
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd1a75c,
      roughness: 0.28,
      metalness: 0.86,
    }),
  );

  // Shared accent materials for ornate temple & citadel architecture
  const marbleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x515b70,
      roughness: 0.48,
      metalness: 0.16,
      bumpMap: textures.stoneBump,
      bumpScale: 0.025,
    }),
  );
  const darkIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2433,
      roughness: 0.42,
      metalness: 0.72,
    }),
  );
  const brazierFlameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.85,
      roughness: 0.15,
      metalness: 0.1,
    }),
  );
  const azureRuneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.45,
      roughness: 0.18,
      metalness: 0.35,
    }),
  );
  const bannerClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8b2635,
      roughness: 0.82,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );

  // Playable Arena Floor (Flat Engraved Disc OR Sculpted Terraced Elevation Mesh)
  if (arenaId === 'terraces') {
    const terracedGeo = trackGeo(createTerracedFloorGeometry(18.25, 36, 64));
    const terracedMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: textures.floorColor,
        bumpMap: textures.floorBump,
        bumpScale: 0.035,
        roughness: 0.66,
        metalness: 0.14,
      }),
    );
    const terracedMesh = new THREE.Mesh(terracedGeo, terracedMat);
    terracedMesh.receiveShadow = true;
    group.add(terracedMesh);

    // Terrain-hugging gilded crown ring around the central +2.4m citadel plateau
    const crownGeo = trackGeo(createTerrainContourTube(4.2, 0.085, 0.05, 44));
    const crownRing = new THREE.Mesh(crownGeo, brassMat);
    group.add(crownRing);

    // Inner gilded sanctuary ring & 8-pointed royal astrolabe compass star inlaid on the +2.4m summit
    const innerCrownGeo = trackGeo(new THREE.TorusGeometry(2.35, 0.045, 6, 36));
    innerCrownGeo.rotateX(Math.PI / 2);
    const innerCrown = new THREE.Mesh(innerCrownGeo, brassMat);
    innerCrown.position.y = 2.435;
    group.add(innerCrown);

    const compassRayGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.035, 7.8));
    for (let k = 0; k < 4; k++) {
      const ray = new THREE.Mesh(compassRayGeo, brassMat);
      ray.position.y = 2.43;
      ray.rotation.y = (k * Math.PI) / 4;
      group.add(ray);
    }
    const centerMedallionGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.78, 0.06, 8));
    const centerMedallion = new THREE.Mesh(centerMedallionGeo, azureRuneMat);
    centerMedallion.position.y = 2.44;
    group.add(centerMedallion);

    // 4 Grand Carved Stone Staircases descending the central plateau slopes (N / S / E / W)
    const stepTreadGeo = trackGeo(new THREE.BoxGeometry(2.35, 0.28, 0.56));
    const stepTrimGeo = trackGeo(new THREE.BoxGeometry(2.42, 0.05, 0.08));
    for (let dirIdx = 0; dirIdx < 4; dirIdx++) {
      const angle = (dirIdx * Math.PI) / 2;
      const stairGroup = new THREE.Group();
      stairGroup.rotation.y = angle;
      for (let s = 0; s < 7; s++) {
        const dist = 4.35 + s * 0.48;
        const wx = Math.sin(angle) * dist;
        const wz = Math.cos(angle) * dist;
        const sy = getTerrainHeight('terraces', wx, wz);
        const tread = new THREE.Mesh(stepTreadGeo, s % 2 === 0 ? marbleMat : trimStoneMat);
        tread.position.set(0, sy - 0.05, dist);
        tread.receiveShadow = true;
        stairGroup.add(tread);

        const trim = new THREE.Mesh(stepTrimGeo, brassMat);
        trim.position.set(0, sy + 0.095, dist + 0.25);
        stairGroup.add(trim);
      }
      group.add(stairGroup);
    }

    // 4 Low Glowing Citadel Beacon Lanterns marking the high-ground summit diagonals (45°/135°/225°/315°)
    const lanternBaseGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.38, 0.45, 6));
    const lanternGemGeo = trackGeo(new THREE.OctahedronGeometry(0.2, 0));
    for (let bi = 0; bi < 4; bi++) {
      const ang = (bi * Math.PI) / 2 + Math.PI / 4;
      const bx = Math.cos(ang) * 4.3;
      const bz = Math.sin(ang) * 4.3;
      const by = getTerrainHeight('terraces', bx, bz);
      const ped = new THREE.Mesh(lanternBaseGeo, darkIronMat);
      ped.position.set(bx, by + 0.22, bz);
      group.add(ped);

      const gem = new THREE.Mesh(lanternGemGeo, brazierFlameMat);
      gem.position.set(bx, by + 0.72, bz);
      gem.scale.set(0.85, 1.35, 0.85);
      gem.userData.baseY = by + 0.72;
      gem.userData.phase = bi * 1.4;
      group.add(gem);
      floatingSpires.push(gem);
    }

    // Terrain-hugging secondary contour ring along the mid-slope (follows ridges & trenches seamlessly)
    const midContourGeo = trackGeo(createTerrainContourTube(7.4, 0.058, 0.045, 52));
    const midContour = new THREE.Mesh(midContourGeo, brassMat);
    group.add(midContour);

    // Grand Outer Ruined Fortress Curtain Walls (outside playable ring at r = 19.8, skipping south camera corridor)
    const curtainArcAngles = [-Math.PI * 0.75, -Math.PI * 0.5, -Math.PI * 0.25, 0, Math.PI];
    const wallSegmentGeo = trackGeo(new THREE.BoxGeometry(4.6, 1.65, 0.82));
    const wallMerlonGeo = trackGeo(new THREE.BoxGeometry(0.75, 0.55, 0.88));
    for (const ang of curtainArcAngles) {
      const wallGrp = new THREE.Group();
      wallGrp.position.set(Math.cos(ang) * 19.6, -0.95, Math.sin(ang) * 19.6);
      wallGrp.rotation.y = -ang + Math.PI / 2;
      const baseWall = new THREE.Mesh(wallSegmentGeo, basaltMat);
      baseWall.position.y = 0.82;
      wallGrp.add(baseWall);
      for (let m = -1.6; m <= 1.61; m += 1.6) {
        const merlon = new THREE.Mesh(wallMerlonGeo, marbleMat);
        merlon.position.set(m, 1.88, 0);
        wallGrp.add(merlon);
      }
      group.add(wallGrp);
    }
  } else {
    const floorGeo = trackGeo(new THREE.CircleGeometry(18.2, 48));
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.floorColor,
        bumpMap: textures.floorBump,
        bumpScale: 0.025,
        roughness: 0.62,
        metalness: 0.18,
      }),
    );
    const floorDisc = new THREE.Mesh(floorGeo, floorMat);
    floorDisc.position.y = 0.005;
    floorDisc.receiveShadow = true;
    group.add(floorDisc);
  }

  // 3b. Ornate Arena Cover Obstacles & Landmarks (exact 1:1 collision cylinders + rich multi-part architecture)
  const obstacles = getArenaObstacles(arenaId);
  if (obstacles.length > 0) {
    const pillarRibGeo = trackGeo(new THREE.BoxGeometry(0.24, 1.0, 0.24));
    const pillarBrazierGeo = trackGeo(new THREE.CylinderGeometry(0.72, 0.36, 0.42, 8));
    const pillarFlameGeo = trackGeo(new THREE.OctahedronGeometry(0.38, 0));
    const pillarHaloGeo = trackGeo(new THREE.TorusGeometry(0.68, 0.04, 6, 20));
    const rubbleDrumGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.46, 0.68, 8));

    const bastionMerlonGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.42, 0.36));
    const bastionSlitGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.05, 0.14));
    const bastionButtressGeo = trackGeo(new THREE.BoxGeometry(0.28, 1.0, 0.42));
    const bannerPoleGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 2.35, 6));
    const bannerCrossGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 6));
    const bannerClothGeo = trackGeo(new THREE.PlaneGeometry(0.76, 1.35));

    for (let oi = 0; oi < obstacles.length; oi++) {
      const obs = obstacles[oi];
      const obsGroup = new THREE.Group();
      obsGroup.position.set(obs.x, obs.baseY, obs.z);

      if (obs.style === 'pillar') {
        // 1. Stepped Double Octagonal Temple Stylobate Plinth + Bronze Collar
        const plinthLowGeo = trackGeo(new THREE.CylinderGeometry(obs.radius * 1.12, obs.radius * 1.24, 0.34, 8));
        const plinthLow = new THREE.Mesh(plinthLowGeo, basaltMat);
        plinthLow.position.y = 0.17;
        plinthLow.castShadow = true;
        plinthLow.receiveShadow = true;
        obsGroup.add(plinthLow);

        const plinthHighGeo = trackGeo(new THREE.CylinderGeometry(obs.radius * 0.98, obs.radius * 1.08, 0.32, 8));
        const plinthHigh = new THREE.Mesh(plinthHighGeo, marbleMat);
        plinthHigh.position.y = 0.5;
        plinthHigh.castShadow = true;
        plinthHigh.receiveShadow = true;
        obsGroup.add(plinthHigh);

        const footRingGeo = trackGeo(new THREE.TorusGeometry(obs.radius * 0.96, 0.06, 6, 16));
        footRingGeo.rotateX(Math.PI / 2);
        const footRing = new THREE.Mesh(footRingGeo, brassMat);
        footRing.position.y = 0.68;
        obsGroup.add(footRing);

        // 2. Fluted Core Shaft + 4 Carved Marble Pilaster Ribs
        const shaftH = obs.height - 1.35;
        const shaftGeo = trackGeo(new THREE.CylinderGeometry(obs.radius * 0.82, obs.radius * 0.92, shaftH, 12));
        const shaftMesh = new THREE.Mesh(shaftGeo, basaltMat);
        shaftMesh.position.y = 0.66 + shaftH * 0.5;
        shaftMesh.castShadow = true;
        shaftMesh.receiveShadow = true;
        obsGroup.add(shaftMesh);

        for (let ri = 0; ri < 4; ri++) {
          const rAng = (ri * Math.PI) / 2 + Math.PI / 4;
          const rib = new THREE.Mesh(pillarRibGeo, marbleMat);
          rib.scale.set(1, shaftH * 0.94, 1);
          rib.position.set(
            Math.cos(rAng) * obs.radius * 0.86,
            0.66 + shaftH * 0.5,
            Math.sin(rAng) * obs.radius * 0.86,
          );
          rib.rotation.y = -rAng;
          obsGroup.add(rib);
        }

        // 3. Mid Bronze Filigree Band + Glowing Azure Runic Collar
        const midBandGeo = trackGeo(new THREE.CylinderGeometry(obs.radius * 0.96, obs.radius * 0.96, 0.22, 8));
        const midBand = new THREE.Mesh(midBandGeo, brassMat);
        midBand.position.y = 1.9;
        obsGroup.add(midBand);

        const runeBandGeo = trackGeo(new THREE.CylinderGeometry(obs.radius * 0.93, obs.radius * 0.93, 0.16, 8));
        const runeBand = new THREE.Mesh(runeBandGeo, azureRuneMat);
        runeBand.position.y = obs.height - 1.15;
        obsGroup.add(runeBand);

        // 4. Stepped Flared Temple Capital (Echinus + Abacus + Bronze Trim)
        const echinusGeo = trackGeo(new THREE.CylinderGeometry(obs.radius * 1.12, obs.radius * 0.86, 0.42, 8));
        const echinus = new THREE.Mesh(echinusGeo, marbleMat);
        echinus.position.y = obs.height - 0.52;
        echinus.castShadow = true;
        obsGroup.add(echinus);

        const abacusGeo = trackGeo(new THREE.BoxGeometry(obs.radius * 2.1, 0.26, obs.radius * 2.1));
        const abacus = new THREE.Mesh(abacusGeo, trimStoneMat);
        abacus.position.y = obs.height - 0.18;
        abacus.castShadow = true;
        obsGroup.add(abacus);

        // 5. Crown Ceremonial Brazier Bowl + Animated Floating Sacred Flame Crystal + Orbit Halo
        const brazier = new THREE.Mesh(pillarBrazierGeo, darkIronMat);
        brazier.position.y = obs.height + 0.16;
        obsGroup.add(brazier);

        const brazierRimGeo = trackGeo(new THREE.TorusGeometry(0.7, 0.055, 6, 16));
        brazierRimGeo.rotateX(Math.PI / 2);
        const brazierRim = new THREE.Mesh(brazierRimGeo, brassMat);
        brazierRim.position.y = obs.height + 0.36;
        obsGroup.add(brazierRim);

        const flame = new THREE.Mesh(pillarFlameGeo, oi % 2 === 0 ? brazierFlameMat : azureRuneMat);
        flame.position.y = obs.height + 0.85;
        flame.scale.set(0.85, 1.45, 0.85);
        flame.userData.baseY = obs.height + 0.85;
        flame.userData.phase = oi * 1.15;
        obsGroup.add(flame);
        floatingSpires.push(flame);

        const halo = new THREE.Mesh(pillarHaloGeo, brassMat);
        halo.position.y = obs.height + 0.85;
        halo.rotation.x = Math.PI / 2;
        obsGroup.add(halo);

        // 6. Gilded Bronze-Framed Floor Rune Conduit linking each column to the center sanctuary ring
        const distToCenter = Math.hypot(obs.x, obs.z);
        const startDist = 2.85;
        const endDist = Math.max(startDist + 0.8, distToCenter - obs.radius * 1.18);
        const conduitLen = endDist - startDist;
        const midRatio = (startDist + endDist) * 0.5 / Math.max(0.01, distToCenter);
        const angToCenter = Math.atan2(-obs.x, -obs.z);

        const conduitFrameGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.016, conduitLen));
        const conduitFrame = new THREE.Mesh(conduitFrameGeo, brassMat);
        conduitFrame.position.set(obs.x * midRatio, 0.014, obs.z * midRatio);
        conduitFrame.rotation.y = angToCenter;
        group.add(conduitFrame);

        const conduitCoreGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.024, conduitLen - 0.14));
        const conduitCore = new THREE.Mesh(conduitCoreGeo, azureRuneMat);
        conduitCore.position.set(obs.x * midRatio, 0.018, obs.z * midRatio);
        conduitCore.rotation.y = angToCenter;
        group.add(conduitCore);

        // 7. Decorative Fallen Ruin Drum nestled strictly on the outer flank of the plinth
        const outSign = obs.x >= 0 ? 1 : -1;
        const rubble = new THREE.Mesh(rubbleDrumGeo, marbleMat);
        rubble.position.set(obs.x + outSign * (obs.radius + 0.32), 0.28, obs.z + (oi % 2 === 0 ? 0.5 : -0.5));
        rubble.rotation.set(Math.PI * 0.42, oi * 0.9, 0.35);
        group.add(rubble);
      } else {
        // Ornate Crenellated Royal Citadel Bastion seated deep into the terraced slope
        const sink = 0.65;
        const bodyH = obs.height + sink;
        const bodyGeo = trackGeo(new THREE.CylinderGeometry(obs.radius * 0.92, obs.radius * 1.16, bodyH, 6));
        const bodyMesh = new THREE.Mesh(bodyGeo, basaltMat);
        bodyMesh.position.y = obs.height - bodyH * 0.5;
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        obsGroup.add(bodyMesh);

        // 6 Vertical Carved Corner Buttresses + Glowing Runic Embrasure Slits
        for (let bi = 0; bi < 6; bi++) {
          const bAng = (bi / 6) * Math.PI * 2;
          const buttress = new THREE.Mesh(bastionButtressGeo, marbleMat);
          buttress.scale.set(1, bodyH * 0.78, 1);
          buttress.position.set(
            Math.cos(bAng) * obs.radius * 0.96,
            obs.height - bodyH * 0.46,
            Math.sin(bAng) * obs.radius * 0.96,
          );
          buttress.rotation.y = -bAng;
          obsGroup.add(buttress);

          if (bi % 2 === 0) {
            const slitAng = bAng + Math.PI / 6;
            const slit = new THREE.Mesh(bastionSlitGeo, brazierFlameMat);
            slit.position.set(
              Math.cos(slitAng) * obs.radius * 0.89,
              obs.height * 0.52,
              Math.sin(slitAng) * obs.radius * 0.89,
            );
            slit.rotation.y = -slitAng;
            obsGroup.add(slit);
          }
        }

        // Overhanging Marble Parapet Deck + Gilded Bronze Siege Collar
        const crestGeo = trackGeo(new THREE.CylinderGeometry(obs.radius * 1.06, obs.radius * 0.96, 0.28, 6));
        const crestMesh = new THREE.Mesh(crestGeo, marbleMat);
        crestMesh.position.y = obs.height - 0.14;
        crestMesh.castShadow = true;
        obsGroup.add(crestMesh);

        const trimGeo = trackGeo(new THREE.TorusGeometry(obs.radius * 1.0, 0.06, 6, 18));
        trimGeo.rotateX(Math.PI / 2);
        const trimRing = new THREE.Mesh(trimGeo, brassMat);
        trimRing.position.y = obs.height - 0.28;
        obsGroup.add(trimRing);

        // 6 Crenellated Castle Battlement Merlons around parapet crown
        for (let mi = 0; mi < 6; mi++) {
          const mAng = (mi / 6) * Math.PI * 2 + Math.PI / 6;
          const merlon = new THREE.Mesh(bastionMerlonGeo, trimStoneMat);
          merlon.position.set(
            Math.cos(mAng) * obs.radius * 0.84,
            obs.height + 0.18,
            Math.sin(mAng) * obs.radius * 0.84,
          );
          merlon.rotation.y = -mAng + Math.PI / 2;
          obsGroup.add(merlon);
        }

        // Crown Brass Fire-Bowl + Animated Citadel Brazier Crystal
        const fireBowl = new THREE.Mesh(pillarBrazierGeo, darkIronMat);
        fireBowl.scale.setScalar(0.75);
        fireBowl.position.y = obs.height + 0.12;
        obsGroup.add(fireBowl);

        const flameGem = new THREE.Mesh(pillarFlameGeo, brazierFlameMat);
        flameGem.scale.set(0.68, 1.15, 0.68);
        flameGem.position.y = obs.height + 0.66;
        flameGem.userData.baseY = obs.height + 0.66;
        flameGem.userData.phase = oi * 1.65;
        obsGroup.add(flameGem);
        floatingSpires.push(flameGem);

        // Royal Citadel War Banner on the outer corner of each bastion
        const outDirX = obs.x >= 0 ? 1 : -1;
        const bannerGrp = new THREE.Group();
        bannerGrp.position.set(outDirX * obs.radius * 0.72, obs.height + 0.1, 0);
        const pole = new THREE.Mesh(bannerPoleGeo, brassMat);
        pole.position.y = 1.15;
        bannerGrp.add(pole);

        const crossBar = new THREE.Mesh(bannerCrossGeo, brassMat);
        crossBar.rotation.z = Math.PI / 2;
        crossBar.position.y = 2.08;
        bannerGrp.add(crossBar);

        const cloth = new THREE.Mesh(bannerClothGeo, bannerClothMat);
        cloth.position.set(0, 1.38, 0.05);
        bannerGrp.add(cloth);

        const clothBorderGeo = trackGeo(new THREE.BoxGeometry(0.8, 0.08, 0.04));
        const clothTrim = new THREE.Mesh(clothBorderGeo, brassMat);
        clothTrim.position.set(0, 0.72, 0.05);
        bannerGrp.add(clothTrim);

        obsGroup.add(bannerGrp);
      }

      group.add(obsGroup);
    }

    // 3c. Monumental Spanning Ruined Cathedral Arches for 'pillars' stage (high overhead y = 5.0..7.2m, 100% clear of gameplay!)
    if (arenaId === 'pillars') {
      const archPairs: Array<[number, number]> = [
        [2, 0], // p-nw -> p-w-mid
        [0, 4], // p-w-mid -> p-sw
        [3, 1], // p-ne -> p-e-mid
        [1, 5], // p-e-mid -> p-se
      ];

      const springerGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.36, 0.84));
      const voussoirGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.44, 0.72));
      const keystoneGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.68, 0.86));
      const keystoneBrassGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.14, 0.92));
      const ribCapGeo = trackGeo(new THREE.BoxGeometry(0.54, 0.46, 0.64));
      const ribCollarGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.12, 0.68));
      const lookTarget = new THREE.Vector3();

      for (const [idxA, idxB] of archPairs) {
        const a = obstacles[idxA];
        const b = obstacles[idxB];
        if (!a || !b) continue;
        const startY = Math.min(a.height, b.height) - 0.08;
        const midX = (a.x + b.x) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        const apexY = Math.max(a.height, b.height) + 1.48;

        // Carved stone springer pedestal blocks seating the arch ends onto each column abacus
        const dirAB = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
        const springA = new THREE.Mesh(springerGeo, trimStoneMat);
        springA.position.set(a.x + dirAB.x * 0.55, startY + 0.06, a.z + dirAB.z * 0.55);
        springA.lookAt(b.x, startY + 0.06, b.z);
        group.add(springA);

        const springB = new THREE.Mesh(springerGeo, trimStoneMat);
        springB.position.set(b.x - dirAB.x * 0.55, startY + 0.06, b.z - dirAB.z * 0.55);
        springB.lookAt(a.x, startY + 0.06, a.z);
        group.add(springB);

        const archCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(a.x, startY, a.z),
          new THREE.Vector3(a.x * 0.75 + midX * 0.25, apexY - 0.34, a.z * 0.75 + midZ * 0.25),
          new THREE.Vector3(midX, apexY, midZ),
          new THREE.Vector3(b.x * 0.75 + midX * 0.25, apexY - 0.34, b.z * 0.75 + midZ * 0.25),
          new THREE.Vector3(b.x, startY, b.z),
        ]);

        const stoneArchGeo = trackGeo(new THREE.TubeGeometry(archCurve, 24, 0.27, 8, false));
        const stoneArch = new THREE.Mesh(stoneArchGeo, marbleMat);
        stoneArch.castShadow = true;
        group.add(stoneArch);

        // Carved masonry voussoir blocks & crowned central keystone along the arch spine
        const voussoirTs = [0.16, 0.28, 0.39, 0.61, 0.72, 0.84];
        for (let vi = 0; vi < voussoirTs.length; vi++) {
          const t = voussoirTs[vi];
          const pt = archCurve.getPoint(t);
          const tan = archCurve.getTangent(t);
          const block = new THREE.Mesh(voussoirGeo, vi % 2 === 0 ? trimStoneMat : basaltMat);
          block.position.copy(pt);
          lookTarget.copy(pt).add(tan);
          block.lookAt(lookTarget);
          group.add(block);
        }

        const apexPt = archCurve.getPoint(0.5);
        const apexTan = archCurve.getTangent(0.5);
        const keystone = new THREE.Mesh(keystoneGeo, marbleMat);
        keystone.position.copy(apexPt);
        lookTarget.copy(apexPt).add(apexTan);
        keystone.lookAt(lookTarget);
        group.add(keystone);

        const keystoneTrim = new THREE.Mesh(keystoneBrassGeo, brassMat);
        keystoneTrim.position.copy(apexPt);
        keystoneTrim.lookAt(lookTarget);
        group.add(keystoneTrim);

        // Inner gilded brass filigree arch rib beneath the stone arch
        const brassCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(a.x, startY - 0.22, a.z),
          new THREE.Vector3(midX, apexY - 0.3, midZ),
          new THREE.Vector3(b.x, startY - 0.22, b.z),
        ]);
        const brassArchGeo = trackGeo(new THREE.TubeGeometry(brassCurve, 20, 0.075, 6, false));
        group.add(new THREE.Mesh(brassArchGeo, brassMat));

        // Hanging glowing arcane keystone crystal under each arch apex
        const keyCrystal = new THREE.Mesh(pillarFlameGeo, azureRuneMat);
        keyCrystal.scale.set(0.62, 1.22, 0.62);
        keyCrystal.position.set(midX, apexY - 0.92, midZ);
        keyCrystal.userData.baseY = apexY - 0.92;
        keyCrystal.userData.phase = (idxA + idxB) * 0.9;
        group.add(keyCrystal);
        floatingSpires.push(keyCrystal);
      }

      // Shattered Grand Nave Ribs cantilevering inward from the two central pillars (p-w-mid & p-e-mid)
      for (const midIdx of [0, 1]) {
        const p = obstacles[midIdx];
        if (!p) continue;
        const inwardSign = p.x < 0 ? 1 : -1;
        const ribCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(p.x, p.height - 0.08, p.z),
          new THREE.Vector3(p.x + inwardSign * 1.45, p.height + 1.08, p.z),
          new THREE.Vector3(p.x + inwardSign * 2.7, p.height + 1.72, p.z),
        ]);
        const ribGeo = trackGeo(new THREE.TubeGeometry(ribCurve, 14, 0.22, 6, false));
        group.add(new THREE.Mesh(ribGeo, marbleMat));

        // Carved masonry voussoirs & fractured stone end-cap along the broken nave rib
        for (const t of [0.28, 0.62]) {
          const pt = ribCurve.getPoint(t);
          const tan = ribCurve.getTangent(t);
          const vBlock = new THREE.Mesh(voussoirGeo, trimStoneMat);
          vBlock.scale.set(0.85, 0.85, 0.82);
          vBlock.position.copy(pt);
          lookTarget.copy(pt).add(tan);
          vBlock.lookAt(lookTarget);
          group.add(vBlock);
        }

        const collarPt = ribCurve.getPoint(0.82);
        const collarTan = ribCurve.getTangent(0.82);
        const collar = new THREE.Mesh(ribCollarGeo, brassMat);
        collar.position.copy(collarPt);
        lookTarget.copy(collarPt).add(collarTan);
        collar.lookAt(lookTarget);
        group.add(collar);

        const tipPt = ribCurve.getPoint(0.98);
        const tipTan = ribCurve.getTangent(0.98);
        const brokenCap = new THREE.Mesh(ribCapGeo, basaltMat);
        brokenCap.position.copy(tipPt);
        lookTarget.copy(tipPt).add(tipTan);
        brokenCap.lookAt(lookTarget);
        brokenCap.rotation.z += inwardSign * 0.24;
        group.add(brokenCap);
      }
    }
  }

  const spatialRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf5d782,
      emissive: 0xc9963b,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.5,
    }),
  );

  if (arenaId === 'terraces') {
    const rimTubeGeo = trackGeo(createTerrainContourTube(18.22, 0.11, 0.04, 64));
    group.add(new THREE.Mesh(rimTubeGeo, brassMat));

    const spatialTubeGeo = trackGeo(createTerrainContourTube(17.6, 0.055, 0.045, 64));
    group.add(new THREE.Mesh(spatialTubeGeo, spatialRingMat));
  } else {
    const rimTorusGeo = trackGeo(new THREE.TorusGeometry(18.35, 0.12, 10, 48));
    rimTorusGeo.rotateX(Math.PI / 2);
    const rimTorus = new THREE.Mesh(rimTorusGeo, brassMat);
    rimTorus.position.y = 0.04;
    group.add(rimTorus);

    // Spatial Interference Aura Ring (ERI n-indicator embedded along perimeter)
    const spatialRingGeo = trackGeo(new THREE.TorusGeometry(17.7, 0.05, 8, 64));
    spatialRingGeo.rotateX(Math.PI / 2);
    const spatialRing = new THREE.Mesh(spatialRingGeo, spatialRingMat);
    spatialRing.position.y = 0.045;
    group.add(spatialRing);
  }

  // 4. Eight Composite Perimeter Monolith Obelisks (6 parts each, grounded on lowerStep)
  const plinthGeo = trackGeo(new THREE.CylinderGeometry(1.15, 1.45, 0.7, 8));
  const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.58, 0.92, 6.2, 6));
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.84, 0.84, 0.26, 6));
  const capGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.72, 0.9, 6));
  const spireGeo = trackGeo(new THREE.OctahedronGeometry(0.52, 0));
  const haloRingGeo = trackGeo(new THREE.TorusGeometry(0.85, 0.045, 8, 24));

  const spireCrystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdceeff,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.35,
      roughness: 0.14,
      metalness: 0.25,
    }),
  );

  const obeliskCount = 8;
  const obeliskRadius = 20.1;
  const obeliskBaseY = arenaId === 'terraces' ? -0.98 : -0.34;
  for (let i = 0; i < obeliskCount; i++) {
    // Keep the south-southeast tactical over-shoulder camera corridor completely clear
    if (i === 1) continue;
    const angle = (i / obeliskCount) * Math.PI * 2 + Math.PI / 8;
    const obelisk = new THREE.Group();
    obelisk.position.set(Math.cos(angle) * obeliskRadius, obeliskBaseY, Math.sin(angle) * obeliskRadius);
    obelisk.rotation.y = -angle;

    const plinth = new THREE.Mesh(plinthGeo, trimStoneMat);
    plinth.position.y = 0.35;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    obelisk.add(plinth);

    const shaft = new THREE.Mesh(shaftGeo, basaltMat);
    shaft.position.y = 3.8;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    obelisk.add(shaft);

    const collarLow = new THREE.Mesh(collarGeo, brassMat);
    collarLow.position.y = 2.0;
    obelisk.add(collarLow);

    const collarHigh = new THREE.Mesh(collarGeo, brassMat);
    collarHigh.position.y = 5.4;
    collarHigh.scale.set(0.82, 1, 0.82);
    obelisk.add(collarHigh);

    const cap = new THREE.Mesh(capGeo, trimStoneMat);
    cap.position.y = 7.35;
    obelisk.add(cap);

    const spire = new THREE.Mesh(spireGeo, spireCrystalMat);
    spire.position.y = 8.65;
    spire.scale.set(0.75, 1.55, 0.75);
    spire.userData.baseY = 8.65;
    spire.userData.phase = i * 0.85;
    obelisk.add(spire);
    floatingSpires.push(spire);

    const halo = new THREE.Mesh(haloRingGeo, brassMat);
    halo.position.y = 8.65;
    halo.rotation.x = Math.PI / 2;
    obelisk.add(halo);

    group.add(obelisk);
  }

  // 5. Natural Outdoor Cliff Outcrops & Basalt Crags Ring (InstancedMesh, 44 rocks)
  const rockCount = 44;
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.04,
      flatShading: true,
    }),
  );
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // Deterministic pseudo-random helper so terrain is identical every load
  const seeded = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  for (let i = 0; i < rockCount; i++) {
    const a = (i / rockCount) * Math.PI * 2 + (seeded(i) - 0.5) * 0.14;
    const dist = 32 + seeded(i + 50) * 34;
    const sx = 2.8 + seeded(i + 100) * 4.4;
    const sy = 2.2 + seeded(i + 150) * 7.2;
    const sz = 2.6 + seeded(i + 200) * 4.2;
    dummy.position.set(Math.cos(a) * dist, -0.9 + sy * 0.36, Math.sin(a) * dist);
    dummy.rotation.set(
      (seeded(i + 250) - 0.5) * 0.28,
      seeded(i + 300) * Math.PI * 2,
      (seeded(i + 350) - 0.5) * 0.28,
    );
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);

    const lum = 0.026 + seeded(i + 400) * 0.028;
    tint.setRGB(lum * 0.88, lum * 0.96, lum * 1.24);
    rockInst.setColorAt(i, tint);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  return {
    group,
    floatingSpires,
    spatialRingMat,
    spireCrystalMat,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

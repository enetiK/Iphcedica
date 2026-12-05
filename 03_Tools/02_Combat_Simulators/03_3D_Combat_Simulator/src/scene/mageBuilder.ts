import * as THREE from 'three';
import { ArenaTextures } from './textures';

export interface MageRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  haloRing: THREE.Group;
  catalystOrb: THREE.Mesh;
  chargeOrb: THREE.Mesh;
  chargeRing: THREE.Mesh;
  rightArm: THREE.Group;
  leftArm: THREE.Group;
  visorMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  robeMat: THREE.MeshStandardMaterial;
  chargeOrbMat: THREE.MeshStandardMaterial;
  chargeRingMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

/**
 * Composite 10-Part Procedural Arcane Duelist (Bottom-center pivoted flush at y = 0)
 * Varying PBR roughness (0.16 crystal/visor, 0.28 metallic armor, 0.84 woven cloak)
 */
export function buildMageRig(
  textures: ArenaTextures,
  primaryHex: string,
  accentHex: string,
  facingSign: 1 | -1, // -1 faces -Z (Player), +1 faces +Z (Enemy)
): MageRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Contact shadow disc grounded at y = 0.015
  const shadowGeo = trackGeo(new THREE.CircleGeometry(1.18, 24));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.016;
  root.add(shadowDisc);

  // Materials with deliberate roughness separation (>= 0.25 delta)
  const robeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(primaryHex).multiplyScalar(0.45),
      roughness: 0.84,
      metalness: 0.06,
    }),
  );

  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c3344,
      roughness: 0.34,
      metalness: 0.78,
    }),
  );

  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentHex),
      emissive: new THREE.Color(accentHex),
      emissiveIntensity: 0.45,
      roughness: 0.26,
      metalness: 0.82,
    }),
  );

  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentHex),
      emissive: new THREE.Color(accentHex),
      emissiveIntensity: 1.4,
      roughness: 0.14,
      metalness: 0.2,
    }),
  );

  // 1. Primary Silhouette: Flared Arcane Battle Robe Skirt (LatheGeometry)
  const robePoints = [
    new THREE.Vector2(0.76, 0.02),
    new THREE.Vector2(0.64, 0.35),
    new THREE.Vector2(0.46, 0.95),
    new THREE.Vector2(0.38, 1.38),
    new THREE.Vector2(0.44, 1.88),
    new THREE.Vector2(0.28, 2.08),
  ];
  const robeGeo = trackGeo(new THREE.LatheGeometry(robePoints, 16));
  const robeMesh = new THREE.Mesh(robeGeo, robeMat);
  robeMesh.castShadow = true;
  robeMesh.receiveShadow = true;
  bodyGroup.add(robeMesh);

  // 2. Armored Cuirass & Sash Trim
  const chestGeo = trackGeo(new THREE.CylinderGeometry(0.41, 0.34, 0.68, 10));
  const chestMesh = new THREE.Mesh(chestGeo, armorMat);
  chestMesh.position.y = 1.66;
  chestMesh.castShadow = true;
  bodyGroup.add(chestMesh);

  const beltGeo = trackGeo(new THREE.TorusGeometry(0.39, 0.055, 8, 16));
  beltGeo.rotateX(Math.PI / 2);
  const beltMesh = new THREE.Mesh(beltGeo, accentMat);
  beltMesh.position.y = 1.34;
  bodyGroup.add(beltMesh);

  // 3. Mantle & Twin Shoulder Pauldrons
  const pauldronGeo = trackGeo(new THREE.SphereGeometry(0.28, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65));
  for (const sideSign of [-1, 1]) {
    const pauldron = new THREE.Mesh(pauldronGeo, armorMat);
    pauldron.position.set(sideSign * 0.52, 1.92, 0);
    pauldron.rotation.z = -sideSign * 0.35;
    pauldron.castShadow = true;
    bodyGroup.add(pauldron);

    const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.028, 6, 14)), accentMat);
    rim.position.set(sideSign * 0.55, 1.86, 0);
    rim.rotation.x = Math.PI / 2;
    rim.rotation.y = sideSign * 0.35;
    bodyGroup.add(rim);
  }

  // 4. Hooded Head & Luminous Arcane Visor
  const hoodGeo = trackGeo(new THREE.ConeGeometry(0.34, 0.58, 12));
  const hood = new THREE.Mesh(hoodGeo, robeMat);
  hood.position.set(0, 2.38, -facingSign * 0.04);
  hood.rotation.x = -facingSign * 0.16;
  hood.castShadow = true;
  bodyGroup.add(hood);

  const headGeo = trackGeo(new THREE.SphereGeometry(0.21, 12, 10));
  const head = new THREE.Mesh(headGeo, armorMat);
  head.position.set(0, 2.26, 0);
  bodyGroup.add(head);

  const visorGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.065, 0.08));
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 2.27, facingSign * 0.18);
  bodyGroup.add(visor);

  // 5. Dual Casting Arms (pivot at shoulder)
  const armGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 0.66, 8));
  const gauntletGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.085, 0.24, 8));

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.56, 1.86, 0);
  const leftSleeve = new THREE.Mesh(armGeo, robeMat);
  leftSleeve.position.set(0, -0.32, 0);
  leftArm.add(leftSleeve);
  const leftGauntlet = new THREE.Mesh(gauntletGeo, accentMat);
  leftGauntlet.position.set(0, -0.62, facingSign * 0.08);
  leftArm.add(leftGauntlet);
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.56, 1.86, 0);
  const rightSleeve = new THREE.Mesh(armGeo, robeMat);
  rightSleeve.position.set(0, -0.32, 0);
  rightArm.add(rightSleeve);
  const rightGauntlet = new THREE.Mesh(gauntletGeo, accentMat);
  rightGauntlet.position.set(0, -0.62, facingSign * 0.08);
  rightArm.add(rightGauntlet);
  bodyGroup.add(rightArm);

  // 6. Floating Arcane Catalyst Staff / Crystal beside right hand
  const catalystGroup = new THREE.Group();
  catalystGroup.position.set(0.88, 1.75, facingSign * 0.25);
  const staffRod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.028, 0.022, 1.75, 8)), armorMat);
  catalystGroup.add(staffRod);
  const catalystOrb = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.18, 0)), visorMat);
  catalystOrb.position.y = 1.05;
  catalystGroup.add(catalystOrb);
  const staffRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.02, 6, 18)), accentMat);
  staffRing.position.y = 1.05;
  catalystGroup.add(staffRing);
  bodyGroup.add(catalystGroup);

  // 7. Levitating Back Astrolabe Halo Ring
  const haloRing = new THREE.Group();
  haloRing.position.set(0, 1.88, -facingSign * 0.56);
  const outerHalo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.86, 0.026, 8, 32)), accentMat);
  haloRing.add(outerHalo);
  const innerHalo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.58, 0.018, 6, 24)), armorMat);
  haloRing.add(innerHalo);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const node = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.075, 0)), visorMat);
    node.position.set(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0);
    haloRing.add(node);
  }
  bodyGroup.add(haloRing);

  // 8. Live Charge Preview Orb in front of caster hands
  const chargeOrbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.8,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.92,
    }),
  );
  const chargeOrb = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.28, 1)), chargeOrbMat);
  chargeOrb.position.set(0, 1.72, facingSign * 1.12);
  chargeOrb.visible = false;
  bodyGroup.add(chargeOrb);

  const chargeRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.4,
      transparent: true,
      opacity: 0.85,
    }),
  );
  const chargeRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.52, 0.026, 8, 28)), chargeRingMat);
  chargeRing.position.set(0, 1.72, facingSign * 1.12);
  chargeRing.visible = false;
  bodyGroup.add(chargeRing);

  return {
    root,
    bodyGroup,
    haloRing,
    catalystOrb,
    chargeOrb,
    chargeRing,
    rightArm,
    leftArm,
    visorMat,
    accentMat,
    robeMat,
    chargeOrbMat,
    chargeRingMat,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

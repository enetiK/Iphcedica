import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BARRIER_RADIUS,
  BattleState,
  EnemyUnit,
  PLAYER_Z,
  PersistentShield,
  ProjectileSpell,
  SHIELD_OFFSET_Z,
  Side,
  TimedBarrier,
  VfxEvent,
  stepBattleSimulation,
} from '../engine/battleSim';
import { ArenaId } from '../engine/arenaTerrain';
import { ELEMENT_BY_ID, ElementId } from '../engine/iphcedicaData';
import { soundEngine } from '../engine/sound';
import { speechChantEngine } from '../engine/speechChant';
import { BuiltArena, buildBattleArena } from './arenaBuilder';
import { MageRig, buildMageRig } from './mageBuilder';
import { ArenaTextures, createArenaTextures, disposeArenaTextures } from './textures';

export type CameraPreset = 'shoulder' | 'broadside' | 'overhead';

export interface ProjectedCallout {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
}

export interface ProjectedTelegraph {
  visible: boolean;
  x: number;
  y: number;
  incantation: string;
  elementName: string;
  color: string;
  progress: number; // 0..1
}

export interface ProjectedEnemyBadge {
  id: number;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  visible: boolean;
  focused: boolean;
  castingColor?: string;
  castingProgress?: number;
}

export interface SceneHudBridge {
  onHudSync: () => void;
  onProjectedUpdate: (
    telegraph: ProjectedTelegraph,
    callouts: ProjectedCallout[],
    enemyBadges: ProjectedEnemyBadge[],
  ) => void;
}

// Reusable scratch math objects (Zero GC inside render loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scaleVec = new THREE.Vector3();
const _color = new THREE.Color();

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

interface ShockwaveSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  maxScale: number;
}

interface FloatingCallout3D {
  id: number;
  pos: THREE.Vector3;
  text: string;
  color: string;
  age: number;
  maxAge: number;
}

interface ProjectileVisual {
  group: THREE.Group;
  core: THREE.Mesh;
  shell: THREE.Mesh;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  shellMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  element: ElementId;
}

interface ShieldVisual {
  group: THREE.Group;
  plateMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
}

interface BarrierVisual {
  group: THREE.Group;
  domeMat: THREE.MeshStandardMaterial;
  wireMat: THREE.MeshBasicMaterial;
}

interface EnemyVisualEntry {
  rig: MageRig;
  losRing: THREE.Mesh;
  losRingMat: THREE.MeshBasicMaterial;
  focusRing: THREE.Mesh;
  focusRingMat: THREE.MeshBasicMaterial;
  primaryColor: string;
  accentColor: string;
}

interface LootVisual {
  group: THREE.Group;
  crystal: THREE.Mesh;
  halo: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  haloMat: THREE.MeshBasicMaterial;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class BattlefieldScene {
  private container: HTMLElement;
  private stateRef: { current: BattleState };
  private bridge: SceneHudBridge;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private fog: THREE.FogExp2;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private textures: ArenaTextures;
  private arena: BuiltArena;
  private playerMage: MageRig;
  private enemyVisuals = new Map<number, EnemyVisualEntry>();

  private spellLightA: THREE.PointLight;
  private spellLightB: THREE.PointLight;

  // Dynamic entity visual maps
  private projectileVisuals = new Map<number, ProjectileVisual>();
  private shieldVisuals = new Map<number, ShieldVisual>();
  private barrierVisuals: Record<Side, BarrierVisual | null> = { player: null, enemy: null };
  private lootVisuals = new Map<number, LootVisual>();
  private lootCrystalGeo!: THREE.OctahedronGeometry;
  private lootHaloGeo!: THREE.RingGeometry;

  // Shared geometries for projectiles/shields/barriers
  private sharedGeos: Record<string, THREE.BufferGeometry> = {};

  // Pooled particle system (260 instanced sparks/motes)
  private readonly particleCap = 260;
  private particles: ParticleSlot[] = [];
  private particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;

  // Pooled shockwave rings (16 rings for multi-enemy + 360° AoE shockwaves)
  private shockwaves: ShockwaveSlot[] = [];
  private callouts3D: FloatingCallout3D[] = [];
  private calloutId = 1;

  // Camera state
  public cameraPreset: CameraPreset = 'shoulder';
  private camPos = new THREE.Vector3(14, 10, 18);
  private camLook = new THREE.Vector3(0, 1.8, 0);
  private titleOrbitAngle = 0.55;

  // Loop state
  private disposed = false;
  private frameId = 0;
  private lastTimeMs = 0;
  private elapsedClock = 0;
  private hudSyncAccum = 0;
  private lastArenaId: ArenaId = 'sanctuary';
  private lastSpatialN = -1;
  private lastPhase = '';

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    stateRef: { current: BattleState },
    bridge: SceneHudBridge,
  ) {
    this.container = container;
    this.stateRef = stateRef;
    this.bridge = bridge;
    this.isSoftwareGl = detectSoftwareGl();

    // 1. Renderer setup with ACESFilmicToneMapping & Software-GL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'battlefield-canvas');
    container.appendChild(this.renderer.domElement);

    // WebGL context loss guard
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    // 2. Scene, Horizon-Matched Fog & Studio RoomEnvironment IBL
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#131926');
    const initArena = this.stateRef.current.arenaId;
    this.fog = new THREE.FogExp2(
      initArena === 'woodland' || initArena === 'wilderness' ? '#162129' : '#181f30',
      initArena === 'wilderness' ? 0.0175 : initArena === 'woodland' ? 0.0068 : 0.0145,
    );
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3. Camera
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.25, 420);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // 4. Balanced 3-Point Warm/Cool Lighting Rig
    const hemi = new THREE.HemisphereLight(0x88b2e8, 0x2a211a, 0.78);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffdfb5, 2.05);
    keyLight.position.set(16, 26, 14);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 85;
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);
    this.scene.add(keyLight.target);
    this.keyLight = keyLight;

    const rimLight = new THREE.DirectionalLight(0x7cb6ff, 0.9);
    rimLight.position.set(-18, 12, -20);
    this.scene.add(rimLight);

    // 2 Dynamic unshadowed PointLights for active spells/clashes
    this.spellLightA = new THREE.PointLight(0x38bdf8, 0, 16, 1.8);
    this.spellLightB = new THREE.PointLight(0xf97316, 0, 16, 1.8);
    this.scene.add(this.spellLightA, this.spellLightB);

    // 5. Textures & Outdoor Sanctuary Arena
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createArenaTextures(maxAniso);
    this.lastArenaId = this.stateRef.current.arenaId;
    this.arena = buildBattleArena(this.textures, this.lastArenaId);
    this.scene.add(this.arena.group);

    // 6. Shared Spell & Reticle Geometries (initialized before syncing enemy rigs)
    this.initSharedGeometries();

    // 7. Composite Duelists
    this.playerMage = buildMageRig(this.textures, '#2b4d7e', '#38bdf8', -1);
    this.playerMage.root.position.set(0, 0, PLAYER_Z);
    this.scene.add(this.playerMage.root);

    this.syncEnemyVisuals(this.stateRef.current);

    // 8. Pooled Instanced Particles
    const pGeo = new THREE.OctahedronGeometry(0.11, 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.particleCap);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    for (let i = 0; i < this.particleCap; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        size: 0,
        r: 1,
        g: 1,
        b: 1,
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setRGB(1, 1, 1));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    // 9. Pooled Shockwave Rings
    const swGeo = new THREE.TorusGeometry(1.0, 0.065, 8, 32);
    this.sharedGeos.shockwave = swGeo;
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(swGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwaves.push({ mesh, mat, active: false, age: 0, life: 0.4, maxScale: 3 });
    }

    // Seed ambient sanctuary motes
    for (let i = 0; i < 28; i++) {
      this.spawnAmbientMote(true);
    }

    // Pre-warm shaders on GPU only
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 10. Live ResizeObserver
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Start paced loop
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private initSharedGeometries() {
    this.sharedGeos.coreSphere = new THREE.IcosahedronGeometry(0.42, 1);
    this.sharedGeos.shellOcta = new THREE.OctahedronGeometry(0.75, 0);
    this.sharedGeos.shellDodeca = new THREE.DodecahedronGeometry(0.72, 0);
    this.sharedGeos.shellCone = new THREE.ConeGeometry(0.55, 1.35, 6);
    this.sharedGeos.shellTorus = new THREE.TorusGeometry(0.72, 0.16, 8, 20);
    this.sharedGeos.shellSphere = new THREE.SphereGeometry(0.68, 14, 12);
    this.sharedGeos.wakeRing = new THREE.TorusGeometry(0.88, 0.04, 6, 22);

    // Curved shield arc plate
    this.sharedGeos.shieldArc = new THREE.CylinderGeometry(
      2.6,
      2.6,
      2.3,
      14,
      1,
      true,
      -Math.PI * 0.24,
      Math.PI * 0.48,
    );
    const rimGeo = new THREE.TorusGeometry(2.6, 0.045, 6, 18, Math.PI * 0.48);
    rimGeo.rotateZ(Math.PI / 2 - Math.PI * 0.24);
    rimGeo.rotateX(Math.PI / 2);
    this.sharedGeos.shieldRimTop = rimGeo;

    // Timed unbreakable barrier faceted dome
    this.sharedGeos.barrierDome = new THREE.IcosahedronGeometry(BARRIER_RADIUS, 1);

    // 360° LOS & Focus ground lock reticles for multi-enemy Skirmish readability
    const losRingGeo = new THREE.RingGeometry(1.06, 1.24, 24);
    losRingGeo.rotateX(-Math.PI / 2);
    this.sharedGeos.losRing = losRingGeo;

    const focusRingGeo = new THREE.RingGeometry(0.76, 0.92, 24);
    focusRingGeo.rotateX(-Math.PI / 2);
    this.sharedGeos.focusRing = focusRingGeo;

    this.lootCrystalGeo = new THREE.OctahedronGeometry(0.42, 0);
    this.lootHaloGeo = new THREE.RingGeometry(0.55, 0.78, 24);
    this.lootHaloGeo.rotateX(-Math.PI / 2);
  }

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = window.requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 75);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    hex: string,
  ) {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particleCap;
    _color.set(hex);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = life;
    slot.size = size;
    slot.r = _color.r;
    slot.g = _color.g;
    slot.b = _color.b;
  }

  private spawnAmbientMote(randomAge = false) {
    const angle = Math.random() * Math.PI * 2;
    const rad = 5 + Math.random() * 14;
    const x = Math.cos(angle) * rad;
    const z = Math.sin(angle) * rad;
    const y = 0.5 + Math.random() * 5.5;
    this.spawnParticle(
      x,
      y,
      z,
      (Math.random() - 0.5) * 0.25,
      0.2 + Math.random() * 0.35,
      (Math.random() - 0.5) * 0.25,
      3.5 + Math.random() * 3.0,
      0.45 + Math.random() * 0.45,
      Math.random() > 0.4 ? '#f5d782' : '#7dd3fc',
    );
    if (randomAge) {
      const idx = (this.particleCursor + this.particleCap - 1) % this.particleCap;
      this.particles[idx].age = Math.random() * this.particles[idx].life;
    }
  }

  private spawnBurst(x: number, y: number, z: number, hex: string, count: number, speed: number, size: number) {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speed * (0.45 + Math.random() * 0.85);
      this.spawnParticle(
        x,
        y,
        z,
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd * 0.75 + 0.8,
        Math.sin(phi) * Math.sin(theta) * spd,
        0.38 + Math.random() * 0.45,
        size * (0.7 + Math.random() * 0.8),
        hex,
      );
    }
  }

  private spawnShockwave(x: number, y: number, z: number, hex: string, maxScale: number, horizontal = false) {
    const slot = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    slot.active = true;
    slot.age = 0;
    slot.life = 0.42;
    slot.maxScale = maxScale;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(horizontal ? Math.PI / 2 : 0, 0, 0);
    slot.mesh.scale.setScalar(0.3);
    slot.mat.color.set(hex);
    slot.mat.opacity = 0.92;
  }

  private processVfxEvents(events: VfxEvent[]) {
    for (const ev of events) {
      const spec = ELEMENT_BY_ID[ev.element];
      soundEngine.playVfxEvent(ev.type, ev.element, ev.intensity);

      if (ev.type === 'cast') {
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 10, 3.6, 0.95);
        this.spawnShockwave(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 1.4 + ev.intensity * 0.5, false);
      } else if (ev.type === 'aoe_cast') {
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 28, 7.6, 1.35);
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, '#f5d782', 14, 5.5, 1.15);
        this.spawnShockwave(ev.pos.x, ev.pos.y - 0.85, ev.pos.z, '#f5d782', 5.2, true);
        this.spawnShockwave(ev.pos.x, ev.pos.y - 0.75, ev.pos.z, spec.colorHex, 11.5, true);
        this.spawnShockwave(ev.pos.x, ev.pos.y - 0.65, ev.pos.z, spec.coreHex, 18.0, true);
        if (ev.label) {
          this.pushCallout(ev.pos.x, ev.pos.y + 1.4, ev.pos.z, ev.label, '#f5d782');
        }
      } else if (ev.type === 'shield_deploy') {
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 14, 3.0, 1.0);
        this.spawnShockwave(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 2.4, false);
      } else if (ev.type === 'barrier_deploy') {
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 18, 4.2, 1.1);
        this.spawnShockwave(ev.pos.x, 0.15, ev.pos.z, spec.colorHex, 3.2, true);
      } else if (ev.type === 'clash' || ev.type === 'shield_break' || ev.type === 'shield_hit') {
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 22, 6.2, 1.35);
        if (ev.secondaryElement) {
          this.spawnBurst(
            ev.pos.x,
            ev.pos.y,
            ev.pos.z,
            ELEMENT_BY_ID[ev.secondaryElement].colorHex,
            14,
            5.0,
            1.1,
          );
        }
        this.spawnShockwave(ev.pos.x, ev.pos.y, ev.pos.z, spec.coreHex, 2.5 + ev.intensity * 1.1, false);
        if (ev.label) {
          this.pushCallout(ev.pos.x, ev.pos.y + 1.0, ev.pos.z, ev.label, spec.colorHex);
        }
      } else if (ev.type === 'barrier_filter') {
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 16, 4.5, 1.0);
        this.spawnShockwave(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 2.6, false);
        if (ev.label) {
          this.pushCallout(ev.pos.x, ev.pos.y + 1.1, ev.pos.z, ev.label, spec.colorHex);
        }
      } else if (ev.type === 'obstacle_hit') {
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 16, 5.2, 1.15);
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, '#94a3b8', 10, 3.8, 0.9);
        this.spawnShockwave(ev.pos.x, ev.pos.y, ev.pos.z, spec.coreHex, 2.0, false);
        if (ev.label) {
          this.pushCallout(ev.pos.x, ev.pos.y + 0.9, ev.pos.z, ev.label, '#cbd5e1');
        }
      } else if (ev.type === 'body_hit') {
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, spec.colorHex, 26, 7.0, 1.45);
        this.spawnShockwave(ev.pos.x, ev.pos.y, ev.pos.z, '#ffffff', 3.4, true);
        if (ev.label) {
          this.pushCallout(ev.pos.x, ev.pos.y + 1.5, ev.pos.z, ev.label, '#f87171');
        }
      } else if (
        ev.type === 'counter_noi' ||
        ev.type === 'counter_rutesia' ||
        ev.type === 'counter_mittis' ||
        ev.type === 'counter_zelis'
      ) {
        const ringColor =
          ev.type === 'counter_zelis'
            ? '#f5d782'
            : ev.type === 'counter_rutesia'
              ? '#34d399'
              : ev.type === 'counter_mittis'
                ? '#c084fc'
                : '#e0f2fe';
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, ringColor, 24, 6.4, 1.3);
        this.spawnShockwave(ev.pos.x, ev.pos.y, ev.pos.z, ringColor, 3.1, false);
        this.spawnShockwave(ev.pos.x, ev.pos.y, ev.pos.z, '#ffffff', 2.2, true);
        if (ev.label) {
          this.pushCallout(ev.pos.x, ev.pos.y + 1.1, ev.pos.z, ev.label, ringColor);
        }
      } else if (ev.type === 'heal_pickup') {
        this.spawnBurst(ev.pos.x, ev.pos.y, ev.pos.z, '#34d399', 20, 4.6, 1.15);
        this.spawnBurst(ev.pos.x, ev.pos.y + 0.3, ev.pos.z, '#a7f3d0', 10, 3.2, 0.9);
        this.spawnShockwave(ev.pos.x, Math.max(0.15, ev.pos.y - 0.5), ev.pos.z, '#34d399', 2.4, true);
        if (ev.label) {
          this.pushCallout(ev.pos.x, ev.pos.y + 1.25, ev.pos.z, ev.label, '#6ee7b7');
        }
      }
    }
    events.length = 0;
  }

  private pushCallout(x: number, y: number, z: number, text: string, color: string) {
    this.callouts3D.push({
      id: this.calloutId++,
      pos: new THREE.Vector3(x, y, z),
      text,
      color,
      age: 0,
      maxAge: 1.35,
    });
    if (this.callouts3D.length > 5) {
      this.callouts3D.shift();
    }
  }

  private getOrCreateProjectileVisual(p: ProjectileSpell): ProjectileVisual {
    const existing = this.projectileVisuals.get(p.id);
    if (existing) return existing;

    const spec = ELEMENT_BY_ID[p.element];
    const group = new THREE.Group();

    const coreMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.coreHex),
      emissive: new THREE.Color(spec.colorHex),
      emissiveIntensity: 2.2,
      roughness: 0.1,
      metalness: 0.1,
    });
    const core = new THREE.Mesh(this.sharedGeos.coreSphere, coreMat);
    group.add(core);

    let shellGeo = this.sharedGeos.shellOcta;
    if (p.element === 'fire' || p.element === 'water' || p.element === 'dark') {
      shellGeo = this.sharedGeos.shellSphere;
    } else if (p.element === 'earth') {
      shellGeo = this.sharedGeos.shellDodeca;
    } else if (p.element === 'wind') {
      shellGeo = this.sharedGeos.shellTorus;
    } else if (p.element === 'ice' || p.element === 'lightning') {
      shellGeo = this.sharedGeos.shellCone;
    }

    const shellMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.colorHex),
      emissive: new THREE.Color(spec.emissiveHex),
      emissiveIntensity: 1.35,
      roughness: p.element === 'earth' ? 0.72 : 0.18,
      metalness: p.element === 'lightning' || p.element === 'light' ? 0.65 : 0.2,
      transparent: true,
      opacity: p.element === 'earth' ? 0.95 : 0.68,
    });
    const shell = new THREE.Mesh(shellGeo, shellMat);
    if (shellGeo === this.sharedGeos.shellCone) {
      shell.rotation.x = p.owner === 'player' ? -Math.PI / 2 : Math.PI / 2;
    }
    group.add(shell);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(spec.coreHex),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.sharedGeos.wakeRing, ringMat);
    group.add(ring);

    this.scene.add(group);
    const vis: ProjectileVisual = { group, core, shell, ring, coreMat, shellMat, ringMat, element: p.element };
    this.projectileVisuals.set(p.id, vis);
    return vis;
  }

  private getOrCreateShieldVisual(sh: PersistentShield): ShieldVisual {
    const existing = this.shieldVisuals.get(sh.id);
    if (existing) return existing;

    const spec = ELEMENT_BY_ID[sh.element];
    const group = new THREE.Group();

    const plateMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.colorHex),
      emissive: new THREE.Color(spec.emissiveHex),
      emissiveIntensity: 0.9,
      map: this.textures.shieldPattern,
      transparent: true,
      opacity: 0.62,
      roughness: 0.16,
      metalness: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const plate = new THREE.Mesh(this.sharedGeos.shieldArc, plateMat);
    plate.renderOrder = 4;
    group.add(plate);

    const rimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.coreHex),
      emissive: new THREE.Color(spec.colorHex),
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.7,
    });
    const topRim = new THREE.Mesh(this.sharedGeos.shieldRimTop, rimMat);
    topRim.position.y = 1.15;
    group.add(topRim);

    const botRim = new THREE.Mesh(this.sharedGeos.shieldRimTop, rimMat);
    botRim.position.y = -1.15;
    group.add(botRim);

    this.scene.add(group);
    const vis: ShieldVisual = { group, plateMat, rimMat };
    this.shieldVisuals.set(sh.id, vis);
    return vis;
  }

  private syncBarrierVisual(
    side: Side,
    barrier: TimedBarrier | null,
    mageX: number,
    mageY: number,
    mageZ: number,
    t: number,
  ) {
    const existing = this.barrierVisuals[side];
    if (!barrier) {
      if (existing) {
        this.scene.remove(existing.group);
        existing.domeMat.dispose();
        existing.wireMat.dispose();
        this.barrierVisuals[side] = null;
      }
      return;
    }

    let vis = existing;
    const spec = ELEMENT_BY_ID[barrier.element];
    if (!vis) {
      const group = new THREE.Group();
      const domeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.colorHex),
        emissive: new THREE.Color(spec.emissiveHex),
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.22,
        roughness: 0.12,
        metalness: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const dome = new THREE.Mesh(this.sharedGeos.barrierDome, domeMat);
      dome.renderOrder = 6;
      group.add(dome);

      const wireMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(spec.coreHex),
        wireframe: true,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const wire = new THREE.Mesh(this.sharedGeos.barrierDome, wireMat);
      wire.scale.setScalar(1.015);
      wire.renderOrder = 7;
      group.add(wire);

      this.scene.add(group);
      vis = { group, domeMat, wireMat };
      this.barrierVisuals[side] = vis;
    }

    vis.group.position.set(mageX, mageY + 1.55, mageZ);
    vis.group.rotation.y = t * 0.45 * (side === 'player' ? 1 : -1);
    const flash = barrier.hitFlash;
    const readyScale = barrier.deployDelay > 0 ? 0.55 : 1.0;
    vis.group.scale.setScalar(readyScale * (1 + flash * 0.08));
    vis.domeMat.color.set(spec.colorHex);
    vis.domeMat.emissive.set(spec.emissiveHex);
    vis.domeMat.emissiveIntensity = 0.6 + flash * 2.2;
    vis.domeMat.opacity = 0.2 + flash * 0.26;
    vis.wireMat.color.set(spec.coreHex);
    vis.wireMat.opacity = 0.42 + flash * 0.5;
  }

  private createEnemyVisual(unit: EnemyUnit): EnemyVisualEntry {
    const rig = buildMageRig(this.textures, unit.primaryColor, unit.accentColor, 1);
    const scale =
      unit.role === 'scout'
        ? 0.9
        : unit.role === 'acolyte'
          ? 0.95
          : unit.role === 'warden'
            ? 1.05
            : 1.0;
    rig.root.scale.setScalar(scale);
    rig.root.position.set(unit.pos.x, unit.pos.y, unit.pos.z);
    this.scene.add(rig.root);

    const losRingMat = new THREE.MeshBasicMaterial({
      color: 0xf5d782,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const losRing = new THREE.Mesh(this.sharedGeos.losRing, losRingMat);
    losRing.visible = false;
    losRing.renderOrder = 3;
    this.scene.add(losRing);

    const focusRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const focusRing = new THREE.Mesh(this.sharedGeos.focusRing, focusRingMat);
    focusRing.visible = false;
    focusRing.renderOrder = 3;
    this.scene.add(focusRing);

    return {
      rig,
      losRing,
      losRingMat,
      focusRing,
      focusRingMat,
      primaryColor: unit.primaryColor,
      accentColor: unit.accentColor,
    };
  }

  private syncEnemyVisuals(state: BattleState) {
    const liveIds = new Set<number>();
    const visibleSet = new Set<number>(state.visibleEnemyIds);
    const isSkirmish = state.mode === 'skirmish' || state.mode === 'adventure' || state.enemies.length > 1;

    for (const unit of state.enemies) {
      liveIds.add(unit.id);
      let entry = this.enemyVisuals.get(unit.id);
      if (!entry) {
        entry = this.createEnemyVisual(unit);
        this.enemyVisuals.set(unit.id, entry);
      } else if (
        entry.primaryColor !== unit.primaryColor ||
        entry.accentColor !== unit.accentColor
      ) {
        entry.primaryColor = unit.primaryColor;
        entry.accentColor = unit.accentColor;
        entry.rig.robeMat.color.set(unit.primaryColor).multiplyScalar(0.45);
        entry.rig.accentMat.color.set(unit.accentColor);
        entry.rig.accentMat.emissive.set(unit.accentColor);
        entry.rig.visorMat.color.set(unit.accentColor);
        entry.rig.visorMat.emissive.set(unit.accentColor);
      }

      const toPx = state.player.pos.x - unit.pos.x;
      const toPz = state.player.pos.z - unit.pos.z;
      const enemyYaw = Math.atan2(toPx, toPz);

      const tele = unit.telegraph ?? (unit.id === state.focusedEnemyId ? state.enemyTelegraph : null);
      this.updateMageVisual(
        entry.rig,
        unit.pos.x,
        unit.pos.y,
        unit.pos.z,
        enemyYaw,
        unit.hitFlash,
        unit.castPulse,
        unit.koProgress,
        tele ? tele.element : null,
        tele ? tele.ain : 0,
        1,
      );

      // 360° LOS & Focus ground reticles
      const alive = unit.hp > 0;
      const inLos = alive && visibleSet.has(unit.id);
      const isFocused = alive && unit.id === state.focusedEnemyId;

      entry.losRing.visible = state.phase === 'playing' && isSkirmish && inLos;
      if (entry.losRing.visible) {
        entry.losRing.position.set(unit.pos.x, unit.pos.y + 0.08, unit.pos.z);
        const pulse = 1.0 + Math.sin(this.elapsedClock * 5.2 + unit.id) * 0.06;
        entry.losRing.scale.setScalar(pulse);
        entry.losRingMat.opacity = state.charge.element ? 0.85 : 0.48;
      }

      entry.focusRing.visible = state.phase === 'playing' && isSkirmish && isFocused;
      if (entry.focusRing.visible) {
        entry.focusRing.position.set(unit.pos.x, unit.pos.y + 0.1, unit.pos.z);
        entry.focusRing.rotation.z = this.elapsedClock * 1.4;
      }
    }

    for (const [id, entry] of this.enemyVisuals.entries()) {
      if (!liveIds.has(id)) {
        this.scene.remove(entry.rig.root);
        this.scene.remove(entry.losRing);
        this.scene.remove(entry.focusRing);
        entry.rig.dispose();
        entry.losRingMat.dispose();
        entry.focusRingMat.dispose();
        this.enemyVisuals.delete(id);
      }
    }
  }

  private syncEnvironmentTheme(state: BattleState) {
    // Hot-swap 3D Arena layout when user selects Sanctuary / Pillars / Terraces / Woodland
    if (this.lastArenaId !== state.arenaId) {
      this.lastArenaId = state.arenaId;
      this.scene.remove(this.arena.group);
      this.arena.dispose();
      this.arena = buildBattleArena(this.textures, state.arenaId);
      this.scene.add(this.arena.group);
      this.fog.density =
        state.arenaId === 'wilderness'
          ? 0.0175
          : state.arenaId === 'woodland'
            ? 0.0068
            : 0.0145;
      this.fog.color.set(
        state.arenaId === 'woodland' || state.arenaId === 'wilderness' ? '#162129' : '#181f30',
      );
      // Force spatial ring theme re-apply on freshly built arena
      this.lastSpatialN = -1;
    }

    // Keep shadow frustum centered around player on wide woodland stage
    if (state.arenaId === 'woodland' || state.arenaId === 'wilderness') {
      this.keyLight.target.position.set(state.player.pos.x, state.player.pos.y, state.player.pos.z);
      this.keyLight.position.set(
        state.player.pos.x + 18,
        state.player.pos.y + 30,
        state.player.pos.z + 16,
      );
    } else {
      this.keyLight.target.position.set(0, 0, 0);
      this.keyLight.position.set(16, 26, 14);
    }

    // Sync Arena Spatial Ring & Spire Crystals with ERI spatial interference coefficient n
    if (this.lastSpatialN !== state.spatialN) {
      this.lastSpatialN = state.spatialN;
      if (state.spatialN < 0.8) {
        this.arena.spatialRingMat.color.set('#34d399');
        this.arena.spatialRingMat.emissive.set('#059669');
        this.arena.spireCrystalMat.emissive.set('#10b981');
      } else if (state.spatialN > 1.4) {
        this.arena.spatialRingMat.color.set('#f97316');
        this.arena.spatialRingMat.emissive.set('#c2410c');
        this.arena.spireCrystalMat.emissive.set('#ef4444');
      } else {
        this.arena.spatialRingMat.color.set('#f5d782');
        this.arena.spatialRingMat.emissive.set('#c9963b');
        this.arena.spireCrystalMat.emissive.set('#38bdf8');
      }
    }
  }

  private getOrCreateLootVisual(drop: BattleState['lootDrops'][number]): LootVisual {
    const existing = this.lootVisuals.get(drop.id);
    if (existing) return existing;

    const group = new THREE.Group();
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.25,
      transparent: true,
      opacity: 0.92,
    });
    const crystal = new THREE.Mesh(this.lootCrystalGeo, crystalMat);
    crystal.position.y = 0.85;
    crystal.renderOrder = 5;
    group.add(crystal);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(this.lootHaloGeo, haloMat);
    halo.position.y = 0.08;
    halo.renderOrder = 3;
    group.add(halo);

    this.scene.add(group);
    const vis: LootVisual = { group, crystal, halo, crystalMat, haloMat };
    this.lootVisuals.set(drop.id, vis);
    return vis;
  }

  private syncLootVisuals(state: BattleState) {
    const liveIds = new Set<number>();
    for (const drop of state.lootDrops) {
      liveIds.add(drop.id);
      const vis = this.getOrCreateLootVisual(drop);
      const bob = Math.sin(this.elapsedClock * 3.4 + drop.id * 1.1) * 0.18;
      vis.group.position.set(drop.pos.x, drop.pos.y, drop.pos.z);
      vis.crystal.position.y = 0.9 + bob;
      vis.crystal.rotation.y = this.elapsedClock * 2.2 + drop.id;
      vis.halo.rotation.z = -this.elapsedClock * 1.4;
      const blink =
        drop.maxAgeSec - drop.ageSec < 5.0
          ? 0.35 + Math.abs(Math.sin(this.elapsedClock * 9.0)) * 0.65
          : 1.0;
      vis.crystalMat.opacity = 0.92 * blink;
      vis.haloMat.opacity = 0.68 * blink;
      vis.halo.scale.setScalar(1.0 + Math.sin(this.elapsedClock * 4.2 + drop.id) * 0.12);
    }

    for (const [id, vis] of this.lootVisuals.entries()) {
      if (!liveIds.has(id)) {
        this.scene.remove(vis.group);
        vis.crystalMat.dispose();
        vis.haloMat.dispose();
        this.lootVisuals.delete(id);
      }
    }
  }

  private tick() {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.elapsedClock += rawDt;

    const state = this.stateRef.current;

    // 1. Step pure simulation
    stepBattleSimulation(state, rawDt);

    // Check phase change for outcome fanfare & clean speech cutoff
    if (this.lastPhase !== state.phase) {
      if (state.phase === 'victory') {
        speechChantEngine.stop();
        soundEngine.playOutcome(true);
      } else if (state.phase === 'defeat') {
        speechChantEngine.stop();
        soundEngine.playOutcome(false);
      } else if (state.phase !== 'playing') {
        speechChantEngine.stop();
      }
      this.lastPhase = state.phase;
      this.bridge.onHudSync();
    }

    // Drain VFX events
    if (state.pendingVfx.length > 0) {
      this.processVfxEvents(state.pendingVfx);
    }

    // Drain spoken incantation events (e.g. enemy AI casts & bursts)
    if (state.pendingChants.length > 0) {
      const chants = state.pendingChants.splice(0);
      for (const ch of chants) {
        speechChantEngine.speakChant(ch);
      }
    }

    this.syncEnvironmentTheme(state);

    // 2. Animate Arena Obelisk Spires
    for (const spire of this.arena.floatingSpires) {
      const baseY = spire.userData.baseY as number;
      const phase = spire.userData.phase as number;
      spire.position.y = baseY + Math.sin(this.elapsedClock * 1.6 + phase) * 0.24;
      spire.rotation.y = this.elapsedClock * 0.7 + phase;
    }

    // 3. Animate Player & All Enemy Mages (dynamic facing, breathing, casting arms, hit flash, charge orb, KO fall)
    const pToEx = state.enemy.pos.x - state.player.pos.x;
    const pToEz = state.enemy.pos.z - state.player.pos.z;
    const playerYaw = Math.atan2(pToEx, pToEz) - Math.PI;

    this.updateMageVisual(
      this.playerMage,
      state.player.pos.x,
      state.player.pos.y,
      state.player.pos.z,
      playerYaw,
      state.player.hitFlash,
      state.player.castPulse,
      state.player.koProgress,
      state.charge.element,
      state.charge.ain,
      -1,
    );
    this.syncEnemyVisuals(state);

    // 4. Sync Active 3D Projectiles
    const liveProjIds = new Set<number>();
    let strongestA: ProjectileSpell | null = null;
    let strongestB: ProjectileSpell | null = null;

    for (const p of state.projectiles) {
      liveProjIds.add(p.id);
      const vis = this.getOrCreateProjectileVisual(p);
      vis.group.position.set(p.pos.x, p.pos.y, p.pos.z);

      const energyScale = Math.min(2.15, 0.52 + Math.sqrt(Math.max(0.1, p.energy)) * 0.28);
      vis.group.scale.setScalar(energyScale);
      vis.core.rotation.y = this.elapsedClock * 5.0;
      vis.core.rotation.x = this.elapsedClock * 3.5;
      vis.shell.rotation.z = this.elapsedClock * 4.2 * (p.owner === 'player' ? 1 : -1);
      vis.ring.rotation.z = -this.elapsedClock * 6.0;
      vis.ring.scale.setScalar(1.0 + Math.sin(this.elapsedClock * 14) * 0.08);

      // Trail sparks
      if (Math.random() < (this.isSoftwareGl ? 0.3 : 0.65)) {
        const spec = ELEMENT_BY_ID[p.element];
        this.spawnParticle(
          p.pos.x + (Math.random() - 0.5) * 0.35,
          p.pos.y + (Math.random() - 0.5) * 0.35,
          p.pos.z + (Math.random() - 0.5) * 0.35,
          -p.vel.x * 0.12,
          (Math.random() - 0.3) * 0.9,
          -p.vel.z * 0.12,
          0.26,
          0.65 * energyScale,
          spec.colorHex,
        );
      }

      if (!strongestA || p.energy > strongestA.energy) {
        strongestB = strongestA;
        strongestA = p;
      } else if (!strongestB || p.energy > strongestB.energy) {
        strongestB = p;
      }
    }

    for (const [id, vis] of this.projectileVisuals.entries()) {
      if (!liveProjIds.has(id)) {
        this.scene.remove(vis.group);
        vis.coreMat.dispose();
        vis.shellMat.dispose();
        vis.ringMat.dispose();
        this.projectileVisuals.delete(id);
      }
    }

    // Dynamic point lights track top 2 spells
    if (strongestA) {
      const spec = ELEMENT_BY_ID[strongestA.element];
      this.spellLightA.color.set(spec.colorHex);
      this.spellLightA.position.set(strongestA.pos.x, strongestA.pos.y + 0.4, strongestA.pos.z);
      this.spellLightA.intensity = 3.2;
    } else {
      this.spellLightA.intensity = 0;
    }
    if (strongestB) {
      const spec = ELEMENT_BY_ID[strongestB.element];
      this.spellLightB.color.set(spec.colorHex);
      this.spellLightB.position.set(strongestB.pos.x, strongestB.pos.y + 0.4, strongestB.pos.z);
      this.spellLightB.intensity = 2.6;
    } else {
      this.spellLightB.intensity = 0;
    }

    // 5. Sync Persistent Depleting Shields (up to 3 per side, facing opponent dynamically)
    const liveShieldIds = new Set<number>();
    for (const sh of state.shields) {
      liveShieldIds.add(sh.id);
      const vis = this.getOrCreateShieldVisual(sh);
      const enemyCaster =
        sh.owner === 'enemy'
          ? state.enemies.find((e) => e.id === sh.ownerUnitId) ?? state.enemy
          : state.enemy;
      const caster = sh.owner === 'player' ? state.player : enemyCaster;
      const foe = sh.owner === 'player' ? state.enemy : state.player;
      const dx = foe.pos.x - caster.pos.x;
      const dz = foe.pos.z - caster.pos.z;
      const dist = Math.hypot(dx, dz) || 1;
      const fwdX = dx / dist;
      const fwdZ = dz / dist;
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const slotOffset = sh.slotIndex === 0 ? 0 : sh.slotIndex === 1 ? -0.65 : 0.65;
      const apexDist = SHIELD_OFFSET_Z + sh.slotIndex * 0.55;
      // Shield arc sits at local +Z = 2.6, so group origin is 2.6 behind apex along fwd
      const originDist = apexDist - 2.6;

      vis.group.position.set(
        caster.pos.x + fwdX * originDist + rightX * slotOffset * 1.1,
        caster.pos.y + 1.55,
        caster.pos.z + fwdZ * originDist + rightZ * slotOffset * 1.1,
      );
      vis.group.rotation.y = Math.atan2(fwdX, fwdZ);

      const hpRatio = Math.max(0.2, Math.min(1, sh.energy / Math.max(0.1, sh.maxEnergy)));
      const readyScale = sh.deployDelay > 0 ? 0.45 : 1.0;
      vis.group.scale.set(
        readyScale * (0.72 + hpRatio * 0.34),
        readyScale * (0.65 + hpRatio * 0.42),
        readyScale,
      );
      vis.plateMat.opacity = 0.26 + hpRatio * 0.42 + sh.hitFlash * 0.25;
      vis.plateMat.emissiveIntensity = 0.75 + sh.hitFlash * 2.2;
    }

    for (const [id, vis] of this.shieldVisuals.entries()) {
      if (!liveShieldIds.has(id)) {
        this.scene.remove(vis.group);
        vis.plateMat.dispose();
        vis.rimMat.dispose();
        this.shieldVisuals.delete(id);
      }
    }

    // 6. Sync Timed Unbreakable Barriers
    this.syncBarrierVisual(
      'player',
      state.barriers.player,
      state.player.pos.x,
      state.player.pos.y,
      state.player.pos.z,
      this.elapsedClock,
    );
    this.syncBarrierVisual(
      'enemy',
      state.barriers.enemy,
      state.enemy.pos.x,
      state.enemy.pos.y,
      state.enemy.pos.z,
      this.elapsedClock,
    );

    // 6.5 Sync Adventure Loot Orbs & Follow KeyLight Shadows on Wide Wilderness
    this.syncLootVisuals(state);
    if (state.arenaId === 'wilderness' && this.keyLight) {
      this.keyLight.position.set(state.player.pos.x + 16, 26, state.player.pos.z + 14);
      this.keyLight.target.position.set(state.player.pos.x, state.player.pos.y, state.player.pos.z);
      this.keyLight.target.updateMatrixWorld();
    }

    // 7. Update Pooled Particles & Shockwaves
    this.updateParticles(rawDt);
    this.updateShockwaves(rawDt);

    // 8. Update Camera (Smooth Exponential Damping + Trauma Shake)
    this.updateCamera(state, rawDt);

    // 9. Render Scene
    this.renderer.render(this.scene, this.camera);

    // 10. Throttled HUD & Projected 3D Overlay Sync (~12Hz)
    this.hudSyncAccum += rawDt;
    if (this.hudSyncAccum >= 0.08) {
      this.hudSyncAccum = 0;
      this.bridge.onHudSync();
      this.emitProjectedOverlays(state);
    }

    this.scheduleNextFrame();
  }

  private updateMageVisual(
    rig: MageRig,
    x: number,
    y: number,
    z: number,
    yaw: number,
    hitFlash: number,
    castPulse: number,
    koProgress: number,
    chargeElement: ElementId | null,
    chargeAin: number,
    facingSign: 1 | -1,
  ) {
    rig.root.position.set(x, y, z);
    rig.root.rotation.y = yaw;

    // Idle hover/breathing & KO topple
    const breathe = Math.sin(this.elapsedClock * 2.2 + facingSign) * 0.04;
    rig.bodyGroup.position.y = breathe * (1 - koProgress);
    rig.bodyGroup.rotation.x = -facingSign * koProgress * 1.35;
    rig.bodyGroup.position.y -= koProgress * 0.45;

    // Back astrolabe halo rotation speeds up when charging
    const haloSpeed = chargeElement ? 2.4 + chargeAin * 0.4 : 0.65;
    rig.haloRing.rotation.z += haloSpeed * 0.016;
    rig.catalystOrb.rotation.y = this.elapsedClock * 1.8;

    // Casting arms raise during charge or cast pulse
    const armLift = chargeElement ? 0.85 : castPulse * 1.15;
    rig.rightArm.rotation.x = facingSign * (-0.25 - armLift);
    rig.leftArm.rotation.x = facingSign * (-0.18 - armLift * 0.85);

    // Hit emissive flash
    rig.visorMat.emissiveIntensity = 1.4 + hitFlash * 3.0;
    rig.accentMat.emissiveIntensity = 0.45 + hitFlash * 2.2 + castPulse * 0.8;

    // Charge preview orb in front of hands
    if (chargeElement && chargeAin > 0 && koProgress === 0) {
      const spec = ELEMENT_BY_ID[chargeElement];
      const orbScale = Math.min(2.1, 0.55 + chargeAin * 0.14) * (1 + Math.sin(this.elapsedClock * 11) * 0.07);
      rig.chargeOrb.visible = true;
      rig.chargeRing.visible = true;
      rig.chargeOrb.scale.setScalar(orbScale);
      rig.chargeOrb.rotation.y = this.elapsedClock * 3.8;
      rig.chargeRing.scale.setScalar(orbScale * 1.18);
      rig.chargeRing.rotation.z = -this.elapsedClock * 3.2;
      rig.chargeOrbMat.color.set(spec.coreHex);
      rig.chargeOrbMat.emissive.set(spec.colorHex);
      rig.chargeRingMat.emissive.set(spec.colorHex);
    } else {
      rig.chargeOrb.visible = false;
      rig.chargeRing.visible = false;
    }
  }

  private updateParticles(dt: number) {
    if (Math.random() < 0.14) {
      this.spawnAmbientMote(false);
    }

    for (let i = 0; i < this.particleCap; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 1.8 * dt;
      if (p.y < 0.08) {
        p.y = 0.08;
        p.vy *= -0.35;
      }
      const lifeRatio = 1 - p.age / p.life;
      const s = p.size * lifeRatio;
      _vec3A.set(p.x, p.y, p.z);
      _scaleVec.set(s, s, s);
      _quat.identity();
      _mat4.compose(_vec3A, _quat, _scaleVec);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setRGB(p.r, p.g, p.b));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateShockwaves(dt: number) {
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.age += dt;
      if (sw.age >= sw.life) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const p = sw.age / sw.life;
      const eased = 1 - Math.pow(1 - p, 3);
      sw.mesh.scale.setScalar(0.35 + eased * sw.maxScale);
      sw.mat.opacity = (1 - p) * 0.85;
    }
  }

  private updateCamera(state: BattleState, dt: number) {
    const isWide = state.arenaId === 'woodland' || state.arenaId === 'wilderness';
    if (state.phase === 'title') {
      // Smooth scenic orbital tour favoring right-side vista, calm left negative space
      this.titleOrbitAngle += dt * (isWide ? 0.12 : 0.16);
      const r = isWide ? 36.0 : 23.5;
      const baseY = isWide ? 16.5 : 9.4;
      _vec3A.set(
        Math.cos(this.titleOrbitAngle) * r,
        baseY + Math.sin(this.titleOrbitAngle * 0.7) * 1.4,
        Math.sin(this.titleOrbitAngle) * r,
      );
      _vec3B.set(isWide ? -3.0 : -2.5, isWide ? 2.6 : 2.2, isWide ? -2.0 : 0);
    } else if (isWide) {
      // Wide Woodland Village & Forest follow-cameras (W=-Z, S=+Z, A=-X, D=+X stays intuitive!)
      const px = state.player.pos.x;
      const py = state.player.pos.y;
      const pz = state.player.pos.z;
      if (this.cameraPreset === 'broadside') {
        _vec3A.set(px + 18.0, py + 14.5, pz + 12.0);
        _vec3B.set(px, py + 1.5, pz - 1.5);
      } else if (this.cameraPreset === 'overhead') {
        _vec3A.set(px, py + 31.0, pz + 13.0);
        _vec3B.set(px, py + 0.5, pz - 1.8);
      } else {
        _vec3A.set(px, py + 12.4, pz + 15.2);
        _vec3B.set(px, py + 1.4, pz - 2.4);
      }
    } else if (this.cameraPreset === 'broadside') {
      _vec3A.set(17.5, 9.6, 5.2);
      _vec3B.set(0, 1.8, -0.5);
    } else if (this.cameraPreset === 'overhead') {
      _vec3A.set(0.2, 22.0, 14.5);
      _vec3B.set(0, 0.4, -1.2);
    } else {
      // Default heroic tactical Over-Shoulder camera following WASD & 3D terrain height smoothly
      _vec3A.set(state.player.pos.x * 0.65 + 3.2, state.player.pos.y + 5.8, state.player.pos.z + 9.2);
      _vec3B.set(
        state.player.pos.x * 0.25 + state.enemy.pos.x * 0.75,
        state.player.pos.y * 0.35 + state.enemy.pos.y * 0.65 + 1.85,
        state.player.pos.z * 0.2 + state.enemy.pos.z * 0.8,
      );
    }

    const k = state.phase === 'title' ? 2.4 : isWide ? 6.0 : 5.2;
    const alpha = 1 - Math.exp(-k * dt);
    this.camPos.lerp(_vec3A, alpha);
    this.camLook.lerp(_vec3B, alpha);

    // Apply decaying trauma^2 camera shake
    const shake = state.cameraTrauma * state.cameraTrauma;
    const sx = shake > 0.001 ? Math.sin(this.elapsedClock * 53) * shake * 0.45 : 0;
    const sy = shake > 0.001 ? Math.cos(this.elapsedClock * 67) * shake * 0.35 : 0;

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private emitProjectedOverlays(state: BattleState) {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;

    // 1. Project Enemy Telegraph position above Enemy Mage
    let telegraph: ProjectedTelegraph = {
      visible: false,
      x: 0,
      y: 0,
      incantation: '',
      elementName: '',
      color: '#f5d782',
      progress: 0,
    };

    if (state.phase === 'playing' && state.enemyTelegraph) {
      _projVec.set(state.enemy.pos.x, state.enemy.pos.y + 3.65, state.enemy.pos.z);
      _projVec.project(this.camera);
      if (_projVec.z >= -1 && _projVec.z <= 1) {
        const spec = ELEMENT_BY_ID[state.enemyTelegraph.element];
        telegraph = {
          visible: true,
          x: (_projVec.x * 0.5 + 0.5) * w,
          y: (-_projVec.y * 0.5 + 0.5) * h,
          incantation: state.enemyTelegraph.incantation,
          elementName: spec.name,
          color: spec.colorHex,
          progress: 1 - Math.max(0, state.enemyTelegraph.remainingSec / Math.max(0.05, state.enemyTelegraph.totalSec)),
        };
      }
    }

    // 2. Project active 3D clash/damage callouts
    const projectedCallouts: ProjectedCallout[] = [];
    for (let i = this.callouts3D.length - 1; i >= 0; i--) {
      const c = this.callouts3D[i];
      c.age += 0.08;
      c.pos.y += 0.05;
      if (c.age >= c.maxAge) {
        this.callouts3D.splice(i, 1);
        continue;
      }
      _projVec.copy(c.pos).project(this.camera);
      if (_projVec.z >= -1 && _projVec.z <= 1) {
        projectedCallouts.push({
          id: c.id,
          x: (_projVec.x * 0.5 + 0.5) * w,
          y: (-_projVec.y * 0.5 + 0.5) * h,
          text: c.text,
          color: c.color,
          age: c.age,
          maxAge: c.maxAge,
        });
      }
    }

    // 3. Project Skirmish Enemy Overhead Mini HP & 360° LOS Badges
    const enemyBadges: ProjectedEnemyBadge[] = [];
    if (state.phase === 'playing' && (state.mode === 'skirmish' || state.mode === 'adventure' || state.enemies.length > 1)) {
      const visSet = new Set<number>(state.visibleEnemyIds);
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        _projVec.set(e.pos.x, e.pos.y + 3.05, e.pos.z);
        _projVec.project(this.camera);
        if (_projVec.z < -1 || _projVec.z > 1) continue;
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;
        if (sx < -40 || sx > w + 40 || sy < 50 || sy > h - 120) continue;
        const castSpec = e.telegraph ? ELEMENT_BY_ID[e.telegraph.element] : null;
        enemyBadges.push({
          id: e.id,
          name: e.name,
          x: sx,
          y: sy,
          hp: e.hp,
          maxHp: e.maxHp,
          visible: visSet.has(e.id),
          focused: e.id === state.focusedEnemyId,
          castingColor: castSpec?.colorHex,
          castingProgress: e.telegraph
            ? 1 - Math.max(0, e.telegraph.remainingSec / Math.max(0.05, e.telegraph.totalSec))
            : undefined,
        });
      }
    }

    this.bridge.onProjectedUpdate(telegraph, projectedCallouts, enemyBadges);
  }

  public dispose() {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    for (const vis of this.projectileVisuals.values()) {
      vis.coreMat.dispose();
      vis.shellMat.dispose();
      vis.ringMat.dispose();
    }
    this.projectileVisuals.clear();

    for (const vis of this.shieldVisuals.values()) {
      vis.plateMat.dispose();
      vis.rimMat.dispose();
    }
    this.shieldVisuals.clear();

    for (const side of ['player', 'enemy'] as const) {
      const b = this.barrierVisuals[side];
      if (b) {
        b.domeMat.dispose();
        b.wireMat.dispose();
      }
    }

    for (const entry of this.enemyVisuals.values()) {
      entry.rig.dispose();
      entry.losRingMat.dispose();
      entry.focusRingMat.dispose();
    }
    this.enemyVisuals.clear();

    for (const vis of this.lootVisuals.values()) {
      vis.crystalMat.dispose();
      vis.haloMat.dispose();
    }
    this.lootVisuals.clear();
    this.lootCrystalGeo?.dispose();
    this.lootHaloGeo?.dispose();

    for (const sw of this.shockwaves) sw.mat.dispose();
    for (const geo of Object.values(this.sharedGeos)) geo.dispose();

    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.arena.dispose();
    this.playerMage.dispose();
    disposeArenaTextures(this.textures);

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

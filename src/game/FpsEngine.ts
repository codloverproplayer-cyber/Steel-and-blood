import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  computePickupPromptAlpha,
  evaluateReloadPose,
  evaluateSprintArmPose,
} from './animations';
import { ProceduralAudio } from './audio';
import {
  applyRadialDeadzone,
  computeAdsSensitivityScale,
  computeDamageAtDistance,
  computeSpreadRad,
  sampleDiscSpread,
  stepTriggerFire,
} from './ballistics';
import {
  COVER_COLLIDERS,
  DEFAULT_WEAPON_ID,
  getQualityRenderProfile,
  M1_GARAND,
  MAX_RAIN_DROPS,
  MAX_RAIN_SPLASHES,
  PLAYER_ACCEL_AIR,
  PLAYER_ACCEL_GROUND,
  PLAYER_CROUCH_SPEED,
  PLAYER_EYE_CROUCH,
  PLAYER_EYE_STAND,
  PLAYER_GRAVITY,
  PLAYER_JUMP_SPEED,
  PLAYER_PITCH_LIMIT,
  PLAYER_RADIUS,
  PLAYER_SPRINT_FIRE_SPEED,
  PLAYER_SPRINT_SPEED,
  PLAYER_WALK_SPEED,
  SPAWN_POS,
  SPAWN_YAW,
  WEAPONS,
  WEAPON_SPAWN_POS,
} from './constants';
import {
  buildCombatDummy,
  buildFirstPersonArms,
  buildGroundWeaponShadow,
  buildM1Garand,
  buildSoldierCharacter,
  setHandCurl,
  type DummyRig,
  type FirstPersonArmsRig,
  type M1GarandRig,
  type SoldierCharacterRig,
} from './models';
import {
  applyDummyDamage,
  createInitialDummy,
  isWithinPickupRange,
  resolveHorizontalCollisions,
  resolveReload,
  stepDummyState,
} from './physics';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  ControlMode,
  DummySimState,
  GamePhase,
  HitZone,
  HudSnapshot,
  PickupPromptProjection,
  PlayerSimState,
  QualityPreset,
} from './types';

interface TracerItem {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  life: number;
  maxLife: number;
  posAttr: THREE.BufferAttribute;
}

interface SparkItem {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

interface ShellItem {
  mesh: THREE.Object3D;
  active: boolean;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPickupPrompt?: (projection: PickupPromptProjection) => void;
}

export class FpsEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private textures: ProceduralTextureSet;
  private audio = new ProceduralAudio();

  private groundWeapon: M1GarandRig;
  private groundShadow: THREE.Mesh;
  private groundWeaponPos = new THREE.Vector3(WEAPON_SPAWN_POS.x, 0, WEAPON_SPAWN_POS.z);
  private viewRig: THREE.Group;
  private viewWeapon: M1GarandRig;
  private armsRig: FirstPersonArmsRig;
  private playerBody: SoldierCharacterRig;
  private dummyRig: DummyRig;
  private coverMeshes: THREE.Mesh[] = [];
  private raycastTargets: THREE.Object3D[] = [];

  // Pre-allocated pools
  private tracers: TracerItem[] = [];
  private tracerCursor = 0;
  private sparks: SparkItem[] = [];
  private sparkInstanced: THREE.InstancedMesh;
  private sparkCursor = 0;
  private shells: ShellItem[] = [];
  private shellCursor = 0;
  private ejectedClips: ShellItem[] = [];
  private clipCursor = 0;
  private decals: THREE.Mesh[] = [];
  private decalCursor = 0;

  // Lightweight warzone atmosphere elements (fixed small pools, zero GC)
  private flags: THREE.Mesh[] = [];
  private smokePlumes: Array<{
    sprite: THREE.Sprite;
    baseX: number;
    baseZ: number;
    age: number;
    life: number;
    driftX: number;
    riseSpeed: number;
    maxScale: number;
  }> = [];
  private dustPoints: THREE.Points | null = null;
  // Pre-allocated light rain & optional ground splash pools (1 draw call each, zero GC)
  private rainDropsPos = new Float32Array(MAX_RAIN_DROPS * 3);
  private rainDropSpeed = new Float32Array(MAX_RAIN_DROPS);
  private rainGeo: THREE.BufferGeometry | null = null;
  private rainPosAttr: THREE.BufferAttribute | null = null;
  private rainLines: THREE.LineSegments | null = null;
  private rainActiveCount = 95;
  private splashInstanced: THREE.InstancedMesh | null = null;
  private splashActiveCount = 0;
  private splashState: Array<{ x: number; z: number; age: number; life: number }> = [];

  // Reusable scratch math objects (zero GC in loop)
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _mat4 = new THREE.Matrix4();
  private readonly _quat = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _flashColor = new THREE.Color(0xfff1dc);
  private readonly _baseEmissive = new THREE.Color(0x000000);
  private readonly _fwdZ = new THREE.Vector3(0, 0, 1);
  private readonly _leftShoulderCam = new THREE.Vector3(-0.44, -0.60, -0.04);
  private readonly _leftArmedElbowCam = new THREE.Vector3(-0.58, -0.46, -0.22);
  private readonly _rightShoulderCam = new THREE.Vector3(0.48, -0.56, -0.04);
  private readonly _rightReloadElbowCam = new THREE.Vector3(0.46, -0.34, -0.22);

  // Simulation state
  private phase: GamePhase = 'title';
  private player: PlayerSimState;
  private dummy: DummySimState;
  private shotsFired = 0;
  private lastHitZone: HitZone | null = null;
  private lastDamage = 0;
  private hitMarkerId = 0;
  private hitMarkerCrit = false;

  // Settings
  private quality: QualityPreset = 'low';
  private isLowEndGpu = false;
  private sensitivity = 1.0;
  private controlMode: ControlMode = 'auto';
  private isTouchDetected = false;

  // Camera & weapon feel state
  private simTime = 0;
  private bobDistance = 0;
  private footstepAccum = 0;
  private boltKick = 0;
  private weaponRecoilZ = 0;
  private weaponRecoilRotX = 0;
  private muzzleFlashTimer = 0;
  private hitstopTimer = 0;
  private shakeTrauma = 0;
  private titleOrbitTime = 0;
  private swayX = 0;
  private swayY = 0;
  private targetSwayX = 0;
  private targetSwayY = 0;
  private sprintBlend = 0;
  private sprintFireTimer = 0;
  private drawBlend = 0;
  private reloadStage = 0;
  private camRoll = 0;
  private tailHissTimer = 0;

  // Input hub & equipped weapon reference
  private readonly activeWeapon = WEAPONS[DEFAULT_WEAPON_ID] ?? M1_GARAND;
  private keys = new Set<string>();
  private fireHeld = false;
  private touchFireHeld = false;
  private triggerConsumed = false;
  private triggerQueued = false;
  private desktopAdsHeld = false;
  private touchAdsToggled = false;
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private touchMoveRaw = { x: 0, y: 0 };
  private touchSprint = false;

  // Loop & timing
  private frameId = 0;
  private isTimeoutFrame = false;
  private disposed = false;
  private lastNow = performance.now();
  private fpsSmoothed = 60;
  private hudEmitAccum = 0;
  private resizeObserver: ResizeObserver | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private contextLost = false;

  // Bound event listeners
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onWindowBlurBound: () => void;
  private readonly onVisibilityBound: () => void;
  private readonly onPointerLockChangeBound: () => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onMouseMoveBound: (e: MouseEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks, initialPhase: GamePhase = 'title') {
    this.container = container;
    this.callbacks = callbacks;
    this.phase = initialPhase;
    this.isTouchDetected =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);

    // Detect software WebGL AND weak integrated/mobile GPUs (Intel HD 600, low-end Mali/Adreno, <=4 cores)
    const gpuInfo = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!gl) return { software: true, lowEnd: true };
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        const software = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        const integrated = /Intel.*(HD|UHD|Iris\s*Graphics\s*[56])|Mali-[GT]|Adreno\s*[1-5]|PowerVR/i.test(gpu);
        const lowCores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4;
        return { software, lowEnd: software || integrated || lowCores };
      } catch {
        return { software: true, lowEnd: true };
      }
    })();
    this.isSoftwareGl = gpuInfo.software;
    this.isLowEndGpu = gpuInfo.lowEnd;
    this.quality = this.isLowEndGpu ? 'low' : 'balanced';

    this.player = this.createInitialPlayer();
    this.dummy = createInitialDummy();

    // Renderer tuned for silky FPS on Intel HD 600 & budget phones (no MSAA on integrated/software GPUs)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isLowEndGpu,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
      // Always highp: mediump (FP16) causes severe UV swimming & texture flickering on phones!
      precision: 'highp',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.applyQualitySettings(this.quality, false);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.dataset.testid = 'fps-canvas';
    canvas.setAttribute('aria-label', 'Fieldline 3D proving ground');
    this.container.appendChild(canvas);

    // Moody light-rain battlefield atmosphere (horizon mist matches overcast sky dome horizon)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ca6ad);
    this.scene.fog = new THREE.Fog(0xa3adb3, 34, 142);

    // Only build lightweight studio PMREM environment on non-low-end hardware (0ms startup + 0 lookup cost on Intel HD 600)
    if (!this.isLowEndGpu) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.44;
      pmrem.dispose();
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    // near=0.08 keeps ADS receiver/rear sight 100% solid (ground flicker is solved via 12x12 mesh + overlay lift + polygonOffset)
    this.camera = new THREE.PerspectiveCamera(M1_GARAND.hipFovDeg, width / height, 0.08, 210);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Crisp 3-point storm-break lighting (cool slate rain fill + warm low sun break + cool sky rim)
    const hemi = new THREE.HemisphereLight(0xc2d5e6, 0x4b4e3e, 1.08);
    hemi.position.set(0, 40, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffdfba, 1.72);
    this.sunLight.position.set(32, 24, 10);
    this.sunLight.target.position.set(0, 0, -8);
    this.sunLight.castShadow = !this.isLowEndGpu;
    this.sunLight.shadow.mapSize.set(512, 512);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 96;
    const sc = 30;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Shadowless cool back-left sky rim light for crisp 3D separation on wet steel, gloves & sandbags
    const rimLight = new THREE.DirectionalLight(0x94b8db, 0.58);
    rimLight.position.set(-28, 18, -22);
    rimLight.castShadow = false;
    this.scene.add(rimLight);

    // Procedural texture library
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // Build proving ground map, range markings, hills, cover walls
    this.buildWorld();

    // Build grounded M1 Garand resting cleanly above grass & lane strip (no box/tarp — soft shadow only)
    this.groundShadow = buildGroundWeaponShadow(this.textures);
    this.groundShadow.position.set(this.groundWeaponPos.x, 0.085, this.groundWeaponPos.z);
    this.scene.add(this.groundShadow);

    this.groundWeapon = buildM1Garand(this.textures, !this.isSoftwareGl);
    this.groundWeapon.root.rotation.set(0, Math.PI * 0.56, Math.PI * 0.5);
    this.groundWeapon.root.position.set(this.groundWeaponPos.x, 0.115, this.groundWeaponPos.z);
    this.groundWeapon.root.scale.setScalar(1.18);
    this.scene.add(this.groundWeapon.root);

    // Unified first-person rig holding both M1 Garand and rounded gloved hands/arms
    this.viewRig = new THREE.Group();
    this.viewRig.name = 'fp_view_rig';
    this.camera.add(this.viewRig);

    this.viewWeapon = buildM1Garand(this.textures, false, (rig) => {
      this.upgradeWeaponPoolsFromGlb(rig);
    });
    this.viewWeapon.root.visible = false;
    this.viewRig.add(this.viewWeapon.root);

    this.armsRig = buildFirstPersonArms();
    this.armsRig.root.visible = false;
    this.viewRig.add(this.armsRig.root);

    // Reusable full soldier character (head/arms hidden in FP local view; ready for LAN remote players)
    this.playerBody = buildSoldierCharacter(this.textures, !this.isSoftwareGl, {
      showUpperForThirdPerson: false,
    });
    this.playerBody.root.position.set(this.player.x, this.player.y, this.player.z);
    this.playerBody.root.visible = initialPhase !== 'title';
    this.scene.add(this.playerBody.root);

    // Build enemy combat dummy
    this.dummyRig = buildCombatDummy(this.textures, !this.isSoftwareGl);
    this.dummyRig.root.position.set(this.dummy.x, this.dummy.y, this.dummy.z);
    this.scene.add(this.dummyRig.root);

    // Populate raycast target list (only dummy hitboxes + cover walls + ground)
    this.raycastTargets = [...this.dummyRig.hitMeshes, ...this.coverMeshes];

    // Pre-allocate zero-GC VFX pools
    this.sparkInstanced = this.initPools();

    // Pre-warm shaders on GPU devices only
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Read-only debug/verification state getter (does not alter game logic)
    (window as unknown as { __FIELDLINE_STATE__?: () => object }).__FIELDLINE_STATE__ = () => ({
      phase: this.phase,
      player: {
        x: Number(this.player.x.toFixed(2)),
        y: Number(this.player.y.toFixed(2)),
        z: Number(this.player.z.toFixed(2)),
        yaw: Number(this.player.yaw.toFixed(3)),
        pitch: Number(this.player.pitch.toFixed(3)),
        hasWeapon: this.player.hasWeapon,
        ammo: this.player.ammo,
        reserve: this.player.reserve,
        ads: this.player.ads,
        crouching: this.player.crouching,
        sprinting: this.player.sprinting,
        reloading: this.player.reloading,
        reloadProgress: this.player.reloading
          ? Number((1 - this.player.reloadRemaining / M1_GARAND.reloadSeconds).toFixed(2))
          : 0,
        armsVisible: this.armsRig.root.visible,
        bodyVisible: this.playerBody.root.visible,
      },
      dummy: {
        hp: this.dummy.hp,
        alive: this.dummy.alive,
        kos: this.dummy.kos,
        shotsHit: this.dummy.shotsHit,
        headshots: this.dummy.headshots,
      },
      shotsFired: this.shotsFired,
    });

    // ResizeObserver for instant responsive canvas sizing
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();

    // Bind events
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onWindowBlurBound = () => this.clearInputs();
    this.onVisibilityBound = () => {
      if (document.hidden) this.clearInputs();
    };
    this.onPointerLockChangeBound = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      this.emitHud();
    };
    this.onMouseDownBound = (e) => this.handleMouseDown(e);
    this.onMouseUpBound = (e) => this.handleMouseUp(e);
    this.onMouseMoveBound = (e) => this.handleMouseMove(e);
    this.onContextMenuBound = (e) => e.preventDefault();
    this.onContextLostBound = (e) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onWindowBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    canvas.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    canvas.addEventListener('contextmenu', this.onContextMenuBound);
    canvas.addEventListener('webglcontextlost', this.onContextLostBound);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.syncBodyState();
    this.emitHud();

    // Render one immediate initial frame so the title screen never flashes a solid dark void
    if (this.phase === 'title') {
      this.updateTitleCamera(0);
    } else {
      this.camera.position.set(this.player.x, this.player.y + this.player.eyeHeight, this.player.z);
      this.camera.rotation.set(this.player.pitch, this.player.yaw, 0);
    }
    this.updateRain(0.016);
    this.renderer.render(this.scene, this.camera);

    this.lastNow = performance.now();
    this.scheduleNextFrame();
  }

  private createInitialPlayer(): PlayerSimState {
    return {
      x: SPAWN_POS.x,
      y: SPAWN_POS.y,
      z: SPAWN_POS.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: SPAWN_YAW,
      pitch: -0.04,
      grounded: true,
      crouching: false,
      sprinting: false,
      eyeHeight: PLAYER_EYE_STAND,
      hasWeapon: false,
      ammo: M1_GARAND.magSize,
      reserve: M1_GARAND.reserveStart,
      reloading: false,
      reloadRemaining: 0,
      ads: false,
      adsBlend: 0,
      spreadBonus: 0,
      recoilPitch: 0,
      recoilYaw: 0,
      nextShotTime: 0,
      hp: 100,
      maxHp: 100,
    };
  }

  private buildWorld(): void {
    // Helper to freeze static props (major CPU win on Ravenfield-sized maps with 500+ props)
    const freezeStatic = (obj: THREE.Object3D): void => {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    };

    // 0. Seamless 1024x512 late-afternoon golden-hour battlefield sky dome (32x16 smooth sphere, zero seam!)
    const skyGeo = new THREE.SphereGeometry(176, 32, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.textures.skyDome,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.rotation.y = 0.45;
    skyDome.name = 'battlefield_sky';
    freezeStatic(skyDome);
    this.scene.add(skyDome);

    // 1. Subdivided 12x12 battlefield plane (stable UV interpolation & mipmapping on mobile tiled GPUs)
    const groundGeo = new THREE.PlaneGeometry(240, 240, 12, 12);
    const groundMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: this.textures.ground,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.name = 'ground_plain';
    freezeStatic(ground);
    this.scene.add(ground);
    this.coverMeshes.push(ground);

    // 2. Soft feathered damp mud footpath lifted safely above ground with polygonOffset & depthWrite:false
    const laneMat = new THREE.MeshBasicMaterial({
      map: this.textures.lanePath,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 42), laneMat);
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, 0.06, -4);
    lane.renderOrder = 1;
    freezeStatic(lane);
    this.scene.add(lane);

    // Subtle damp rain puddles reflecting overcast sky (feathered shoreline, 1 instanced draw call)
    const puddleGeo = new THREE.PlaneGeometry(2.2, 2.2);
    puddleGeo.rotateX(-Math.PI / 2);
    const puddleMat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      map: this.textures.puddle,
      specular: 0xd6e6f2,
      shininess: 108,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    const puddleSpecs: Array<[number, number, number, number, number]> = [
      [-2.1, 4.9, 1.35, 0.85, 0.4],
      [2.2, 1.4, 1.55, 0.92, -0.3],
      [-3.1, -5.4, 1.45, 0.95, 0.6],
      [2.6, -9.1, 1.25, 0.78, -0.5],
      [-6.5, -1.2, 1.65, 1.05, 0.2],
      [6.4, -10.2, 1.5, 0.88, -0.25],
      [-1.5, -16.4, 1.75, 1.02, 0.35],
      [3.2, -20.1, 1.35, 0.82, -0.4],
    ];
    const puddles = new THREE.InstancedMesh(puddleGeo, puddleMat, puddleSpecs.length);
    for (let i = 0; i < puddleSpecs.length; i++) {
      const [px, pz, sx, sz, rot] = puddleSpecs[i];
      this._v1.set(px, 0.072, pz);
      this._euler.set(0, rot, 0);
      this._quat.setFromEuler(this._euler);
      this._v2.set(sx, 1, sz);
      this._mat4.compose(this._v1, this._quat, this._v2);
      puddles.setMatrixAt(i, this._mat4);
    }
    puddles.instanceMatrix.needsUpdate = true;
    puddles.renderOrder = 2;
    freezeStatic(puddles);
    this.scene.add(puddles);

    // Wider weathered range markers at 10m / 20m / 30m (prevents sub-pixel aliasing/flicker on phones)
    const tickMat = new THREE.MeshBasicMaterial({
      color: 0xc9cfc4,
      transparent: true,
      opacity: 0.19,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    });
    for (const zMark of [-2.6, -12.6, -22.6]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(16, 0.28), tickMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(0, 0.085, zMark);
      strip.renderOrder = 3;
      freezeStatic(strip);
      this.scene.add(strip);
    }

    // 3. Weathered sunlit bunker concrete walls & warm compacted-earth backstop berm
    const concreteMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: this.textures.concrete,
    });
    const bermMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: this.textures.bermDirt,
    });
    const bermTopMat = new THREE.MeshLambertMaterial({ color: 0x6b704c });

    for (const box of COVER_COLLIDERS) {
      const w = box.maxX - box.minX;
      const d = box.maxZ - box.minZ;
      const cx = (box.minX + box.maxX) * 0.5;
      const cz = (box.minZ + box.maxZ) * 0.5;
      const isBerm = box.id === 'backstop_berm';
      if (isBerm) {
        const bermShape = new THREE.Shape();
        bermShape.moveTo(-d * 0.5 - 1.2, 0);
        bermShape.lineTo(d * 0.5 + 1.2, 0);
        bermShape.lineTo(d * 0.5 - 0.9, box.height);
        bermShape.lineTo(-d * 0.5 + 0.9, box.height);
        bermShape.closePath();
        const bermGeo = new THREE.ExtrudeGeometry(bermShape, {
          depth: w,
          bevelEnabled: false,
          steps: 1,
        });
        bermGeo.center();
        bermGeo.rotateY(Math.PI / 2);
        const bermMesh = new THREE.Mesh(bermGeo, bermMat);
        bermMesh.position.set(cx, box.height * 0.5, cz);
        bermMesh.receiveShadow = true;
        bermMesh.userData.isCover = true;
        bermMesh.name = box.id;
        freezeStatic(bermMesh);
        this.scene.add(bermMesh);
        this.coverMeshes.push(bermMesh);

        const crest = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d - 1.6), bermTopMat);
        crest.position.set(cx, box.height + 0.02, cz);
        freezeStatic(crest);
        this.scene.add(crest);
      } else {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, box.height, d), concreteMat);
        mesh.position.set(cx, box.height * 0.5, cz);
        mesh.castShadow = !this.isLowEndGpu;
        mesh.receiveShadow = true;
        mesh.userData.isCover = true;
        mesh.name = box.id;
        freezeStatic(mesh);
        this.scene.add(mesh);
        this.coverMeshes.push(mesh);

        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.08, 0.1, d + 0.08),
          new THREE.MeshLambertMaterial({ color: 0x383a32 })
        );
        cap.position.set(cx, box.height + 0.05, cz);
        freezeStatic(cap);
        this.scene.add(cap);
      }
    }

    // 3b. Lightweight instanced battlefield sandbag lips perched along flanking cover walls (1 draw call)
    const bagGeo = new THREE.SphereGeometry(0.32, 7, 5);
    bagGeo.scale(1.45, 0.58, 0.88);
    const bagMat = new THREE.MeshLambertMaterial({ color: 0xaa9872 });
    const bagPositions: Array<[number, number, number, number]> = [
      // Left cover wall (x: -12.5..-7.5, z: -2.4..-1.4 -> center -1.9, cap top 1.25)
      [-11.8, 1.38, -1.9, 0.04],
      [-10.95, 1.38, -1.92, -0.05],
      [-10.1, 1.38, -1.88, 0.06],
      [-9.25, 1.38, -1.9, -0.03],
      [-11.35, 1.62, -1.9, 0.02],
      [-10.5, 1.62, -1.92, -0.04],
      // Right cover wall (x: 7.5..12.5, z: -11.4..-10.4 -> center -10.9, cap top 1.25)
      [8.2, 1.38, -10.9, -0.05],
      [9.05, 1.38, -10.92, 0.04],
      [9.9, 1.38, -10.88, -0.03],
      [10.75, 1.38, -10.9, 0.05],
      [8.65, 1.62, -10.9, -0.02],
      [9.5, 1.62, -10.92, 0.04],
    ];
    const sandbags = new THREE.InstancedMesh(bagGeo, bagMat, bagPositions.length);
    for (let i = 0; i < bagPositions.length; i++) {
      const [bx, by, bz, rot] = bagPositions[i];
      this._v1.set(bx, by, bz);
      this._euler.set(0, rot, 0);
      this._quat.setFromEuler(this._euler);
      this._v2.set(1, 1, 1);
      this._mat4.compose(this._v1, this._quat, this._v2);
      sandbags.setMatrixAt(i, this._mat4);
    }
    sandbags.instanceMatrix.needsUpdate = true;
    sandbags.castShadow = !this.isLowEndGpu;
    sandbags.receiveShadow = true;
    freezeStatic(sandbags);
    this.scene.add(sandbags);

    // 4. Two weathered range boundary flagpoles with tattered crimson war pennants
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x2c2924 });
    const flagMat = new THREE.MeshBasicMaterial({ color: 0xa43422, side: THREE.DoubleSide });
    this.flags = [];
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 8.6, 6), poleMat);
      pole.position.set(side * 15, 4.3, -33.5);
      freezeStatic(pole);
      this.scene.add(pole);

      const pennant = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.78, 3, 1), flagMat);
      pennant.position.set(side * 15 + 0.88, 7.9, -33.5);
      this.scene.add(pennant);
      this.flags.push(pennant);
    }

    // 5. Atmospheric mottled rolling hills melting softly into the warm hazy horizon
    const hillGeo = new THREE.SphereGeometry(26, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const hillMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: this.textures.hillGrass,
    });
    const hillCount = 16;
    const hills = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
    const hillColor = new THREE.Color();
    for (let i = 0; i < hillCount; i++) {
      const angle = (i / hillCount) * Math.PI * 2 + 0.18;
      // Keep distant hills cleanly behind the backstop berm (z=-36) and flagpoles (z=-33.5)
      const dist = 128 + Math.sin(i * 2.1) * 8;
      const sx = 1.25 + (i % 3) * 0.25;
      const sy = 0.24 + ((i * 5) % 4) * 0.08;
      this._v1.set(Math.cos(angle) * dist, -0.8, Math.sin(angle) * dist);
      this._euler.set(0, angle * 1.1, 0);
      this._quat.setFromEuler(this._euler);
      this._v2.set(sx, sy, sx * 0.85);
      this._mat4.compose(this._v1, this._quat, this._v2);
      hills.setMatrixAt(i, this._mat4);
      hillColor.setHSL(0.16 + ((i % 4) - 1.5) * 0.02, 0.12, 0.58 + (i % 3) * 0.06);
      hills.setColorAt(i, hillColor);
    }
    hills.instanceMatrix.needsUpdate = true;
    if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
    hills.computeBoundingSphere();
    freezeStatic(hills);
    this.scene.add(hills);

    // 6. Slow-rising distant battlefield smoke plumes behind the berm & hills (10 lightweight sprites)
    const plumeOrigins: Array<[number, number, number]> = [
      [-34, -56, 22],
      [-34, -56, 22],
      [-10, -68, 28],
      [-10, -68, 28],
      [26, -54, 24],
      [26, -54, 24],
      [54, -36, 26],
      [-58, -28, 20],
      [14, -78, 30],
      [-26, -74, 26],
    ];
    this.smokePlumes = plumeOrigins.map(([ox, oz, maxScale], idx) => {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.smokePuff,
        color: idx % 2 === 0 ? 0x5c574f : 0x766c5c,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const life = 9 + (idx % 4) * 2.2;
      const age = (idx / plumeOrigins.length) * life;
      sprite.position.set(ox, 2, oz);
      this.scene.add(sprite);
      return {
        sprite,
        baseX: ox,
        baseZ: oz,
        age,
        life,
        driftX: 1.4 + (idx % 3) * 0.45,
        riseSpeed: 2.1 + (idx % 3) * 0.35,
        maxScale,
      };
    });

    // 7. Subtle drifting mist/ash motes near the player (1 draw call)
    const dustCount = 42;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 44;
      dustPos[i * 3 + 1] = 0.6 + Math.random() * 6.5;
      dustPos[i * 3 + 2] = -24 + Math.random() * 44;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xc2d0d8,
      map: this.textures.dustDot,
      size: 0.13,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      alphaTest: 0.04,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);

    // 8. Lightweight frozen instanced range detail (+4 static draw calls total, zero runtime CPU cost):
    //    timber range stakes, WWII supply crates tucked against cover walls, field rocks & grass tufts.
    const postGeo = new THREE.CylinderGeometry(0.065, 0.085, 1.38, 6);
    const woodMat = new THREE.MeshLambertMaterial({
      color: 0xd0c6b2,
      map: this.textures.woodCrate,
    });
    const postPositions: Array<[number, number, number]> = [];
    for (const zPost of [11, 2, -7, -16, -25, -32]) {
      postPositions.push([-14.8, zPost, 0.04 * Math.sin(zPost)]);
      postPositions.push([14.8, zPost, -0.04 * Math.cos(zPost)]);
    }
    const posts = new THREE.InstancedMesh(postGeo, woodMat, postPositions.length);
    for (let i = 0; i < postPositions.length; i++) {
      const [px, pz, tilt] = postPositions[i];
      this._v1.set(px, 0.67, pz);
      this._euler.set(tilt, i * 0.7, tilt * 0.8);
      this._quat.setFromEuler(this._euler);
      this._v2.set(1, 0.94 + (i % 3) * 0.06, 1);
      this._mat4.compose(this._v1, this._quat, this._v2);
      posts.setMatrixAt(i, this._mat4);
    }
    posts.instanceMatrix.needsUpdate = true;
    posts.castShadow = !this.isLowEndGpu;
    posts.receiveShadow = true;
    freezeStatic(posts);
    this.scene.add(posts);

    // Supply crates nested flush behind/beside cover walls (never intruding on central firing lane)
    const crateGeo = new THREE.BoxGeometry(0.96, 0.56, 0.62);
    const crateSpecs: Array<[number, number, number, number, number]> = [
      [-8.5, 0.28, -2.76, 0.14, 1.0],
      [-9.55, 0.28, -2.74, -0.08, 0.95],
      [-9.0, 0.82, -2.75, 0.22, 0.86],
      [8.5, 0.28, -10.04, -0.16, 1.0],
      [-15.95, 0.28, -11.4, 0.08, 1.04],
    ];
    const crates = new THREE.InstancedMesh(crateGeo, woodMat, crateSpecs.length);
    for (let i = 0; i < crateSpecs.length; i++) {
      const [cx, cy, cz, yaw, sc] = crateSpecs[i];
      this._v1.set(cx, cy, cz);
      this._euler.set(0, yaw, 0);
      this._quat.setFromEuler(this._euler);
      this._v2.set(sc, sc, sc);
      this._mat4.compose(this._v1, this._quat, this._v2);
      crates.setMatrixAt(i, this._mat4);
    }
    crates.instanceMatrix.needsUpdate = true;
    crates.castShadow = !this.isLowEndGpu;
    crates.receiveShadow = true;
    freezeStatic(crates);
    this.scene.add(crates);

    // Low-poly field rocks tucked along cover bases & outer range border (1 draw call)
    const rockGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const rockMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const rockCoords: Array<[number, number, number]> = [
      [-13.4, -2.1, 1.25], [-7.1, -1.6, 0.85], [7.0, -10.6, 0.9], [13.2, -10.9, 1.3],
      [-16.2, -7.8, 1.1], [-18.2, -14.8, 1.4], [-14.6, 10.6, 1.0], [14.5, 11.4, 1.15],
      [-14.9, 1.5, 0.9], [14.9, 2.4, 1.05], [-15.1, -6.5, 1.2], [15.1, -7.3, 0.95],
      [-14.5, -16.4, 1.35], [14.7, -15.8, 1.1], [-22.5, -33.2, 1.6], [-18.2, -33.5, 1.2],
      [-11.0, -33.6, 1.1], [10.4, -33.4, 1.35], [17.8, -33.5, 1.5], [22.2, -33.1, 1.45],
      [-5.6, 8.8, 0.85], [5.8, 6.4, 0.92],
    ];
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCoords.length);
    const rockColor = new THREE.Color();
    for (let i = 0; i < rockCoords.length; i++) {
      const [rx, rz, sc] = rockCoords[i];
      this._v1.set(rx, 0.08 * sc, rz);
      this._euler.set(i * 0.4, i * 1.1, i * 0.3);
      this._quat.setFromEuler(this._euler);
      this._v2.set(sc * 1.2, sc * 0.65, sc);
      this._mat4.compose(this._v1, this._quat, this._v2);
      rocks.setMatrixAt(i, this._mat4);
      rockColor.setHSL(0.14, 0.08, 0.22 + (i % 4) * 0.035);
      rocks.setColorAt(i, rockColor);
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.receiveShadow = true;
    freezeStatic(rocks);
    this.scene.add(rocks);

    // Alpha-cutout meadow grass tufts (cross-card geometry, alphaTest=0.45 -> ZERO transparent overdraw!)
    const tuftPos = new Float32Array([
      -0.24, 0.0, 0,  0.24, 0.0, 0,  0.24, 0.38, 0,  -0.24, 0.38, 0,
       0, 0.0, -0.24, 0, 0.0, 0.24,  0, 0.38, 0.24,  0, 0.38, -0.24,
    ]);
    const tuftUvs = new Float32Array([
      0, 0, 1, 0, 1, 1, 0, 1,
      0, 0, 1, 0, 1, 1, 0, 1,
    ]);
    const tuftGeo = new THREE.BufferGeometry();
    tuftGeo.setAttribute('position', new THREE.BufferAttribute(tuftPos, 3));
    tuftGeo.setAttribute('uv', new THREE.BufferAttribute(tuftUvs, 2));
    tuftGeo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    tuftGeo.computeVertexNormals();
    const tuftMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: this.textures.grassTuft,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    const tuftSpecs: Array<[number, number, number]> = [
      [-4.2, 9.2, 1.0], [4.4, 8.6, 1.1], [-5.4, 5.2, 0.95], [5.1, 4.1, 1.05],
      [-4.8, 0.4, 1.15], [4.6, -0.8, 0.95], [-6.8, -2.5, 1.2], [-12.9, -1.6, 1.1],
      [-10.2, -3.1, 1.0], [7.1, -11.4, 1.15], [12.9, -10.3, 1.05], [9.8, -9.8, 1.0],
      [-15.7, -8.8, 1.2], [-16.1, -14.2, 1.1], [-5.5, -6.4, 1.0], [5.3, -6.8, 1.1],
      [-6.2, -13.8, 1.15], [6.1, -14.5, 1.0], [-4.9, -20.5, 1.2], [5.2, -21.2, 1.05],
      [-8.8, -26.5, 1.25], [8.6, -26.8, 1.15], [-14.4, 10.8, 1.2], [14.4, 10.9, 1.1],
      [-14.5, 1.8, 1.15], [14.5, 2.0, 1.05], [-14.4, -7.2, 1.2], [14.4, -7.1, 1.15],
      [-14.5, -16.2, 1.1], [14.5, -16.0, 1.2], [-14.4, -24.8, 1.25], [14.4, -25.1, 1.1],
      [-19.5, -33.0, 1.2], [-12.2, -33.2, 1.1], [11.8, -33.3, 1.15], [19.4, -33.1, 1.2],
      [-7.4, 11.6, 1.05], [7.6, 11.2, 1.15], [-9.2, 3.2, 1.0], [9.4, -3.6, 1.1],
    ];
    const grassTufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftSpecs.length);
    for (let i = 0; i < tuftSpecs.length; i++) {
      const [gx, gz, sc] = tuftSpecs[i];
      this._v1.set(gx, 0.0, gz);
      this._euler.set(0, i * 0.85, 0);
      this._quat.setFromEuler(this._euler);
      this._v2.set(sc, sc * (0.85 + (i % 3) * 0.12), sc);
      this._mat4.compose(this._v1, this._quat, this._v2);
      grassTufts.setMatrixAt(i, this._mat4);
    }
    grassTufts.instanceMatrix.needsUpdate = true;
    grassTufts.receiveShadow = true;
    freezeStatic(grassTufts);
    this.scene.add(grassTufts);
  }

  private initPools(): THREE.InstancedMesh {
    // 6 reusable bullet tracer lines
    for (let i = 0; i < 6; i++) {
      const positions = new Float32Array(6);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      geo.setAttribute('position', posAttr);
      const mat = new THREE.LineBasicMaterial({
        color: 0xffe4a0,
        transparent: true,
        opacity: 0,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      this.scene.add(line);
      this.tracers.push({ line, mat, life: 0, maxLife: 0.085, posAttr });
    }

    // 24 instanced spark/dust burst particles (1 draw call!)
    const sparkCount = 24;
    const sparkInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.06, 0.06, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xf4d292 }),
      sparkCount
    );
    sparkInst.frustumCulled = false;
    sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < sparkCount; i++) {
      this._mat4.makeScale(0, 0, 0);
      sparkInst.setMatrixAt(i, this._mat4);
      this.sparks.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.35,
        scale: 1,
      });
    }
    sparkInst.instanceMatrix.needsUpdate = true;
    this.scene.add(sparkInst);

    // 12 pooled brass shell casings
    const shellGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.042, 6);
    shellGeo.rotateZ(Math.PI / 2);
    const shellMat = new THREE.MeshPhongMaterial({
      color: 0xd9b35e,
      specular: 0xfff0b8,
      shininess: 60,
    });
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(shellGeo, shellMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shells.push({
        mesh,
        active: false,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
      });
    }

    // 16 pooled bullet mark decals
    const decalGeo = new THREE.CircleGeometry(0.045, 7);
    const decalMat = new THREE.MeshBasicMaterial({
      color: 0x22221e,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(decalGeo, decalMat);
      m.visible = false;
      this.scene.add(m);
      this.decals.push(m);
    }

    // 1-draw-call light rain LineSegments pool around camera (tight 16x16x10m volume -> rich visibility with zero extra vertices)
    const rainVerts = new Float32Array(MAX_RAIN_DROPS * 6);
    for (let i = 0; i < MAX_RAIN_DROPS; i++) {
      this.rainDropsPos[i * 3] = (Math.random() - 0.5) * 16;
      this.rainDropsPos[i * 3 + 1] = Math.random() * 10;
      this.rainDropsPos[i * 3 + 2] = (Math.random() - 0.5) * 16;
      this.rainDropSpeed[i] = 0.88 + Math.random() * 0.28;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainPosAttr = new THREE.BufferAttribute(rainVerts, 3);
    this.rainPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.rainGeo.setAttribute('position', this.rainPosAttr);
    this.rainGeo.setDrawRange(0, this.rainActiveCount * 2);
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xe2eef7,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      fog: true,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);

    // Subtle ground rain splash droplets for Balanced & High presets (disabled on Low for Intel HD 600)
    const splashGeo = new THREE.CircleGeometry(0.055, 6);
    splashGeo.rotateX(-Math.PI / 2);
    const splashMat = new THREE.MeshBasicMaterial({
      color: 0xd4e2ec,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.splashInstanced = new THREE.InstancedMesh(splashGeo, splashMat, MAX_RAIN_SPLASHES);
    this.splashInstanced.frustumCulled = false;
    this.splashInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_RAIN_SPLASHES; i++) {
      this._mat4.makeScale(0, 0, 0);
      this.splashInstanced.setMatrixAt(i, this._mat4);
      const life = 0.22 + Math.random() * 0.14;
      this.splashState.push({
        x: (Math.random() - 0.5) * 18,
        z: (Math.random() - 0.5) * 18,
        age: Math.random() * life,
        life,
      });
    }
    this.splashInstanced.instanceMatrix.needsUpdate = true;
    this.splashInstanced.visible = this.splashActiveCount > 0;
    this.scene.add(this.splashInstanced);

    return sparkInst;
  }

  private applyQualitySettings(preset: QualityPreset, resizeNow = true): void {
    this.quality = preset;
    const profile = getQualityRenderProfile(preset, this.isSoftwareGl);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio));
    this.renderer.shadowMap.enabled = profile.shadowsEnabled;

    if (profile.shadowsEnabled && this.sunLight && this.sunLight.shadow.mapSize.x !== profile.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    if (this.scene) {
      this.scene.environment = profile.useEnvironment && this.envRT ? this.envRT.texture : null;
    }
    if (this.sunLight) {
      this.sunLight.castShadow = profile.shadowsEnabled;
    }

    this.rainActiveCount = profile.rainCount;
    if (this.rainGeo) {
      this.rainGeo.setDrawRange(0, this.rainActiveCount * 2);
    }
    this.splashActiveCount = profile.splashCount;
    if (this.splashInstanced) {
      this.splashInstanced.visible = this.splashActiveCount > 0;
    }

    if (resizeNow) {
      this.handleResize();
    }
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.phase === 'playing' || this.phase === 'paused') {
      this.emitHud();
    }
  }

  private syncBodyState(): void {
    if (typeof document !== 'undefined') {
      document.body.dataset.state = this.phase;
    }
  }

  // --- Public control API called by React UI shell ---

  startGame(): void {
    this.audio.unlock();
    this.clearInputs();
    this.phase = 'playing';
    this.syncBodyState();
    this.camera.fov = M1_GARAND.hipFovDeg;
    this.camera.updateProjectionMatrix();
    // Request pointer lock on desktop mouse users only when pointer is fine
    if (!this.isTouchUiActive() && this.renderer.domElement.requestPointerLock) {
      try {
        const res = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Fallback drag-to-look remains active when pointer lock is blocked
      }
    }
    this.emitHud();
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.clearInputs();
      this.audio.stopGarandReload();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.clearInputs();
    }
    this.syncBodyState();
    this.emitHud();
  }

  returnToTitle(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.resetRound();
    this.phase = 'title';
    this.syncBodyState();
    this.emitHud();
  }

  resetRound(): void {
    this.clearInputs();
    this.player = this.createInitialPlayer();
    this.dummy = createInitialDummy();
    this.shotsFired = 0;
    this.lastHitZone = null;
    this.lastDamage = 0;
    this.hitMarkerCrit = false;
    this.boltKick = 0;
    this.weaponRecoilZ = 0;
    this.weaponRecoilRotX = 0;
    this.muzzleFlashTimer = 0;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;
    this.sprintBlend = 0;
    this.sprintFireTimer = 0;
    this.drawBlend = 0;
    this.reloadStage = 0;
    this.camRoll = 0;
    this.audio.stopGarandReload();
    this.groundWeaponPos.set(WEAPON_SPAWN_POS.x, 0, WEAPON_SPAWN_POS.z);
    this.groundWeapon.root.position.set(this.groundWeaponPos.x, 0.115, this.groundWeaponPos.z);
    this.groundWeapon.root.rotation.set(0, Math.PI * 0.56, Math.PI * 0.5);
    this.groundWeapon.root.visible = true;
    this.groundShadow.position.set(this.groundWeaponPos.x, 0.085, this.groundWeaponPos.z);
    this.groundShadow.rotation.z = 0;
    this.groundShadow.visible = true;
    this.viewWeapon.root.visible = false;
    this.reparentLoadedClipToRifle();
    this.viewWeapon.loadedClipGroup.visible = false;
    this.viewWeapon.loadedClipGroup.position.copy(this.viewWeapon.clipRestLocal);
    this.viewWeapon.loadedClipGroup.rotation.set(0, 0, 0);
    this.dummyRig.root.position.set(this.dummy.x, this.dummy.y, this.dummy.z);
    this.dummyRig.pivot.rotation.set(0, 0, 0);
    for (const d of this.decals) d.visible = false;
    for (const s of this.shells) {
      s.active = false;
      s.mesh.visible = false;
    }
    for (const c of this.ejectedClips) {
      c.active = false;
      c.mesh.visible = false;
    }
    this.emitHud();
  }

  respawnDummyNow(): void {
    this.dummy.alive = true;
    this.dummy.hp = this.dummy.maxHp;
    this.dummy.respawnTimer = 0;
    this.dummy.toppleAngle = 0;
    this.dummy.hitFlashTimer = 0;
    this.dummy.staggerTimer = 0;
    this.dummyRig.pivot.rotation.set(0, 0, 0);
    this.emitHud();
  }

  setQuality(preset: QualityPreset): void {
    this.applyQualitySettings(preset, true);
    this.emitHud();
  }

  setSensitivity(value: number): void {
    this.sensitivity = Math.max(0.3, Math.min(2.5, value));
    this.emitHud();
  }

  setControlMode(mode: ControlMode): void {
    this.controlMode = mode;
    this.emitHud();
  }

  toggleMute(): void {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    if (!next) this.audio.unlock();
    this.emitHud();
  }

  // Mobile / action buttons wired through the same intent handlers
  setTouchMove(nx: number, ny: number, sprint: boolean): void {
    this.touchMoveRaw.x = nx;
    this.touchMoveRaw.y = ny;
    this.touchSprint = sprint;
  }

  addTouchLookDelta(dx: number, dy: number): void {
    if (this.phase !== 'playing') return;
    this.applyLookDelta(dx, dy, 0.0044);
  }

  setTouchFire(active: boolean): void {
    this.audio.unlock();
    if (active && !this.touchFireHeld) {
      this.triggerQueued = true;
    }
    this.touchFireHeld = active;
  }

  toggleTouchAds(): void {
    if (!this.player.hasWeapon) return;
    this.touchAdsToggled = !this.touchAdsToggled;
    this.emitHud();
  }

  triggerPickupOrDrop(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (!this.player.hasWeapon) {
      const check = isWithinPickupRange(
        this.player.x,
        this.player.z,
        this.groundWeaponPos.x,
        this.groundWeaponPos.z,
        M1_GARAND.pickupRadius
      );
      if (check.canPickup) {
        this.player.hasWeapon = true;
        this.groundWeapon.root.visible = false;
        this.groundShadow.visible = false;
        this.viewWeapon.root.visible = true;
        this.drawBlend = 1.0;
        this.audio.playPickup();
        this.emitHud();
      }
    }
  }

  triggerDropWeapon(): void {
    if (this.phase !== 'playing' || !this.player.hasWeapon) return;
    this.audio.stopGarandReload();
    this.player.hasWeapon = false;
    this.player.ads = false;
    this.player.reloading = false;
    this.player.reloadRemaining = 0;
    this.reloadStage = 0;
    this.touchAdsToggled = false;
    this.desktopAdsHeld = false;
    this.viewWeapon.root.visible = false;
    this.reparentLoadedClipToRifle();
    this.viewWeapon.loadedClipGroup.visible = false;
    this.viewWeapon.loadedClipGroup.position.copy(this.viewWeapon.clipRestLocal);
    this.viewWeapon.loadedClipGroup.rotation.set(0, 0, 0);

    const dropX = this.player.x - Math.sin(this.player.yaw) * 1.15;
    const dropZ = this.player.z - Math.cos(this.player.yaw) * 1.15;
    const clamped = resolveHorizontalCollisions(dropX, dropZ, 0.5, COVER_COLLIDERS);
    this.groundWeaponPos.set(clamped.x, 0, clamped.z);
    this.groundWeapon.root.position.set(clamped.x, 0.115, clamped.z);
    this.groundWeapon.root.rotation.set(0, this.player.yaw + Math.PI * 0.5, Math.PI * 0.5);
    this.groundWeapon.root.visible = true;
    this.groundShadow.position.set(clamped.x, 0.085, clamped.z);
    this.groundShadow.rotation.z = this.player.yaw;
    this.groundShadow.visible = true;
    this.audio.playPickup();
    this.emitHud();
  }

  /**
   * Checks if a tap/click hits the grounded M1 Garand (or generous touch radius
   * around it) and picks it up when within range. Returns true if pickup fired.
   */
  tryTapPickupAtScreenPoint(clientX: number, clientY: number): boolean {
    if (this.phase !== 'playing' || this.player.hasWeapon) return false;
    const check = isWithinPickupRange(
      this.player.x,
      this.player.z,
      this.groundWeaponPos.x,
      this.groundWeaponPos.z,
      M1_GARAND.pickupRadius
    );
    if (!check.canPickup) return false;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._v2.set(ndcX, ndcY) as unknown as THREE.Vector2, this.camera);
    // Generous sphere around grounded rifle so mobile thumbs never miss
    const sphereCenter = this._v3.set(this.groundWeaponPos.x, 0.14, this.groundWeaponPos.z);
    const distToRay = this._raycaster.ray.distanceToPoint(sphereCenter);
    if (distToRay <= 0.72) {
      this.triggerPickupOrDrop();
      return true;
    }
    return false;
  }

  triggerReload(): void {
    if (this.phase !== 'playing' || !this.player.hasWeapon) return;
    if (this.player.reloading) return;
    if (this.player.ammo >= this.activeWeapon.magSize || this.player.reserve <= 0) return;
    this.audio.unlock();
    // Tactical reload pops the partial clip out the top with the metallic Garand PING first!
    const hasPartialClip = this.player.ammo > 0;
    if (hasPartialClip) {
      this.spawnEjectedClip();
      this.audio.playEmptyPing();
    }
    this.player.reloading = true;
    this.player.reloadRemaining = this.activeWeapon.reloadSeconds;
    this.reloadStage = 0;
    this.player.ads = false;
    this.touchAdsToggled = false;
    this.audio.playReloadStart(hasPartialClip ? 0.32 : 0, hasPartialClip ? 0.32 : 0);
    this.emitHud();
  }

  triggerJump(): void {
    if (this.phase !== 'playing') return;
    if (this.player.grounded) {
      this.player.vy = PLAYER_JUMP_SPEED;
      this.player.grounded = false;
      this.player.crouching = false;
    }
  }

  toggleCrouch(): void {
    if (this.phase !== 'playing') return;
    this.player.crouching = !this.player.crouching;
    this.emitHud();
  }

  private isTouchUiActive(): boolean {
    if (this.controlMode === 'touch') return true;
    if (this.controlMode === 'desktop') return false;
    return this.isTouchDetected || this.container.clientWidth <= 900;
  }

  private clearInputs(): void {
    this.keys.clear();
    this.fireHeld = false;
    this.touchFireHeld = false;
    this.triggerConsumed = false;
    this.triggerQueued = false;
    this.desktopAdsHeld = false;
    this.draggingLook = false;
    this.touchMoveRaw.x = 0;
    this.touchMoveRaw.y = 0;
    this.touchSprint = false;
    this.tailHissTimer = 0;
  }

  private applyLookDelta(dx: number, dy: number, baseScale: number): void {
    const adsScale =
      1 +
      (computeAdsSensitivityScale(M1_GARAND.hipFovDeg, M1_GARAND.adsFovDeg) - 1) *
        this.player.adsBlend;
    const scale = baseScale * this.sensitivity * adsScale;
    this.player.yaw -= dx * scale;
    this.player.pitch = THREE.MathUtils.clamp(
      this.player.pitch - dy * scale,
      -PLAYER_PITCH_LIMIT,
      PLAYER_PITCH_LIMIT
    );
    this.targetSwayX = THREE.MathUtils.clamp(-dx * 0.0014, -0.025, 0.025);
    this.targetSwayY = THREE.MathUtils.clamp(-dy * 0.0012, -0.02, 0.02);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (!e.repeat) this.togglePause();
      return;
    }

    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }

    if (this.phase !== 'playing') return;

    this.keys.add(code);

    if (!e.repeat) {
      if (code === 'Space') this.triggerJump();
      else if (code === 'KeyC' || code === 'ControlLeft') this.toggleCrouch();
      else if (code === 'KeyE' || code === 'KeyF') this.triggerPickupOrDrop();
      else if (code === 'KeyG') this.triggerDropWeapon();
      else if (code === 'KeyR') this.triggerReload();
      else if (code === 'KeyQ') this.toggleTouchAds();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();

    // Engage pointer lock seamlessly when clicking the canvas on desktop
    if (!this.pointerLocked && !this.isTouchUiActive() && this.renderer.domElement.requestPointerLock) {
      try {
        const res = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Drag-to-look handles environments without pointer lock
      }
    }

    if (e.button === 0) {
      if (!this.fireHeld) {
        this.triggerQueued = true;
      }
      this.fireHeld = true;
      if (!this.pointerLocked) {
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
    } else if (e.button === 2) {
      this.desktopAdsHeld = true;
      this.emitHud();
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      this.fireHeld = false;
      this.draggingLook = false;
    } else if (e.button === 2) {
      this.desktopAdsHeld = false;
      this.emitHud();
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.phase !== 'playing') return;
    if (this.pointerLocked) {
      this.applyLookDelta(e.movementX, e.movementY, 0.0022);
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.applyLookDelta(dx, dy, 0.0034);
    }
  }

  // --- Loop & Rendering ---

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.isTimeoutFrame = true;
      this.afterDraw(() => {
        if (!this.disposed) this.tick();
      });
    } else {
      this.isTimeoutFrame = false;
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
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
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (rawDt > 0.0005) {
      const instFps = 1 / rawDt;
      this.fpsSmoothed = this.fpsSmoothed * 0.88 + Math.min(144, instFps) * 0.12;
    }

    if (!this.contextLost) {
      if (this.phase === 'title') {
        this.updateTitleCamera(dt);
      } else if (this.phase === 'playing') {
        this.updatePlaying(dt);
      }
      this.updateVfx(dt);
      this.renderer.render(this.scene, this.camera);
      this.emitPickupPrompt();
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.09) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private updateTitleCamera(dt: number): void {
    this.titleOrbitTime += dt;
    const sway = Math.sin(this.titleOrbitTime * 0.34);
    const camX = sway * 2.15 + 1.45;
    const camY = 1.92 + Math.sin(this.titleOrbitTime * 0.52) * 0.08;
    const camZ = 10.6;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(0, 0.72, 1.8);
    this.viewWeapon.root.visible = false;
    this.armsRig.root.visible = false;
    this.playerBody.root.visible = false;
    this.groundWeapon.root.visible = true;
    this.groundShadow.visible = true;
    this.dummyRig.hpBarGroup.lookAt(this.camera.position);
  }

  private updatePlaying(dt: number): void {
    // Hitstop pauses simulation micro-beat while keeping shake & flash crisp
    let simDt = dt;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      simDt = dt * 0.18;
    }
    this.simTime += simDt;

    // 1. Movement input (keyboard + mobile radial deadzone joystick)
    let moveRight = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    let moveForward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);

    const stick = applyRadialDeadzone(this.touchMoveRaw, 0.16, 1.15);
    moveRight += stick.x;
    moveForward += -stick.y; // joystick up is negative screen Y

    const inputLen = Math.hypot(moveRight, moveForward);
    if (inputLen > 1) {
      moveRight /= inputLen;
      moveForward /= inputLen;
    }

    if (this.sprintFireTimer > 0) {
      this.sprintFireTimer = Math.max(0, this.sprintFireTimer - dt);
    }

    const triggerActive = this.fireHeld || this.touchFireHeld;
    const sprintFiring =
      this.player.hasWeapon && (this.sprintFireTimer > 0 || triggerActive) && !this.player.reloading;

    const wantSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint) &&
      moveForward > 0.25 &&
      !this.player.crouching &&
      !this.player.ads;
    this.player.sprinting = wantSprint && inputLen > 0.15;

    const maxSpeed = this.player.crouching
      ? PLAYER_CROUCH_SPEED
      : this.player.sprinting
        ? sprintFiring
          ? PLAYER_SPRINT_FIRE_SPEED
          : PLAYER_SPRINT_SPEED
        : PLAYER_WALK_SPEED;

    // Local forward (-Z rotated by yaw) and right (+X rotated by yaw)
    const sinY = Math.sin(this.player.yaw);
    const cosY = Math.cos(this.player.yaw);
    const wishX = (-sinY * moveForward + cosY * moveRight) * maxSpeed;
    const wishZ = (-cosY * moveForward - sinY * moveRight) * maxSpeed;

    const accel = this.player.grounded ? PLAYER_ACCEL_GROUND : PLAYER_ACCEL_AIR;
    const blend = 1 - Math.exp(-accel * simDt);
    this.player.vx += (wishX - this.player.vx) * blend;
    this.player.vz += (wishZ - this.player.vz) * blend;

    // Horizontal motion + collider resolution
    const nextX = this.player.x + this.player.vx * simDt;
    const nextZ = this.player.z + this.player.vz * simDt;
    const resolved = resolveHorizontalCollisions(nextX, nextZ, PLAYER_RADIUS, COVER_COLLIDERS);
    this.player.x = resolved.x;
    this.player.z = resolved.z;

    // Vertical gravity & ground plane
    this.player.vy -= PLAYER_GRAVITY * simDt;
    this.player.y += this.player.vy * simDt;
    if (this.player.y <= 0) {
      this.player.y = 0;
      this.player.vy = 0;
      this.player.grounded = true;
    }

    // Crouch eye height smoothing
    const targetEye = this.player.crouching ? PLAYER_EYE_CROUCH : PLAYER_EYE_STAND;
    this.player.eyeHeight += (targetEye - this.player.eyeHeight) * (1 - Math.exp(-14 * dt));

    // Distance-synced head bob & footsteps
    const horizSpeed = Math.hypot(this.player.vx, this.player.vz);
    if (this.player.grounded && horizSpeed > 0.35) {
      this.bobDistance += horizSpeed * simDt;
      this.footstepAccum += horizSpeed * simDt;
      const stepStride = this.player.sprinting ? 2.5 : this.player.crouching ? 1.7 : 2.1;
      if (this.footstepAccum >= stepStride) {
        this.footstepAccum -= stepStride;
        this.audio.playFootstep();
      }
    }

    // 2. ADS & FOV smoothing
    this.player.ads =
      this.player.hasWeapon &&
      !this.player.reloading &&
      (this.desktopAdsHeld || this.touchAdsToggled);
    const targetAds = this.player.ads ? 1 : 0;
    this.player.adsBlend += (targetAds - this.player.adsBlend) * (1 - Math.exp(-16 * dt));

    const sprintFovAdd = this.player.sprinting ? 4.5 : 0;
    const targetFov =
      THREE.MathUtils.lerp(M1_GARAND.hipFovDeg, M1_GARAND.adsFovDeg, this.player.adsBlend) +
      sprintFovAdd * (1 - this.player.adsBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-14 * dt));
      this.camera.updateProjectionMatrix();
    }

    // 3. Reload timer + synchronized audio stage triggers (fallback only if MP3 not decoded yet)
    if (this.player.reloading) {
      this.player.reloadRemaining -= dt;
      const rPhase = Math.max(0, Math.min(1, 1 - this.player.reloadRemaining / M1_GARAND.reloadSeconds));
      if (this.reloadStage < 1 && rPhase >= 0.16) {
        this.reloadStage = 1;
        this.audio.playMagOut();
      } else if (this.reloadStage < 2 && rPhase >= 0.59) {
        this.reloadStage = 2;
        this.audio.playMagIn();
      } else if (this.reloadStage < 3 && rPhase >= 0.88) {
        this.reloadStage = 3;
        this.audio.playBoltRack();
      }
      if (this.player.reloadRemaining <= 0) {
        const reloaded = resolveReload(this.player.ammo, this.player.reserve, M1_GARAND.magSize);
        this.player.ammo = reloaded.ammo;
        this.player.reserve = reloaded.reserve;
        this.player.reloading = false;
        this.player.reloadRemaining = 0;
        this.reloadStage = 0;
        this.audio.playReloadComplete();
        this.emitHud();
      }
    }

    // 4. Recoil & spread recovery
    const recDecay = Math.exp(-11 * dt);
    this.player.recoilPitch *= recDecay;
    this.player.recoilYaw *= recDecay;
    this.player.spreadBonus = Math.max(0, this.player.spreadBonus - dt * 0.048);

    // 5. Trigger firing (semi-auto rifles fire strictly ONE round per press; auto fires continuously)
    const triggerHeld = this.fireHeld || this.touchFireHeld;
    const effectiveTrigger = triggerHeld || this.triggerQueued;
    if (this.player.hasWeapon && !this.player.reloading) {
      if (!effectiveTrigger) {
        this.triggerConsumed = false;
      } else if (this.player.ammo <= 0) {
        if (!this.triggerConsumed && this.simTime >= this.player.nextShotTime) {
          this.player.nextShotTime = this.simTime + 0.35;
          this.triggerConsumed = true;
          this.triggerQueued = false;
          if (this.player.reserve > 0) this.triggerReload();
          else this.audio.playEmptyClick();
        }
      } else {
        const res = stepTriggerFire(
          this.simTime,
          this.activeWeapon.fireMode,
          effectiveTrigger,
          this.triggerConsumed,
          this.player.ammo,
          this.player.nextShotTime,
          this.activeWeapon.fireRateRps
        );
        this.player.nextShotTime = res.nextShotTime;
        this.triggerConsumed = res.triggerConsumed;
        if (res.shotsFired > 0 || !triggerHeld) {
          this.triggerQueued = false;
        }
        // If mouse/touch was already released on a rapid tap, immediately reset latch for next tap
        if (!triggerHeld && res.shotsFired > 0) {
          this.triggerConsumed = false;
        }
        if (res.shotsFired > 0) {
          this.player.ammo = res.ammo;
          for (let i = 0; i < res.shotsFired; i++) {
            this.fireShot(horizSpeed / PLAYER_WALK_SPEED);
          }
          // Play iconic M1 Garand "PING!" AND eject the empty en-bloc clip out the top!
          if (this.player.ammo === 0) {
            this.audio.playEmptyPing();
            this.spawnEjectedClip();
          }
          this.emitHud();
        }
      }
    } else {
      this.triggerQueued = false;
      if (!triggerHeld) this.triggerConsumed = false;
    }

    // Play the separate open-air bullet tail hiss right after you stop shooting (or empty the mag)
    const stoppedFiring = !triggerHeld || this.player.ammo <= 0 || this.player.reloading;
    if (this.tailHissTimer > 0 && stoppedFiring) {
      this.tailHissTimer -= dt;
      if (this.tailHissTimer <= 0) {
        this.tailHissTimer = 0;
        this.audio.playBulletTailHiss();
      }
    }

    // Smooth sprint carry blend — drops cleanly to 0 while shooting so gun points straight at target!
    const targetSprint =
      this.player.sprinting && !sprintFiring && !this.player.reloading && !this.player.ads ? 1 : 0;
    const sprintBlendSpeed = sprintFiring ? 20 : 10;
    this.sprintBlend += (targetSprint - this.sprintBlend) * (1 - Math.exp(-sprintBlendSpeed * dt));
    const sprintPose = evaluateSprintArmPose(this.bobDistance, this.sprintBlend);
    this.camRoll += (sprintPose.camRoll - this.camRoll) * (1 - Math.exp(-12 * dt));

    // 6. Camera placement + decaying trauma shake
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.8);
    const shakeAmt = this.shakeTrauma * this.shakeTrauma;
    const shakePitch = Math.sin(this.simTime * 52) * shakeAmt * 0.014;
    const shakeYaw = Math.cos(this.simTime * 43) * shakeAmt * 0.01;
    const bobAmp = this.player.grounded
      ? Math.min(1, horizSpeed / PLAYER_WALK_SPEED) *
        (this.player.ads ? 0.008 : this.player.sprinting ? 0.046 : 0.030)
      : 0;
    const bobY = Math.sin(this.bobDistance * 2.96) * bobAmp;

    this.camera.position.set(this.player.x, this.player.y + this.player.eyeHeight + bobY, this.player.z);
    this.camera.rotation.set(
      THREE.MathUtils.clamp(
        this.player.pitch + this.player.recoilPitch + shakePitch,
        -PLAYER_PITCH_LIMIT,
        PLAYER_PITCH_LIMIT
      ),
      this.player.yaw + this.player.recoilYaw + shakeYaw,
      this.camRoll
    );

    // 7. Update first-person body (visible torso/legs/boots beneath camera) + weapon/arms pose
    this.updatePlayerBody(horizSpeed);
    this.updateViewmodel(dt, horizSpeed, sprintPose);

    // 8. Update dummy state & visuals (stagger, hit flash, KO topple, respawn)
    const dummyRes = stepDummyState(this.dummy, dt);
    if (dummyRes.respawned) {
      this.emitHud();
    }
    const staggerKick = this.dummy.staggerTimer > 0 ? Math.sin(this.dummy.staggerTimer * 28) * 0.14 : 0;
    this.dummyRig.pivot.rotation.x = -(this.dummy.toppleAngle + Math.abs(staggerKick));
    const flashing = this.dummy.hitFlashTimer > 0;
    for (const mat of this.dummyRig.bodyMaterials) {
      mat.emissive.copy(flashing ? this._flashColor : this._baseEmissive);
      mat.emissiveIntensity = flashing ? 0.55 : 0;
    }
    const hpRatio = Math.max(0.0001, this.dummy.hp / this.dummy.maxHp);
    this.dummyRig.hpFill.scale.x = hpRatio;
    this.dummyRig.hpBarGroup.visible = this.dummy.alive;
    this.dummyRig.hpBarGroup.lookAt(this.camera.position);
  }

  private updatePlayerBody(horizSpeed: number): void {
    const body = this.playerBody;
    body.root.visible = this.phase !== 'title';
    body.root.position.set(this.player.x, this.player.y, this.player.z);
    body.root.rotation.y = this.player.yaw;

    const crouchDrop = this.player.crouching ? 0.34 : 0;
    body.torsoGroup.position.y = 0.88 - crouchDrop;
    body.pelvisGroup.position.y = 0.86 - crouchDrop * 0.6;
    body.leftLeg.position.y = 0.84 - crouchDrop * 0.6;
    body.rightLeg.position.y = 0.84 - crouchDrop * 0.6;

    const speedRatio = Math.min(1.45, horizSpeed / PLAYER_WALK_SPEED);
    const strideAmp = this.player.grounded ? 0.54 * speedRatio : 0.26;
    const legSwing = Math.sin(this.bobDistance * 1.65) * strideAmp;
    body.leftLeg.rotation.x = legSwing + (this.player.crouching ? -0.35 : 0);
    body.rightLeg.rotation.x = -legSwing + (this.player.crouching ? -0.35 : 0);
    body.shadowDisc.position.y = 0.012 - this.player.y;
    const shadowScale = Math.max(0.55, 1 - this.player.y * 0.22);
    body.shadowDisc.scale.setScalar(shadowScale);
  }

  private updateViewmodel(
    dt: number,
    horizSpeed: number,
    sprintPose: ReturnType<typeof evaluateSprintArmPose>
  ): void {
    const vm = this.viewWeapon;
    const arms = this.armsRig;
    arms.root.visible = true;

    const k = 1 - Math.exp(-14 * dt);
    this.swayX += (this.targetSwayX - this.swayX) * k;
    this.swayY += (this.targetSwayY - this.swayY) * k;
    this.targetSwayX *= Math.exp(-10 * dt);
    this.targetSwayY *= Math.exp(-10 * dt);

    this.boltKick *= Math.exp(-22 * dt);
    this.weaponRecoilZ *= Math.exp(-16 * dt);
    this.weaponRecoilRotX *= Math.exp(-15 * dt);
    this.drawBlend = Math.max(0, this.drawBlend - dt * 2.8);

    const idleBreathY = Math.sin(this.simTime * 1.85) * 0.0032;
    const speedRatio = Math.min(1, horizSpeed / PLAYER_WALK_SPEED);

    // Unarmed state: player sees both gloved soldier hands breathing/walking/sprinting
    if (!this.player.hasWeapon) {
      vm.root.visible = false;
      this.viewRig.position.set(0, 0, 0);
      this.viewRig.rotation.set(0, 0, 0);
      this.viewRig.scale.setScalar(1);

      const walkSwing = Math.sin(this.bobDistance * 1.65) * 0.036 * speedRatio;
      const walkBobY = Math.abs(Math.cos(this.bobDistance * 1.65)) * 0.020 * speedRatio;

      // Extended forward & separated cleanly away from body so palms sit comfortably out front
      arms.leftArm.root.position.set(
        -0.25 + sprintPose.leftArmSwing.x + this.swayX * 0.5,
        -0.26 + idleBreathY + walkBobY + sprintPose.leftArmSwing.y + this.swayY * 0.45,
        -0.46 + walkSwing + sprintPose.leftArmSwing.z
      );
      arms.leftArm.root.rotation.set(0, 0, 0);
      // Palm faces inward-right (+X), thumb on top (+Y), back of hand outward-left (-X)
      arms.leftArm.handGroup.rotation.set(
        -0.16 + walkSwing * 0.9 + this.sprintBlend * 0.16,
        -0.22,
        1.32
      );
      setHandCurl(arms.leftArm, 0.68, -0.08, -0.18);

      arms.rightArm.root.position.set(
        0.25 + sprintPose.rightArmSwing.x + this.swayX * 0.5,
        -0.26 - idleBreathY + walkBobY + sprintPose.rightArmSwing.y + this.swayY * 0.45,
        -0.46 - walkSwing + sprintPose.rightArmSwing.z
      );
      arms.rightArm.root.rotation.set(0, 0, 0);
      // Palm faces inward-left (-X), thumb on top (+Y), back of hand outward-right (+X)
      arms.rightArm.handGroup.rotation.set(
        -0.16 - walkSwing * 0.9 + this.sprintBlend * 0.16,
        0.22,
        -1.32
      );
      setHandCurl(arms.rightArm, 0.68, -0.08, -0.18);

      this.aimSleeveAtShoulder(arms.leftArm, this._leftShoulderCam);
      this.aimSleeveAtShoulder(arms.rightArm, this._rightShoulderCam);
      return;
    }

    // Armed state: real M1 Garand GLB + hands locked cleanly on walnut wrist & forend
    vm.root.visible = true;
    this.viewRig.scale.setScalar(0.92);

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      vm.muzzleFlash.visible = this.muzzleFlashTimer > 0;
    } else {
      vm.muzzleFlash.visible = false;
    }

    const ads = this.player.adsBlend;
    const bobFactor = (1 - ads * 0.85) * speedRatio * (1 - this.sprintBlend * 0.65);
    const bobX = Math.cos(this.bobDistance * 1.48) * 0.011 * bobFactor;
    const bobY = Math.abs(Math.sin(this.bobDistance * 1.48)) * 0.011 * bobFactor;

    const reloadPhase = this.player.reloading
      ? 1 - this.player.reloadRemaining / M1_GARAND.reloadSeconds
      : 0;
    const rp = this.player.reloading ? evaluateReloadPose(reloadPhase) : null;

    // Hand-carry vs seated top-loaded en-bloc clip attachment:
    // While the right hand lifts and presses the clip (0.18..0.59), parent it directly to
    // handGroup so it NEVER floats separately; at 0.59 it snaps straight into the receiver latch!
    if (rp && reloadPhase >= 0.18 && reloadPhase < 0.59) {
      if (vm.loadedClipGroup.parent !== arms.rightArm.handGroup) {
        arms.rightArm.handGroup.add(vm.loadedClipGroup);
      }
      vm.loadedClipGroup.visible = true;
      vm.loadedClipGroup.position.set(-0.011, -0.043, -0.025);
      vm.loadedClipGroup.rotation.set(-0.05, -0.35, 0.42);
    } else if (rp && reloadPhase >= 0.59 && reloadPhase < 0.90) {
      this.reparentLoadedClipToRifle();
      vm.loadedClipGroup.visible = true;
      vm.loadedClipGroup.position.copy(vm.clipRestLocal);
      vm.loadedClipGroup.rotation.set(0, 0, 0);
    } else {
      this.reparentLoadedClipToRifle();
      vm.loadedClipGroup.visible = false;
    }

    const drawEased = this.drawBlend * this.drawBlend;
    const hipX = 0.21;
    const hipY = -0.19;
    const hipZ = -0.50;
    const adsX = vm.adsOffset.x * 0.92;
    const adsY = vm.adsOffset.y * 0.92;
    const adsZ = vm.adsOffset.z * 0.92;

    this.viewRig.position.set(
      THREE.MathUtils.lerp(hipX, adsX, ads) +
        bobX +
        this.swayX * (1 - ads * 0.72) +
        sprintPose.weaponPos.x +
        (rp ? rp.weaponPos.x : 0),
      THREE.MathUtils.lerp(hipY, adsY, ads) -
        bobY +
        idleBreathY * (1 - ads * 0.8) +
        this.swayY * (1 - ads * 0.72) +
        sprintPose.weaponPos.y +
        (rp ? rp.weaponPos.y : 0) -
        drawEased * 0.24,
      THREE.MathUtils.lerp(hipZ, adsZ, ads) +
        this.weaponRecoilZ +
        sprintPose.weaponPos.z +
        (rp ? rp.weaponPos.z : 0)
    );

    this.viewRig.rotation.set(
      this.weaponRecoilRotX +
        sprintPose.weaponRot.x +
        (rp ? rp.weaponRot.x : 0) -
        drawEased * 0.55,
      sprintPose.weaponRot.y + this.swayX * 0.65 + (rp ? rp.weaponRot.y : 0),
      sprintPose.weaponRot.z + (rp ? rp.weaponRot.z : 0) - drawEased * 0.25
    );

    // Bolt carrier + operating rod lock OPEN when empty (ammo===0), cycle on shot, and slam forward on reload end!
    const boltLockedOpen = this.player.ammo === 0 && !this.player.reloading;
    const totalBolt = boltLockedOpen
      ? 1.0
      : Math.min(1, Math.max(this.boltKick, rp ? rp.boltPull : 0));
    if (vm.opRodObj) vm.opRodObj.position.x = vm.opRodRestX - totalBolt * 0.92;
    if (vm.boltObj) vm.boltObj.position.x = vm.boltRestX - totalBolt * 0.92;
    if (vm.followerObj) {
      const showFollowerUp = boltLockedOpen || (rp !== null && reloadPhase < 0.42);
      vm.followerObj.position.y = vm.followerRestY + (showFollowerUp ? 0.22 : 0);
    }

    // Right firing hand seated cleanly on outer-right face of Garand walnut semi-pistol wrist
    // (GLB wrist center = x:-2.43, y:0.12, z:0 -> local (0, 0.011, +0.231))
    arms.rightArm.root.position.set(
      0.045 + (rp ? rp.rightHandOffset.x : 0),
      -0.018 + (rp ? rp.rightHandOffset.y : 0),
      0.244 + (rp ? rp.rightHandOffset.z : 0)
    );
    arms.rightArm.root.rotation.set(0, 0, 0);
    arms.rightArm.handGroup.rotation.set(
      -0.22 + (rp ? rp.rightHandRot.x : 0),
      0.10 + (rp ? rp.rightHandRot.y : 0),
      -1.36 + (rp ? rp.rightHandRot.z : 0)
    );
    setHandCurl(arms.rightArm, 0.64 + (rp ? rp.rightHandGrip * 0.28 : 0), -0.22, -0.08);

    // Left support hand cradles flush underneath real Garand walnut forend
    // (GLB forend x:0.95..1.08, y:0.13 -> local y:0.012, z:-0.10)
    arms.leftArm.root.position.set(
      -0.006 + (rp ? rp.leftHandOffset.x : 0),
      -0.009 + (rp ? rp.leftHandOffset.y : 0),
      -0.105 + (rp ? rp.leftHandOffset.z : 0)
    );
    arms.leftArm.root.rotation.set(0, 0, 0);
    arms.leftArm.handGroup.rotation.set(
      0.08 + (rp ? rp.leftHandRot.x : 0),
      -0.14 + (rp ? rp.leftHandRot.y : 0),
      Math.PI - 0.34 + (rp ? rp.leftHandRot.z : 0)
    );
    setHandCurl(arms.leftArm, 0.56 + (rp ? rp.leftHandGrip * 0.35 : 0), 0.04, -0.06);

    const clipArmLift =
      this.player.reloading && reloadPhase >= 0.16 && reloadPhase <= 0.94
        ? Math.sin(((reloadPhase - 0.16) / 0.78) * Math.PI)
        : 0;
    this._v3.set(
      this._rightShoulderCam.x + (this._rightReloadElbowCam.x - this._rightShoulderCam.x) * clipArmLift,
      this._rightShoulderCam.y + (this._rightReloadElbowCam.y - this._rightShoulderCam.y) * clipArmLift,
      this._rightShoulderCam.z + (this._rightReloadElbowCam.z - this._rightShoulderCam.z) * clipArmLift
    );
    this.aimSleeveAtShoulder(arms.leftArm, this._leftArmedElbowCam);
    this.aimSleeveAtShoulder(arms.rightArm, this._v3);
  }

  private reparentLoadedClipToRifle(): void {
    if (this.viewWeapon.loadedClipGroup.parent !== this.viewWeapon.root) {
      this.viewWeapon.root.add(this.viewWeapon.loadedClipGroup);
    }
  }

  private aimSleeveAtShoulder(arm: FirstPersonArmsRig['leftArm'], shoulderCam: THREE.Vector3): void {
    // Convert camera-space shoulder socket into viewRig local space (zero GC)
    const invScale = 1 / Math.max(0.001, this.viewRig.scale.x);
    this._quat.copy(this.viewRig.quaternion).invert();
    this._v1
      .copy(shoulderCam)
      .sub(this.viewRig.position)
      .applyQuaternion(this._quat)
      .multiplyScalar(invScale);
    // Direction from wrist joint (arm.root.position) straight toward shoulder socket
    this._v2.copy(this._v1).sub(arm.root.position);
    if (this._v2.lengthSq() > 1e-6) {
      this._v2.normalize();
      arm.sleevePivot.quaternion.setFromUnitVectors(this._fwdZ, this._v2);
    }
  }

  private emitPickupPrompt(): void {
    const cb = this.callbacks.onPickupPrompt;
    if (!cb) return;
    if (this.phase !== 'playing' || this.player.hasWeapon) {
      cb({
        visible: false,
        x: 0,
        y: 0,
        opacity: 0,
        canPickup: false,
        distance: 99,
        label: M1_GARAND.name,
      });
      return;
    }

    const pickup = isWithinPickupRange(
      this.player.x,
      this.player.z,
      this.groundWeaponPos.x,
      this.groundWeaponPos.z,
      M1_GARAND.pickupRadius
    );
    const opacity = computePickupPromptAlpha(pickup.distance, 9.5, 2.8);
    if (opacity <= 0.01) {
      cb({
        visible: false,
        x: 0,
        y: 0,
        opacity: 0,
        canPickup: false,
        distance: pickup.distance,
        label: M1_GARAND.name,
      });
      return;
    }

    this._v1.set(this.groundWeaponPos.x, 0.22, this.groundWeaponPos.z);
    this._v1.project(this.camera);
    const inFront = this._v1.z >= -1 && this._v1.z <= 1;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const px = (this._v1.x * 0.5 + 0.5) * w;
    const py = (-this._v1.y * 0.5 + 0.5) * h;
    const onScreen = inFront && px >= -100 && px <= w + 100 && py >= -40 && py <= h + 40;

    cb({
      visible: onScreen,
      x: px,
      y: py,
      opacity: onScreen ? opacity : 0,
      canPickup: pickup.canPickup,
      distance: pickup.distance,
      label: M1_GARAND.name,
    });
  }

  private fireShot(speedRatio: number): void {
    this.shotsFired += 1;
    // Keep rifle aimed forward briefly after each shot while sprinting
    if (this.player.sprinting) {
      this.sprintFireTimer = 0.42;
      this.sprintBlend = 0;
    }
    const spreadRad = computeSpreadRad(
      M1_GARAND,
      this.player.adsBlend,
      speedRatio,
      this.player.spreadBonus
    );
    const offset = sampleDiscSpread(spreadRad, Math.random(), Math.random());

    // Build shot ray from camera eye (exact crosshair hitscan)
    this._euler.set(
      this.camera.rotation.x + offset.pitchOffset,
      this.camera.rotation.y + offset.yawOffset,
      0,
      'YXZ'
    );
    this._v1.set(0, 0, -1).applyEuler(this._euler).normalize();
    this._raycaster.set(this.camera.position, this._v1);
    this._raycaster.near = 0.08;
    this._raycaster.far = 140;

    const hits = this._raycaster.intersectObjects(this.raycastTargets, false);
    const endPoint = this._v2.copy(this.camera.position).addScaledVector(this._v1, 90);
    let hitNormal: THREE.Vector3 | null = null;
    let hitDummy = false;

    if (hits.length > 0) {
      const hit = hits[0];
      endPoint.copy(hit.point);
      hitNormal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : null;

      if (hit.object.userData.isDummyHitbox && this.dummy.alive) {
        hitDummy = true;
        const zone = (hit.object.userData.hitZone as HitZone) || 'torso';
        const dmg = computeDamageAtDistance(M1_GARAND, hit.distance, zone);
        const { knockedOut } = applyDummyDamage(this.dummy, dmg, zone === 'head');
        this.lastHitZone = zone;
        this.lastDamage = dmg;
        this.hitMarkerId += 1;
        this.hitMarkerCrit = zone === 'head' || knockedOut;
        this.audio.playHit(zone === 'head', knockedOut);
        this.spawnSparks(endPoint, hitNormal, knockedOut ? 14 : 7, 0xffd27a);
        if (knockedOut) {
          this.hitstopTimer = 0.045;
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.36);
        }
      } else {
        this.spawnSparks(endPoint, hitNormal, 6, 0xcac6b4);
        this.spawnDecal(endPoint, hitNormal);
      }
    }

    // Muzzle tracer from rifle barrel to hit point
    this.viewWeapon.muzzlePoint.getWorldPosition(this._v3);
    this.spawnTracer(this._v3, endPoint);
    this.spawnShellCasing();

    // Weapon kick, bolt snap, muzzle flash, audio
    this.boltKick = 1.0;
    this.weaponRecoilZ = this.player.ads ? 0.048 : 0.072;
    this.weaponRecoilRotX = this.player.ads ? 0.062 : 0.105;
    this.muzzleFlashTimer = 0.048;
    this.viewWeapon.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    this.viewWeapon.muzzleFlash.visible = true;

    this.player.recoilPitch += M1_GARAND.recoilPitchRad * (this.player.ads ? 0.72 : 1.0);
    this.player.recoilYaw += (Math.random() - 0.5) * M1_GARAND.recoilYawRad;
    this.player.spreadBonus = Math.min(
      M1_GARAND.maxSpreadBonus,
      this.player.spreadBonus + M1_GARAND.shotSpreadGrowth
    );
    this.shakeTrauma = Math.min(1, this.shakeTrauma + (hitDummy ? 0.24 : 0.16));
    this.audio.playShot();
    // Arm post-burst tail crossfade (125ms matches the dry shot's 145ms end smoothly)
    this.tailHissTimer = 0.125;
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3): void {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    const arr = t.posAttr.array as Float32Array;
    arr[0] = start.x;
    arr[1] = start.y;
    arr[2] = start.z;
    arr[3] = end.x;
    arr[4] = end.y;
    arr[5] = end.z;
    t.posAttr.needsUpdate = true;
    t.life = t.maxLife;
    t.mat.opacity = 0.85;
    t.line.visible = true;
  }

  private spawnSparks(
    point: THREE.Vector3,
    normal: THREE.Vector3 | null,
    count: number,
    _colorHex: number
  ): void {
    for (let i = 0; i < count; i++) {
      const s = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparks.length;
      s.active = true;
      s.life = 0.22 + Math.random() * 0.18;
      s.maxLife = s.life;
      s.pos.copy(point);
      s.scale = 0.7 + Math.random() * 0.9;
      const nx = normal ? normal.x : 0;
      const ny = normal ? normal.y : 1;
      const nz = normal ? normal.z : 0;
      s.vel.set(
        nx * 2.2 + (Math.random() - 0.5) * 4.2,
        ny * 2.2 + 1.2 + Math.random() * 3.0,
        nz * 2.2 + (Math.random() - 0.5) * 4.2
      );
    }
  }

  private upgradeWeaponPoolsFromGlb(rig: M1GarandRig): void {
    // Replace fallback brass shell cylinders with the real GLB .30-06 casing mesh!
    if (rig.casingTemplate) {
      for (const sh of this.shells) {
        const wasVisible = sh.mesh.visible;
        const pos = sh.mesh.position.clone();
        this.scene.remove(sh.mesh);
        const realCasing = rig.casingTemplate.clone(true);
        realCasing.visible = wasVisible;
        realCasing.position.copy(pos);
        this.scene.add(realCasing);
        sh.mesh = realCasing;
      }
    }
    // Populate ejectable empty en-bloc clip pool from the real GLB empty clip node!
    if (rig.emptyClipTemplate && this.ejectedClips.length === 0) {
      for (let i = 0; i < 4; i++) {
        const clipMesh = rig.emptyClipTemplate.clone(true);
        clipMesh.visible = false;
        this.scene.add(clipMesh);
        this.ejectedClips.push({
          mesh: clipMesh,
          active: false,
          vel: new THREE.Vector3(),
          rotVel: new THREE.Vector3(),
          life: 0,
        });
      }
    }
  }

  private spawnEjectedClip(): void {
    if (this.ejectedClips.length === 0) return;
    const cl = this.ejectedClips[this.clipCursor];
    this.clipCursor = (this.clipCursor + 1) % this.ejectedClips.length;
    this.viewWeapon.ejectPoint.getWorldPosition(this._v1);
    cl.mesh.position.copy(this._v1);
    cl.mesh.visible = true;
    cl.active = true;
    cl.life = 3.2;

    // Iconic M1 Garand upward pop + forward-right tumble spin!
    const cosY = Math.cos(this.player.yaw);
    const sinY = Math.sin(this.player.yaw);
    cl.vel.set(
      cosY * (0.45 + Math.random() * 0.25) - sinY * 0.55,
      2.65 + Math.random() * 0.45,
      -sinY * (0.45 + Math.random() * 0.25) - cosY * 0.55
    );
    cl.rotVel.set(16 + Math.random() * 6, (Math.random() - 0.5) * 8, 12 + Math.random() * 6);
  }

  private spawnShellCasing(): void {
    const sh = this.shells[this.shellCursor];
    this.shellCursor = (this.shellCursor + 1) % this.shells.length;
    this.viewWeapon.ejectPoint.getWorldPosition(this._v1);
    sh.mesh.position.copy(this._v1);
    sh.mesh.visible = true;
    sh.active = true;
    sh.life = 2.6;

    // Eject cleanly up and right relative to player look direction
    const cosY = Math.cos(this.player.yaw);
    const sinY = Math.sin(this.player.yaw);
    sh.vel.set(
      cosY * (1.8 + Math.random() * 0.8) - sinY * 0.4,
      1.6 + Math.random() * 0.6,
      -sinY * (1.8 + Math.random() * 0.8) - cosY * 0.4
    );
    sh.rotVel.set(Math.random() * 14, Math.random() * 14, Math.random() * 14);
  }

  private spawnDecal(point: THREE.Vector3, normal: THREE.Vector3 | null): void {
    if (!normal) return;
    const d = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    d.position.copy(point).addScaledVector(normal, 0.015);
    d.lookAt(point.x + normal.x, point.y + normal.y, point.z + normal.z);
    d.visible = true;
  }

  private updateVfx(dt: number): void {
    // Update tracer lines
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) {
          t.line.visible = false;
        } else {
          t.mat.opacity = (t.life / t.maxLife) * 0.85;
        }
      }
    }

    // Update instanced sparks
    let sparksDirty = false;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      sparksDirty = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        this._mat4.makeScale(0, 0, 0);
        this.sparkInstanced.setMatrixAt(i, this._mat4);
        continue;
      }
      s.vel.y -= 13.5 * dt;
      s.pos.addScaledVector(s.vel, dt);
      if (s.pos.y < 0.02) {
        s.pos.y = 0.02;
        s.vel.y *= -0.35;
      }
      const k = (s.life / s.maxLife) * s.scale;
      this._v1.set(k, k, k);
      this._quat.identity();
      this._mat4.compose(s.pos, this._quat, this._v1);
      this.sparkInstanced.setMatrixAt(i, this._mat4);
    }
    if (sparksDirty) {
      this.sparkInstanced.instanceMatrix.needsUpdate = true;
    }

    // Update brass shell casings & ejected steel en-bloc clips
    for (const pool of [this.shells, this.ejectedClips]) {
      for (const sh of pool) {
        if (!sh.active) continue;
        sh.life -= dt;
        if (sh.life <= 0) {
          sh.active = false;
          sh.mesh.visible = false;
          continue;
        }
        sh.vel.y -= 12 * dt;
        sh.mesh.position.addScaledVector(sh.vel, dt);
        sh.mesh.rotation.x += sh.rotVel.x * dt;
        sh.mesh.rotation.y += sh.rotVel.y * dt;
        sh.mesh.rotation.z += sh.rotVel.z * dt;
        if (sh.mesh.position.y < 0.025) {
          sh.mesh.position.y = 0.025;
          sh.vel.y *= -0.32;
          sh.vel.x *= 0.6;
          sh.vel.z *= 0.6;
          sh.rotVel.multiplyScalar(0.5);
        }
      }
    }

    // Drift distant battlefield smoke plumes smoothly upward
    for (const p of this.smokePlumes) {
      p.age += dt;
      if (p.age >= p.life) p.age -= p.life;
      const t = p.age / p.life;
      const fade = Math.sin(t * Math.PI);
      const scale = 8 + t * p.maxScale;
      p.sprite.position.set(p.baseX + t * p.driftX * 6, 1.5 + t * p.riseSpeed * 7, p.baseZ);
      p.sprite.scale.set(scale, scale * 0.85, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = fade * 0.38;
    }

    // Gentle wind ripple on battle pennants
    for (let i = 0; i < this.flags.length; i++) {
      this.flags[i].rotation.y = Math.sin(this.simTime * 2.8 + i * 1.4) * 0.16;
    }

    // Zero-upload drifting mist motes (transforms mesh instead of uploading vertex buffer!)
    if (this.dustPoints) {
      this.dustPoints.position.x = Math.sin(this.simTime * 0.22) * 3.8;
      this.dustPoints.position.y = Math.cos(this.simTime * 0.19) * 0.65;
      this.dustPoints.position.z = Math.cos(this.simTime * 0.14) * 2.2;
    }

    this.updateRain(dt);
  }

  private updateRain(dt: number): void {
    if (!this.rainPosAttr) return;
    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    const spanXZ = 16;
    const halfXZ = 8;
    const maxH = 10;
    const vx = -1.6;
    const vy = -16.5;
    const vz = -0.9;

    const arr = this.rainPosAttr.array as Float32Array;
    const count = this.rainActiveCount;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const spd = this.rainDropSpeed[i];
      let x = this.rainDropsPos[i3] + vx * spd * dt;
      let y = this.rainDropsPos[i3 + 1] + vy * spd * dt;
      let z = this.rainDropsPos[i3 + 2] + vz * spd * dt;

      if (y < 0.05) {
        y += maxH;
        x = camX + (Math.random() - 0.5) * spanXZ;
        z = camZ + (Math.random() - 0.5) * spanXZ;
      } else {
        x -= Math.floor((x - camX + halfXZ) / spanXZ) * spanXZ;
        z -= Math.floor((z - camZ + halfXZ) / spanXZ) * spanXZ;
      }

      this.rainDropsPos[i3] = x;
      this.rainDropsPos[i3 + 1] = y;
      this.rainDropsPos[i3 + 2] = z;

      const dxCam = x - camX;
      const dzCam = z - camZ;
      const vIdx = i * 6;
      if (dxCam * dxCam + dzCam * dzCam < 0.72) {
        arr[vIdx] = 0;
        arr[vIdx + 1] = -20;
        arr[vIdx + 2] = 0;
        arr[vIdx + 3] = 0;
        arr[vIdx + 4] = -20;
        arr[vIdx + 5] = 0;
      } else {
        const streakSec = 0.032 * spd;
        arr[vIdx] = x;
        arr[vIdx + 1] = y;
        arr[vIdx + 2] = z;
        arr[vIdx + 3] = x - vx * streakSec;
        arr[vIdx + 4] = y - vy * streakSec;
        arr[vIdx + 5] = z - vz * streakSec;
      }
    }
    this.rainPosAttr.needsUpdate = true;

    if (this.splashInstanced && this.splashActiveCount > 0) {
      for (let i = 0; i < MAX_RAIN_SPLASHES; i++) {
        if (i >= this.splashActiveCount) {
          this._mat4.makeScale(0, 0, 0);
          this.splashInstanced.setMatrixAt(i, this._mat4);
          continue;
        }
        const sp = this.splashState[i];
        sp.age += dt;
        if (sp.age >= sp.life) {
          sp.age = 0;
          sp.x = camX + (Math.random() - 0.5) * 20;
          sp.z = camZ + (Math.random() - 0.5) * 20;
        }
        const t = sp.age / sp.life;
        const sc = Math.sin(t * Math.PI) * 1.45;
        this._v1.set(sp.x, 0.08, sp.z);
        this._quat.identity();
        this._v2.set(sc, 1, sc);
        this._mat4.compose(this._v1, this._quat, this._v2);
        this.splashInstanced.setMatrixAt(i, this._mat4);
      }
      this.splashInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  private emitHud(): void {
    const pickup = this.player.hasWeapon
      ? { canPickup: false, distance: 99 }
      : isWithinPickupRange(
          this.player.x,
          this.player.z,
          this.groundWeaponPos.x,
          this.groundWeaponPos.z,
          M1_GARAND.pickupRadius
        );
    const dummyDist = Math.hypot(this.player.x - this.dummy.x, this.player.z - this.dummy.z);
    const speedRatio = Math.min(1, Math.hypot(this.player.vx, this.player.vz) / PLAYER_WALK_SPEED);
    const spreadRad = computeSpreadRad(
      M1_GARAND,
      this.player.adsBlend,
      speedRatio,
      this.player.spreadBonus
    );
    const spreadPx = Math.round(
      Math.max(6, Math.min(54, spreadRad * 480 + (this.player.hasWeapon ? 4 : 0)))
    );

    this.callbacks.onHudUpdate({
      phase: this.phase,
      hasWeapon: this.player.hasWeapon,
      weaponName: this.player.hasWeapon ? this.activeWeapon.name : 'Unarmed',
      weaponCategory: this.activeWeapon.category,
      fireMode: this.activeWeapon.fireMode,
      weaponIconPath: this.activeWeapon.iconPath,
      caliber: this.activeWeapon.caliber,
      ammo: this.player.ammo,
      magSize: this.activeWeapon.magSize,
      reserve: this.player.reserve,
      reloading: this.player.reloading,
      reloadProgress: this.player.reloading
        ? Math.max(0, Math.min(1, 1 - this.player.reloadRemaining / this.activeWeapon.reloadSeconds))
        : 0,
      canPickup: pickup.canPickup,
      pickupDistance: Math.round(pickup.distance * 10) / 10,
      pickupLabel: this.activeWeapon.name,
      ads: this.player.ads,
      crouching: this.player.crouching,
      sprinting: this.player.sprinting,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      dummyHp: this.dummy.hp,
      dummyMaxHp: this.dummy.maxHp,
      dummyAlive: this.dummy.alive,
      dummyRespawnSec: Number(this.dummy.respawnTimer.toFixed(1)),
      dummyDistance: Math.round(dummyDist),
      kos: this.dummy.kos,
      shotsFired: this.shotsFired,
      shotsHit: this.dummy.shotsHit,
      headshots: this.dummy.headshots,
      lastHitZone: this.lastHitZone,
      lastDamage: this.lastDamage,
      pointerLocked: this.pointerLocked,
      muted: this.audio.isMuted(),
      fps: Math.round(this.fpsSmoothed),
      quality: this.quality,
      sensitivity: this.sensitivity,
      controlMode: this.controlMode,
      isTouchActive: this.isTouchUiActive(),
      spreadPx,
      hitMarkerId: this.hitMarkerId,
      hitMarkerCrit: this.hitMarkerCrit,
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.isTimeoutFrame) clearTimeout(this.frameId);
    else cancelAnimationFrame(this.frameId);

    this.resizeObserver?.disconnect();

    const canvas = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onWindowBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    canvas.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    canvas.removeEventListener('contextmenu', this.onContextMenuBound);
    canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    if (document.pointerLockElement === canvas) {
      document.exitPointerLock?.();
    }

    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    this.textures.dispose();
    this.envRT?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}

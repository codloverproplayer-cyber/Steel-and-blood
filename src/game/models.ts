import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { HitZone } from './types';
import type { ProceduralTextureSet } from './textures';

export const GARAND_MODEL_SCALE = 0.095;
// Exact internal clip well position inside the GLB receiver (taken from empty clip node)
const GARAND_CLIP_WELL_GLB = { x: -1.2353, y: 0.3462, z: 0.0007 };

export interface M1GarandRig {
  root: THREE.Group;
  /** Rotated/scaled GLB inner frame (+X muzzle -> -Z forward, +Z right -> +X right) */
  modelFrame: THREE.Group;
  /** Separate operating rod / charging handle node (moves along GLB -X when pulled back) */
  opRodObj: THREE.Object3D | null;
  opRodRestX: number;
  /** Separate bolt carrier node (moves along GLB -X with op-rod) */
  boltObj: THREE.Object3D | null;
  boltRestX: number;
  /** Separate internal follower (rises when empty clip ejects) */
  followerObj: THREE.Object3D | null;
  followerRestY: number;
  /** Separate trigger */
  triggerObj: THREE.Object3D | null;
  /** Loaded 8-round en-bloc clip positioned cleanly over/in the top loading port */
  loadedClipGroup: THREE.Group;
  /** Local-space clip well rest coordinates (in rig local space, matching loadedClipGroup) */
  clipRestLocal: THREE.Vector3;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  ejectPoint: THREE.Object3D;
  /** Local-space sightline offset relative to camera when ADS=1 */
  adsOffset: THREE.Vector3;
  /** Cloned .30-06 brass cartridge mesh extracted from the GLB for ejected casings */
  casingTemplate: THREE.Group | null;
  /** Cloned empty 8-round steel en-bloc clip extracted from the GLB for ejecting ping clip */
  emptyClipTemplate: THREE.Group | null;
  /** Set true once the shared GLB finishes loading and attaches meshes */
  ready: boolean;
}

export interface FingerRig {
  knuckle: THREE.Group;
  mid: THREE.Group;
}

export interface ArmRig {
  root: THREE.Group;
  handGroup: THREE.Group;
  sleevePivot: THREE.Group;
  fingers: FingerRig[];
  thumbBase: THREE.Group;
  thumbTip: THREE.Group;
  side: -1 | 1;
}

export interface FirstPersonArmsRig {
  root: THREE.Group;
  leftArm: ArmRig;
  rightArm: ArmRig;
}

/**
 * Full soldier character rig shared by local first-person player (head/arms hidden
 * so camera never clips inside skull) and future LAN remote players (full body visible).
 */
export interface SoldierCharacterRig {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  pelvisGroup: THREE.Group;
  headGroup: THREE.Group;
  armsGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  shadowDisc: THREE.Mesh;
}

export interface DummyRig {
  root: THREE.Group;
  pivot: THREE.Group;
  hitMeshes: THREE.Object3D[];
  bodyMaterials: THREE.MeshLambertMaterial[];
  hpFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
}

interface GarandSharedAssets {
  sourceScene: THREE.Group;
  casingTemplate: THREE.Group | null;
  emptyClipTemplate: THREE.Group | null;
}

let cachedGarandPromise: Promise<GarandSharedAssets> | null = null;

function createGarandMaterials(textures: ProceduralTextureSet): Record<string, THREE.Material> {
  return {
    // Rich oiled American walnut using existing procedural grain texture
    wood_walnut: new THREE.MeshLambertMaterial({
      color: 0xd9b894,
      map: textures.walnut,
      side: THREE.DoubleSide,
    }),
    // Parkerized WWII steel (lighter than pure black so it reads crisp without IBL on Intel HD 600!)
    anodised_aluminium: new THREE.MeshPhongMaterial({
      color: 0x3f4642,
      specular: 0xa4afa8,
      shininess: 44,
      side: THREE.DoubleSide,
    }),
    brass: new THREE.MeshPhongMaterial({
      color: 0xd8b552,
      specular: 0xffeba8,
      shininess: 72,
      side: THREE.DoubleSide,
    }),
    copper: new THREE.MeshPhongMaterial({
      color: 0xc26e3a,
      specular: 0xffc090,
      shininess: 58,
      side: THREE.DoubleSide,
    }),
  };
}

function findGlbNode(root: THREE.Object3D, rawName: string): THREE.Object3D | undefined {
  return (
    root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(rawName)) ||
    root.getObjectByName(rawName)
  );
}

function getSharedGarandAssets(): Promise<GarandSharedAssets> {
  if (!cachedGarandPromise) {
    const loader = new GLTFLoader();
    cachedGarandPromise = new Promise<GarandSharedAssets>((resolve, reject) => {
      loader.load(
        '/assets/models/m1_garand.glb',
        (gltf) => {
          const scene = gltf.scene;
          // Pre-extract clean templates for flying .30-06 brass casing & empty en-bloc clip
          const casingNode = findGlbNode(scene, '3006_0');
          const emptyClipNode = findGlbNode(scene, '3006 m1gar clip 8rnd empty (garand)_1');

          const casingTemplate = casingNode ? (casingNode.clone(true) as THREE.Group) : null;
          if (casingTemplate) {
            casingTemplate.position.set(0, 0, 0);
            casingTemplate.rotation.set(0, 0, Math.PI / 2);
            casingTemplate.scale.setScalar(GARAND_MODEL_SCALE);
          }

          const emptyClipTemplate = emptyClipNode ? (emptyClipNode.clone(true) as THREE.Group) : null;
          if (emptyClipTemplate) {
            emptyClipTemplate.position.set(0, 0, 0);
            emptyClipTemplate.rotation.set(0, Math.PI / 2, 0);
            emptyClipTemplate.scale.setScalar(GARAND_MODEL_SCALE);
          }

          resolve({
            sourceScene: scene,
            casingTemplate,
            emptyClipTemplate,
          });
        },
        undefined,
        reject
      );
    });
  }
  return cachedGarandPromise;
}

/**
 * Loads the WWII M1 Garand GLB model oriented facing -Z (downrange).
 * Returns the rig immediately and populates its sub-meshes asynchronously once the
 * single shared GLB finishes decoding (~10ms locally).
 */
export function buildM1Garand(
  textures: ProceduralTextureSet,
  castShadow: boolean,
  onReady?: (rig: M1GarandRig) => void
): M1GarandRig {
  const root = new THREE.Group();
  root.name = 'm1_garand';

  const modelFrame = new THREE.Group();
  // GLB +X (muzzle) -> local -Z (downrange), +Y up, +Z (op-rod right) -> local +X
  modelFrame.rotation.y = Math.PI / 2;
  modelFrame.scale.setScalar(GARAND_MODEL_SCALE);
  root.add(modelFrame);

  // Loaded en-bloc clip sits in its own local-space group aligned straight above the clip well
  const clipRestLocal = new THREE.Vector3(
    GARAND_CLIP_WELL_GLB.z * GARAND_MODEL_SCALE,
    GARAND_CLIP_WELL_GLB.y * GARAND_MODEL_SCALE,
    -GARAND_CLIP_WELL_GLB.x * GARAND_MODEL_SCALE
  );
  const loadedClipGroup = new THREE.Group();
  loadedClipGroup.name = 'garand_loaded_clip';
  loadedClipGroup.position.copy(clipRestLocal);
  loadedClipGroup.visible = false;
  root.add(loadedClipGroup);

  // Exact muzzle tip & top ejection port derived from GLB vertex measurements:
  //   Muzzle GLB = (5.53, 0.55, 0) -> local (0, 0.052, -0.525)
  //   Eject/Clip GLB = (-1.235, 0.72, 0.02) -> local (0.002, 0.068, +0.117)
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.052, -0.535);
  root.add(muzzlePoint);

  const ejectPoint = new THREE.Object3D();
  ejectPoint.position.set(0.012, 0.072, 0.117);
  root.add(ejectPoint);

  const flashMat = new THREE.MeshBasicMaterial({
    map: textures.muzzleFlash,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), flashMat);
  muzzleFlash.position.set(0, 0.052, -0.575);
  muzzleFlash.visible = false;
  const flashCross = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.30), flashMat);
  flashCross.rotation.y = Math.PI / 2;
  muzzleFlash.add(flashCross);
  root.add(muzzleFlash);

  const rig: M1GarandRig = {
    root,
    modelFrame,
    opRodObj: null,
    opRodRestX: 0,
    boltObj: null,
    boltRestX: 0,
    followerObj: null,
    followerRestY: 0,
    triggerObj: null,
    loadedClipGroup,
    clipRestLocal,
    muzzlePoint,
    muzzleFlash,
    ejectPoint,
    // Exact rear sight peep ring center from GLB: (-1.855, 0.877, 0) -> local (0, 0.08332, +0.1762)
    // Front sight blade tip from GLB: (5.29, 0.887, 0) -> local (0, 0.08427, -0.5026)
    adsOffset: new THREE.Vector3(0, -0.0835, -0.40),
    casingTemplate: null,
    emptyClipTemplate: null,
    ready: false,
  };

  void getSharedGarandAssets()
    .then((assets) => {
      const mats = createGarandMaterials(textures);
      const clone = assets.sourceScene.clone(true);

      const applyLightweightMats = (obj: THREE.Object3D): void => {
        obj.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          const matName = origMat?.name || '';
          mesh.material = mats[matName] || mats.anodised_aluminium;
          mesh.castShadow = castShadow;
          mesh.receiveShadow = false;
        });
      };

      // Hide loose display props inside the main GLB frame (we drive clip & casing separately)
      const looseCasing = findGlbNode(clone, '3006_0');
      if (looseCasing) looseCasing.visible = false;

      const emptyClipInGun = findGlbNode(clone, '3006 m1gar clip 8rnd empty (garand)_1');
      if (emptyClipInGun) emptyClipInGun.visible = false;

      const loadedClipInGun = findGlbNode(clone, '3006 m1gar clip 8rnd (garand)_2');
      if (loadedClipInGun) {
        loadedClipInGun.removeFromParent();
        loadedClipInGun.position.set(0, 0, 0);
        loadedClipInGun.rotation.set(0, Math.PI / 2, 0);
        loadedClipInGun.scale.setScalar(GARAND_MODEL_SCALE);
        applyLightweightMats(loadedClipInGun);
        rig.loadedClipGroup.add(loadedClipInGun);
      }

      applyLightweightMats(clone);
      rig.modelFrame.add(clone);

      const opRod = findGlbNode(clone, 'm1gar reload handle_4') || null;
      const bolt = findGlbNode(clone, 'm1gar bolt carrier_8') || null;
      const follower = findGlbNode(clone, 'm1gar follower_5') || null;
      const trigger = findGlbNode(clone, 'm1gar trigga_6') || null;

      rig.opRodObj = opRod;
      rig.opRodRestX = opRod ? opRod.position.x : 0;
      rig.boltObj = bolt;
      rig.boltRestX = bolt ? bolt.position.x : 0;
      rig.followerObj = follower;
      rig.followerRestY = follower ? follower.position.y : 0;
      rig.triggerObj = trigger;

      if (assets.casingTemplate) {
        const casingCopy = assets.casingTemplate.clone(true);
        applyLightweightMats(casingCopy);
        rig.casingTemplate = casingCopy;
      }
      if (assets.emptyClipTemplate) {
        const clipCopy = assets.emptyClipTemplate.clone(true);
        applyLightweightMats(clipCopy);
        rig.emptyClipTemplate = clipCopy;
      }

      rig.ready = true;
      onReady?.(rig);
    })
    .catch((err) => {
      console.error('Failed to load M1 Garand GLB:', err);
    });

  return rig;
}

/**
 * Anatomically structured first-person gloved hands & olive jacket sleeves.
 * Each hand is built in a clean palm-down local frame:
 *   +Z = wrist / shoulder, -Z = fingertips, +Y = dorsal back of hand, -Y = palm.
 *   Index + thumb sit on innerSide (-side * X); pinky sits on outerSide (+side * X).
 * Negative rotation.x on finger pivots curls fingers cleanly into the palm (-Y).
 */
export function buildFirstPersonArms(): FirstPersonArmsRig {
  const root = new THREE.Group();
  root.name = 'fp_arms';

  const sleeveMat = new THREE.MeshLambertMaterial({ color: 0x4b573b });
  const cuffMat = new THREE.MeshLambertMaterial({ color: 0x39422d });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xc99f7d });
  const gloveBackMat = new THREE.MeshLambertMaterial({ color: 0x2c2620 });
  const palmSuedeMat = new THREE.MeshLambertMaterial({ color: 0x4a3d31 });
  const knuckleMat = new THREE.MeshPhongMaterial({
    color: 0x201c17,
    specular: 0x52483c,
    shininess: 22,
  });

  const makeArm = (side: -1 | 1): ArmRig => {
    const innerSide = -side as -1 | 1; // Left hand (-1): thumb/index on +X. Right hand (+1): thumb/index on -X.
    const armRoot = new THREE.Group();

    // Dedicated sleevePivot runs purely along +Z (0,0,0 -> 0,0,+L) and gets aimed at shoulder
    const sleevePivot = new THREE.Group();

    const wristBall = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), skinMat);
    sleevePivot.add(wristBall);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.023, 0.056, 10), skinMat);
    wrist.rotation.x = Math.PI / 2;
    wrist.position.set(0, 0, 0.026);
    sleevePivot.add(wrist);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.034, 0.052, 12), cuffMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0, 0.068);
    sleevePivot.add(cuff);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.037, 0.62, 12), sleeveMat);
    forearm.rotation.x = Math.PI / 2;
    forearm.position.set(0, 0, 0.38);
    sleevePivot.add(forearm);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), sleeveMat);
    cap.position.set(0, 0, 0.69);
    sleevePivot.add(cap);

    armRoot.add(sleevePivot);

    // Palm-down anatomical hand centered at wrist (0,0,0) extending forward to -Z
    const handGroup = new THREE.Group();

    // Clean tactical wrist strap hiding seam between glove leather and skin wrist
    const wristStrap = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.025, 0.018), knuckleMat);
    wristStrap.position.set(0, 0.001, -0.004);
    handGroup.add(wristStrap);

    // Dorsal back of hand (dark leather, +Y)
    const dorsal = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.015, 0.060), gloveBackMat);
    dorsal.position.set(0, 0.006, -0.033);
    handGroup.add(dorsal);

    // Softly rounded wrist heel connecting smoothly into wrist strap
    const wristHeel = new THREE.Mesh(new THREE.SphereGeometry(0.029, 10, 8), gloveBackMat);
    wristHeel.scale.set(1.02, 0.56, 1.02);
    wristHeel.position.set(0, 0.001, -0.007);
    handGroup.add(wristHeel);

    // Inner palm grip pad (warmer worn suede, -Y)
    const palmPad = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.012, 0.058), palmSuedeMat);
    palmPad.position.set(0, -0.006, -0.030);
    handGroup.add(palmPad);

    // Thenar muscle pad at base of thumb on palm side
    const thumbPad = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), palmSuedeMat);
    thumbPad.scale.set(0.95, 0.72, 1.25);
    thumbPad.position.set(innerSide * 0.020, -0.007, -0.014);
    handGroup.add(thumbPad);

    // Four articulated hierarchical fingers ordered side-by-side along X: Index -> Pinky
    const specs = [
      { x: innerSide * 0.021, z: -0.062, pLen: 0.032, dLen: 0.026, r: 0.0068 }, // Index
      { x: innerSide * 0.007, z: -0.065, pLen: 0.036, dLen: 0.029, r: 0.0071 }, // Middle
      { x: -innerSide * 0.007, z: -0.063, pLen: 0.033, dLen: 0.026, r: 0.0067 }, // Ring
      { x: -innerSide * 0.021, z: -0.058, pLen: 0.027, dLen: 0.021, r: 0.0059 }, // Pinky
    ];

    const fingers: FingerRig[] = [];
    for (const s of specs) {
      // Protective leather knuckle dome
      const knuckleDome = new THREE.Mesh(new THREE.SphereGeometry(s.r * 1.18, 8, 6), knuckleMat);
      knuckleDome.position.set(s.x, 0.006, s.z);
      handGroup.add(knuckleDome);

      const knuckle = new THREE.Group();
      knuckle.position.set(s.x, 0.001, s.z);

      // Proximal phalanx runs strictly forward from (0,0,0) -> (0,0,-pLen)
      const prox = new THREE.Mesh(
        new THREE.CylinderGeometry(s.r * 0.92, s.r, s.pLen, 8),
        gloveBackMat
      );
      prox.rotation.x = Math.PI / 2;
      prox.position.set(0, 0, -s.pLen * 0.5);
      knuckle.add(prox);

      const midJoint = new THREE.Mesh(new THREE.SphereGeometry(s.r * 0.92, 7, 6), gloveBackMat);
      midJoint.position.set(0, 0, -s.pLen);
      knuckle.add(midJoint);

      const mid = new THREE.Group();
      mid.position.set(0, 0, -s.pLen);

      // Distal phalanx runs from (0,0,0) -> (0,0,-dLen)
      const dist = new THREE.Mesh(
        new THREE.CylinderGeometry(s.r * 0.78, s.r * 0.90, s.dLen, 8),
        palmSuedeMat
      );
      dist.rotation.x = Math.PI / 2;
      dist.position.set(0, 0, -s.dLen * 0.5);
      mid.add(dist);

      const tipCap = new THREE.Mesh(new THREE.SphereGeometry(s.r * 0.78, 7, 6), palmSuedeMat);
      tipCap.position.set(0, 0, -s.dLen);
      mid.add(tipCap);

      knuckle.add(mid);
      handGroup.add(knuckle);
      fingers.push({ knuckle, mid });
    }

    // Two-segment articulated opposable thumb mounted on innerSide (-side)
    const thumbBase = new THREE.Group();
    thumbBase.position.set(innerSide * 0.029, -0.004, -0.018);

    const tProxLen = 0.028;
    const tProx = new THREE.Mesh(new THREE.CylinderGeometry(0.0074, 0.0086, tProxLen, 8), gloveBackMat);
    tProx.rotation.x = Math.PI / 2;
    tProx.position.set(0, 0, -tProxLen * 0.5);
    thumbBase.add(tProx);

    const tJoint = new THREE.Mesh(new THREE.SphereGeometry(0.0074, 7, 6), gloveBackMat);
    tJoint.position.set(0, 0, -tProxLen);
    thumbBase.add(tJoint);

    const thumbTip = new THREE.Group();
    thumbTip.position.set(0, 0, -tProxLen);
    const tDistLen = 0.022;
    const tDist = new THREE.Mesh(new THREE.CylinderGeometry(0.0064, 0.0074, tDistLen, 8), palmSuedeMat);
    tDist.rotation.x = Math.PI / 2;
    tDist.position.set(0, 0, -tDistLen * 0.5);
    thumbTip.add(tDist);
    const tCap = new THREE.Mesh(new THREE.SphereGeometry(0.0064, 7, 6), palmSuedeMat);
    tCap.position.set(0, 0, -tDistLen);
    thumbTip.add(tCap);

    thumbBase.add(thumbTip);
    handGroup.add(thumbBase);

    armRoot.add(handGroup);
    return { root: armRoot, handGroup, sleevePivot, fingers, thumbBase, thumbTip, side };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  root.add(leftArm.root, rightArm.root);

  return { root, leftArm, rightArm };
}

/**
 * Curls the 4 fingers cleanly into the palm (-Y in local hand frame) and tucks
 * the opposable thumb forward/inward along the grip.
 */
export function setHandCurl(
  arm: ArmRig,
  curl: number,
  indexCurlOffset = 0,
  thumbPitch = -0.25
): void {
  const c = Math.max(0, Math.min(1.2, curl));
  const innerSide = -arm.side;
  for (let i = 0; i < arm.fingers.length; i++) {
    const f = arm.fingers[i];
    const fi = Math.max(0, Math.min(1.2, i === 0 ? c + indexCurlOffset : c + i * 0.04));
    // Negative X rotation curls -Z fingertips DOWN into the palm (-Y)
    f.knuckle.rotation.x = -0.18 - fi * 0.88;
    f.mid.rotation.x = -0.16 - fi * 0.96;
  }
  arm.thumbBase.rotation.set(thumbPitch, innerSide * -0.48, innerSide * 0.25);
  arm.thumbTip.rotation.x = -0.28 - c * 0.35;
}

/**
 * Reusable full soldier character model ready for both local first-person body
 * visibility and future LAN multiplayer remote players.
 */
export function buildSoldierCharacter(
  textures: ProceduralTextureSet,
  castShadow: boolean,
  options?: { teamColor?: number; showUpperForThirdPerson?: boolean }
): SoldierCharacterRig {
  const showUpper = options?.showUpperForThirdPerson ?? false;
  const helmetColor = options?.teamColor ?? 0x45503a;

  const root = new THREE.Group();
  root.name = 'soldier_character';

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 14),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -8,
      polygonOffsetUnits: -8,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.09;
  shadowDisc.renderOrder = 3;
  root.add(shadowDisc);

  const jacketMat = new THREE.MeshLambertMaterial({ color: 0x4b563c });
  const vestMat = new THREE.MeshLambertMaterial({ color: 0x3b4232 });
  const trouserMat = new THREE.MeshLambertMaterial({ color: 0x5d5544 });
  const beltMat = new THREE.MeshLambertMaterial({ color: 0x2a2720 });
  const bootMat = new THREE.MeshLambertMaterial({ color: 0x1d1b18 });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xc99f7d });
  const helmetMat = new THREE.MeshLambertMaterial({ color: helmetColor });

  // Torso kept hidden for local first-person camera so looking down reveals legs & boots cleanly
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.88, 0.08);
  torsoGroup.visible = showUpper;
  root.add(torsoGroup);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.21), jacketMat);
  chest.position.set(0, 0.25, 0);
  chest.castShadow = castShadow;
  torsoGroup.add(chest);

  // Chest rig pouches + webbing vest
  const rig = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.30, 0.23), vestMat);
  rig.position.set(0, 0.26, 0);
  rig.castShadow = castShadow;
  torsoGroup.add(rig);

  // Small canvas pack on back
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.11), beltMat);
  pack.position.set(0, 0.26, 0.16);
  pack.castShadow = castShadow;
  torsoGroup.add(pack);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.075, 0.24), beltMat);
  belt.position.set(0, 0.03, 0);
  belt.castShadow = castShadow;
  torsoGroup.add(belt);

  // Head + steel helmet group (visible for remote LAN players / third-person)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.62, -0.02);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.10, 8), skinMat);
  neck.position.set(0, -0.06, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.128, 12, 10), skinMat);
  head.scale.set(0.92, 1.05, 0.96);
  head.position.set(0, 0.07, 0);
  head.castShadow = castShadow;
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.148, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    helmetMat
  );
  helmet.position.set(0, 0.095, -0.005);
  helmet.castShadow = castShadow;
  headGroup.add(neck, head, helmet);
  headGroup.visible = showUpper;
  torsoGroup.add(headGroup);

  // Third-person shoulders & arms group (hidden for local FP camera)
  const armsGroup = new THREE.Group();
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 8), jacketMat);
    shoulder.position.set(side * 0.24, 0.41, 0);
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.052, 0.34, 8), jacketMat);
    upperArm.position.set(side * 0.25, 0.24, -0.03);
    upperArm.rotation.x = 0.28;
    const lowerArm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.040, 0.30, 8), skinMat);
    lowerArm.position.set(side * 0.23, 0.16, -0.18);
    lowerArm.rotation.x = Math.PI * 0.45;
    armsGroup.add(shoulder, upperArm, lowerArm);
  }
  armsGroup.visible = showUpper;
  torsoGroup.add(armsGroup);

  // Articulated legs + combat boots with hip caps, tactical belt/pouches, cargo pockets, and knee pads
  // In local FP view, hide the bulky flat pelvis block so looking down reveals the full legs & boots clearly
  const legOffsetZ = showUpper ? 0.05 : 0.24;
  const pouchMat = new THREE.MeshLambertMaterial({ color: 0x3b422f });
  const padMat = new THREE.MeshLambertMaterial({ color: 0x22261e });
  const buckleMat = new THREE.MeshPhongMaterial({
    color: 0xb99a4d,
    specular: 0xffe49c,
    shininess: 48,
  });

  // Lower pelvis + tactical waist belt (shown for third-person / remote LAN players)
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, 0.86, legOffsetZ);
  pelvisGroup.visible = showUpper;
  const pelvisBox = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.14, 0.21), trouserMat);
  pelvisBox.position.set(0, -0.02, 0);
  pelvisBox.castShadow = castShadow;
  pelvisGroup.add(pelvisBox);

  const fpBelt = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.068, 0.225), beltMat);
  fpBelt.position.set(0, 0.04, 0);
  fpBelt.castShadow = castShadow;
  pelvisGroup.add(fpBelt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.056, 0.022), buckleMat);
  buckle.position.set(0, 0.04, -0.114);
  pelvisGroup.add(buckle);

  for (const side of [-1, 1]) {
    const hipPouch = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.115, 0.095), pouchMat);
    hipPouch.position.set(side * 0.19, 0.015, -0.03);
    hipPouch.castShadow = castShadow;
    pelvisGroup.add(hipPouch);
  }
  root.add(pelvisGroup);

  const makeLeg = (side: -1 | 1): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.118, 0.84, legOffsetZ);

    // Rounded hip cap so looking straight down never exposes flat cylinder tops
    const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.084, 10, 8), trouserMat);
    hipCap.position.set(0, -0.01, 0);
    hip.add(hipCap);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.42, 10), trouserMat);
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = castShadow;
    hip.add(thigh);

    // Tactical drop-leg retention strap around upper thigh
    const thighStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.080, 0.078, 0.036, 10), beltMat);
    thighStrap.position.set(0, -0.15, 0);
    hip.add(thighStrap);

    // Outer thigh cargo pocket + top flap
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.16, 0.112), pouchMat);
    cargo.position.set(side * 0.075, -0.22, -0.012);
    hip.add(cargo);
    const cargoFlap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.040, 0.118), beltMat);
    cargoFlap.position.set(side * 0.077, -0.152, -0.012);
    hip.add(cargoFlap);

    // Front thigh utility pouch on right leg for asymmetry
    if (side === 1) {
      const holster = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.135, 0.056), padMat);
      holster.position.set(0.048, -0.24, -0.072);
      hip.add(holster);
      const brassSnap = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.012), buckleMat);
      brassSnap.position.set(0.048, -0.19, -0.102);
      hip.add(brassSnap);
    }

    // Protective tactical knee pad + horizontal elastic strap
    const kneeStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.069, 0.067, 0.032, 10), beltMat);
    kneeStrap.position.set(0, -0.415, 0);
    hip.add(kneeStrap);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), padMat);
    kneePad.scale.set(0.95, 1.15, 0.68);
    kneePad.position.set(0, -0.42, -0.050);
    hip.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.054, 0.34, 10), trouserMat);
    shin.position.set(0, -0.56, 0);
    shin.castShadow = castShadow;
    hip.add(shin);

    // Olive canvas gaiter wrap + twin buckle bands at ankle
    const gaiter = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.059, 0.12, 10), pouchMat);
    gaiter.position.set(0, -0.685, 0);
    hip.add(gaiter);
    const gaiterBand = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.018, 10), beltMat);
    gaiterBand.position.set(0, -0.642, 0);
    hip.add(gaiterBand);

    // Combat boot upper + lace strip + rounded toe cap + heavy sole
    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.120, 0.094, 0.218), bootMat);
    bootUpper.position.set(0, -0.774, -0.052);
    bootUpper.castShadow = castShadow;
    hip.add(bootUpper);

    const laceStrip = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.016, 0.095), padMat);
    laceStrip.position.set(0, -0.728, -0.072);
    hip.add(laceStrip);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), padMat);
    toeCap.scale.set(1.02, 0.72, 1.05);
    toeCap.position.set(0, -0.785, -0.150);
    hip.add(toeCap);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.128, 0.028, 0.248), padMat);
    sole.position.set(0, -0.825, -0.056);
    hip.add(sole);

    return hip;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  root.add(leftLeg, rightLeg);

  return { root, torsoGroup, pelvisGroup, headGroup, armsGroup, leftLeg, rightLeg, shadowDisc };
}

/**
 * Builds an articulated, high-contrast tactical combat dummy with distinct
 * raycast hitboxes tagged with userData.hitZone ('head' | 'torso' | 'limb').
 */
export function buildCombatDummy(textures: ProceduralTextureSet, castShadow: boolean): DummyRig {
  const root = new THREE.Group();
  root.name = 'enemy_dummy';

  const baseMat = new THREE.MeshLambertMaterial({ color: 0x3a3f38 });
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.07, 10), baseMat);
  basePlate.position.y = 0.035;
  basePlate.receiveShadow = true;
  basePlate.castShadow = castShadow;
  root.add(basePlate);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 12),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -8,
      polygonOffsetUnits: -8,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.09;
  shadowDisc.renderOrder = 3;
  root.add(shadowDisc);

  const pivot = new THREE.Group();
  pivot.position.y = 0.07;
  root.add(pivot);

  const canvasMat = new THREE.MeshLambertMaterial({ color: 0xc8bca2 });
  const vestMat = new THREE.MeshLambertMaterial({ color: 0x454d3f });
  const targetPlateMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: textures.dummyTarget,
  });
  const helmetMat = new THREE.MeshLambertMaterial({ color: 0x9b3e28 });
  const jointMat = new THREE.MeshLambertMaterial({ color: 0x2c302b });

  const bodyMaterials = [canvasMat, vestMat, targetPlateMat, helmetMat];
  const hitMeshes: THREE.Object3D[] = [];

  const registerHit = (mesh: THREE.Mesh, zone: HitZone): THREE.Mesh => {
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData.hitZone = zone;
    mesh.userData.isDummyHitbox = true;
    hitMeshes.push(mesh);
    return mesh;
  };

  for (const side of [-1, 1]) {
    const boot = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.24), jointMat), 'limb');
    boot.position.set(side * 0.14, 0.07, 0.03);
    pivot.add(boot);

    const leg = registerHit(new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.072, 0.74, 8), canvasMat), 'limb');
    leg.position.set(side * 0.14, 0.50, 0);
    pivot.add(leg);
  }

  const pelvis = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), vestMat), 'torso');
  pelvis.position.set(0, 0.94, 0);
  pivot.add(pelvis);

  const torso = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.54, 0.26), vestMat), 'torso');
  torso.position.set(0, 1.30, 0);
  pivot.add(torso);

  const chestPlate = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.03), targetPlateMat), 'torso');
  chestPlate.position.set(0, 1.30, 0.15);
  pivot.add(chestPlate);

  const backPlate = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.03), targetPlateMat), 'torso');
  backPlate.position.set(0, 1.30, -0.15);
  pivot.add(backPlate);

  for (const side of [-1, 1]) {
    const shoulder = registerHit(new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), jointMat), 'limb');
    shoulder.position.set(side * 0.31, 1.48, 0);
    pivot.add(shoulder);

    const arm = registerHit(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.58, 8), canvasMat), 'limb');
    arm.position.set(side * 0.33, 1.16, 0.03);
    arm.rotation.z = side * 0.08;
    pivot.add(arm);
  }

  const neck = registerHit(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8), jointMat), 'torso');
  neck.position.set(0, 1.62, 0);
  pivot.add(neck);

  const head = registerHit(new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), canvasMat), 'head');
  head.scale.set(0.92, 1.08, 0.96);
  head.position.set(0, 1.79, 0);
  pivot.add(head);

  const helmet = registerHit(
    new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), helmetMat),
    'head'
  );
  helmet.position.set(0, 1.815, -0.005);
  pivot.add(helmet);

  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.26, 0);
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.09),
    new THREE.MeshBasicMaterial({ color: 0x161915, side: THREE.DoubleSide })
  );
  const hpFillGeo = new THREE.PlaneGeometry(0.70, 0.052);
  hpFillGeo.translate(0.35, 0, 0);
  const hpFill = new THREE.Mesh(
    hpFillGeo,
    new THREE.MeshBasicMaterial({ color: 0xc84b2e, side: THREE.DoubleSide })
  );
  hpFill.position.set(-0.35, 0, 0.006);
  hpBarGroup.add(hpBg, hpFill);
  root.add(hpBarGroup);

  return {
    root,
    pivot,
    hitMeshes,
    bodyMaterials,
    hpFill,
    hpBarGroup,
  };
}

/**
 * Soft contact shadow decal placed flush beneath the grounded M1 Garand
 * (positioned strictly above ground/lane strip with polygonOffset).
 */
export function buildGroundWeaponShadow(textures: ProceduralTextureSet): THREE.Mesh {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 0.44),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
      polygonOffset: true,
      polygonOffsetFactor: -8,
      polygonOffsetUnits: -8,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.095;
  shadow.renderOrder = 3;
  return shadow;
}

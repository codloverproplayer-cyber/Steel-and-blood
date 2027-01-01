import * as THREE from 'three';
import type { HitZone } from './types';
import type { ProceduralTextureSet } from './textures';

export interface M1CarbineRig {
  root: THREE.Group;
  boltGroup: THREE.Group;
  magazine: THREE.Mesh;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  ejectPoint: THREE.Object3D;
  /** Local-space sightline offset relative to camera when ADS=1 */
  adsOffset: THREE.Vector3;
  magRestY: number;
  magRestZ: number;
}

export interface ArmRig {
  root: THREE.Group;
  handGroup: THREE.Group;
  sleevePivot: THREE.Group;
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
  bodyMaterials: THREE.MeshStandardMaterial[];
  hpFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
}

/**
 * Builds a clean WWII M1 Carbine oriented facing -Z (downrange).
 * Every adjacent part uses generous non-coplanar gaps or deliberately nested
 * tolerances (>= 3mm) so Intel HD 600 / mobile GPUs exhibit zero Z-fighting.
 */
export function buildM1Carbine(textures: ProceduralTextureSet, castShadow: boolean): M1CarbineRig {
  const root = new THREE.Group();
  root.name = 'm1_carbine';

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.walnut,
    roughness: 0.74,
    metalness: 0.02,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x2c322e,
    roughness: 0.36,
    metalness: 0.78,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d1a,
    roughness: 0.48,
    metalness: 0.70,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc29e52,
    roughness: 0.28,
    metalness: 0.85,
  });

  const addPart = (mesh: THREE.Mesh, shadow = castShadow): THREE.Mesh => {
    mesh.castShadow = shadow;
    mesh.receiveShadow = false;
    return mesh;
  };

  // Buttstock (width 0.044)
  const butt = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.112, 0.29), woodMat));
  butt.position.set(0, -0.056, 0.278);
  butt.rotation.x = 0.22;
  root.add(butt);

  // Metal buttplate cap cleanly capping rear face of buttstock
  const buttPlate = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.116, 0.016), darkSteelMat));
  buttPlate.position.set(0, -0.090, 0.426);
  buttPlate.rotation.x = 0.22;
  root.add(buttPlate);

  // Semi-pistol wrist grip (distinctly narrower 0.036 so side planes never fight butt or forend)
  const wrist = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.054, 0.118), woodMat));
  wrist.position.set(0, -0.021, 0.094);
  wrist.rotation.x = 0.15;
  root.add(wrist);

  // Main wooden forend stock (widest wood body 0.050, top face at y = +0.006)
  const forend = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.048, 0.376), woodMat));
  forend.position.set(0, -0.018, -0.146);
  root.add(forend);

  // Solid steel ferrule collar bridging forend/handguard and receiver (wider 0.054 prevents seams)
  const collar = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.042, 0.018), darkSteelMat));
  collar.position.set(0, 0.025, -0.043);
  root.add(collar);

  // Upper wooden handguard strictly forward of collar (gap 0.004m clear, width 0.042)
  const handguard = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.024, 0.236), woodMat));
  handguard.position.set(0, 0.022, -0.174);
  root.add(handguard);

  // Parkerized steel receiver nestled cleanly into forend (bottom at y = 0.002 < 0.006 forend top, width 0.044 < 0.050)
  const receiver = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.048, 0.162), steelMat));
  receiver.position.set(0, 0.026, 0.048);
  root.add(receiver);

  // Ejection port strip mounted firmly proud on right side of receiver (no coplanar overlap)
  const port = new THREE.Mesh(
    new THREE.BoxGeometry(0.006, 0.018, 0.088),
    new THREE.MeshStandardMaterial({
      color: 0x101210,
      roughness: 0.88,
      metalness: 0.15,
    })
  );
  port.position.set(0.0235, 0.032, 0.014);
  root.add(port);

  // Reciprocating brass bolt + steel slide bar strictly outside receiver wall
  const boltGroup = new THREE.Group();
  const boltBody = addPart(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.068, 8), brassMat));
  boltBody.rotation.x = Math.PI / 2;
  boltBody.position.set(0.0295, 0.032, 0.008);
  boltGroup.add(boltBody);

  const slideBar = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.009, 0.064), steelMat));
  slideBar.position.set(0.0325, 0.023, -0.024);
  boltGroup.add(slideBar);

  const boltHandle = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.012, 0.014), darkSteelMat));
  boltHandle.position.set(0.045, 0.027, 0.030);
  boltGroup.add(boltHandle);
  root.add(boltGroup);

  // Barrel extending forward (-Z)
  const barrel = addPart(new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.012, 0.45, 10), steelMat));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.028, -0.315);
  root.add(barrel);

  // Barrel band (wider 0.056 wraps stock & handguard cleanly)
  const barrelBand = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.030), darkSteelMat));
  barrelBand.position.set(0, 0.007, -0.305);
  root.add(barrelBand);

  // Rear aperture sight block nested 2mm into top of receiver (y = 0.050)
  const rearSightBase = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.014, 0.028), darkSteelMat));
  rearSightBase.position.set(0, 0.055, 0.095);
  root.add(rearSightBase);

  const rearEarL = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.021, 0.010), darkSteelMat);
  rearEarL.position.set(-0.0105, 0.0705, 0.095);
  root.add(rearEarL);
  const rearEarR = rearEarL.clone();
  rearEarR.position.x = 0.0105;
  root.add(rearEarR);

  // Front sight band + protective wings + blade post
  const frontBand = addPart(new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.024, 8), darkSteelMat));
  frontBand.rotation.x = Math.PI / 2;
  frontBand.position.set(0, 0.028, -0.50);
  root.add(frontBand);

  const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.033, 0.008), darkSteelMat);
  frontPost.position.set(0, 0.0605, -0.50);
  root.add(frontPost);

  const frontWingL = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.031, 0.016), darkSteelMat);
  frontWingL.position.set(-0.0125, 0.0575, -0.50);
  root.add(frontWingL);
  const frontWingR = frontWingL.clone();
  frontWingR.position.x = 0.0125;
  root.add(frontWingR);

  // Trigger guard & trigger housing
  const triggerGuard = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.032, 0.068), darkSteelMat));
  triggerGuard.position.set(0, -0.031, 0.044);
  root.add(triggerGuard);

  // Magwell steel collar housing nested cleanly into underside of forend
  const magWell = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.060), steelMat));
  magWell.position.set(0, -0.044, -0.062);
  root.add(magWell);

  // Detachable 15-round straight box magazine
  const magRestY = -0.078;
  const magRestZ = -0.062;
  const magazine = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.132, 0.048), darkSteelMat));
  magazine.position.set(0, magRestY, magRestZ);
  magazine.rotation.x = 0.08;
  root.add(magazine);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.028, -0.56);
  root.add(muzzlePoint);

  const ejectPoint = new THREE.Object3D();
  ejectPoint.position.set(0.050, 0.038, 0.006);
  root.add(ejectPoint);

  const flashMat = new THREE.MeshBasicMaterial({
    map: textures.muzzleFlash,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), flashMat);
  muzzleFlash.position.set(0, 0.028, -0.60);
  muzzleFlash.visible = false;
  const flashCross = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), flashMat);
  flashCross.rotation.y = Math.PI / 2;
  muzzleFlash.add(flashCross);
  root.add(muzzleFlash);

  return {
    root,
    boltGroup,
    magazine,
    muzzlePoint,
    muzzleFlash,
    ejectPoint,
    adsOffset: new THREE.Vector3(0, -0.070, -0.35),
    magRestY,
    magRestZ,
  };
}

/**
 * Rounded, anatomically proportioned first-person gloved hands & olive jacket sleeves.
 * Forearm/sleeve lives on a dedicated sleevePivot oriented toward the player's shoulder
 * socket so sleeves never poke upward or expose flat end caps toward the camera.
 */
export function buildFirstPersonArms(): FirstPersonArmsRig {
  const root = new THREE.Group();
  root.name = 'fp_arms';

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x4b573b,
    roughness: 0.90,
    metalness: 0.02,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0x39422d,
    roughness: 0.92,
    metalness: 0.02,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc99f7d,
    roughness: 0.78,
    metalness: 0.02,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x2c2620,
    roughness: 0.76,
    metalness: 0.06,
  });
  const knuckleMat = new THREE.MeshStandardMaterial({
    color: 0x201b17,
    roughness: 0.65,
    metalness: 0.12,
  });

  const makeArm = (side: -1 | 1): ArmRig => {
    const armRoot = new THREE.Group();

    // Dedicated sleevePivot runs purely along +Z (0,0,0 -> 0,0,+L) and gets aimed at shoulder
    const sleevePivot = new THREE.Group();

    // Rounded wrist joint sphere prevents any gap when wrist bends sharply during reload
    const wristBall = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), skinMat);
    sleevePivot.add(wristBall);

    // Exposed skin wrist (rot +90° X puts topRadius at +Z shoulder, bottomRadius at -Z hand)
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.023, 0.056, 10), skinMat);
    wrist.rotation.x = Math.PI / 2;
    wrist.position.set(0, 0, 0.026);
    sleevePivot.add(wrist);

    // Rolled cloth jacket cuff (narrower toward wrist -Z, wider toward shoulder +Z)
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.031, 0.048, 12), cuffMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0, 0.068);
    sleevePivot.add(cuff);

    // Long tapered olive jacket sleeve (narrow at cuff 0.032, wider toward shoulder 0.049)
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.032, 0.64, 12), sleeveMat);
    forearm.rotation.x = Math.PI / 2;
    forearm.position.set(0, 0, 0.39);
    sleevePivot.add(forearm);

    // Rounded cap at shoulder end in case an extreme animation ever reveals it
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.049, 10, 8), sleeveMat);
    cap.position.set(0, 0, 0.71);
    sleevePivot.add(cap);

    armRoot.add(sleevePivot);

    // Sculpted gloved hand centered around grip contact point (sibling of sleevePivot)
    const handGroup = new THREE.Group();

    // Contoured palm/back of hand
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), gloveMat);
    palm.scale.set(0.95, 0.66, 1.24);
    palm.position.set(0, 0.002, -0.008);
    handGroup.add(palm);

    // Subtle padded knuckle bar along front ridge of glove
    const knuckleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.052, 8), knuckleMat);
    knuckleBar.rotation.z = Math.PI / 2;
    knuckleBar.position.set(0, 0.008, -0.030);
    handGroup.add(knuckleBar);

    // Four sleek curled grip fingers (proximal + tucked tip wrapping inward toward center)
    const fingerZSpread = [-0.021, -0.007, 0.007, 0.020];
    for (let i = 0; i < 4; i++) {
      const fLen = i === 3 ? 0.026 : i === 0 ? 0.029 : 0.032;
      const prox = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0068, 0.0060, fLen, 6),
        gloveMat
      );
      // Horizontal curve wrapping gently inward (-side * X) and slightly up
      prox.rotation.z = side * 1.18;
      prox.position.set(-side * 0.017, 0.014, fingerZSpread[i] - 0.016);
      handGroup.add(prox);

      const tip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0058, 0.0050, fLen * 0.72, 6),
        gloveMat
      );
      tip.rotation.z = side * 0.55;
      tip.position.set(-side * 0.028, 0.025, fingerZSpread[i] - 0.016);
      handGroup.add(tip);
    }

    // Opposed thumb tucked neatly forward along outer side
    const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.0074, 0.0062, 0.038, 6), gloveMat);
    thumb.rotation.x = Math.PI * 0.42;
    thumb.rotation.z = side * -0.32;
    thumb.position.set(side * 0.022, 0.012, -0.020);
    handGroup.add(thumb);

    armRoot.add(handGroup);
    return { root: armRoot, handGroup, sleevePivot };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  root.add(leftArm.root, rightArm.root);

  return { root, leftArm, rightArm };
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
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  root.add(shadowDisc);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0x4b563c,
    roughness: 0.88,
    metalness: 0.02,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: 0x3b4232,
    roughness: 0.84,
    metalness: 0.06,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: 0x5d5544,
    roughness: 0.90,
    metalness: 0.02,
  });
  const beltMat = new THREE.MeshStandardMaterial({
    color: 0x2a2720,
    roughness: 0.78,
    metalness: 0.14,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1d1b18,
    roughness: 0.68,
    metalness: 0.16,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc99f7d,
    roughness: 0.78,
    metalness: 0.02,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: helmetColor,
    roughness: 0.54,
    metalness: 0.24,
  });

  // Torso kept slightly behind eye camera (+Z) so straight-ahead view never clips
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.88, 0.08);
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

  // Articulated legs + combat boots
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.115, 0.84, 0.05);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.068, 0.42, 8), trouserMat);
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = castShadow;
    hip.add(thigh);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.054, 0.34, 8), trouserMat);
    shin.position.set(0, -0.56, 0);
    shin.castShadow = castShadow;
    hip.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.11, 0.24), bootMat);
    boot.position.set(0, -0.78, -0.05);
    boot.castShadow = castShadow;
    hip.add(boot);

    return hip;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  root.add(leftLeg, rightLeg);

  return { root, torsoGroup, headGroup, armsGroup, leftLeg, rightLeg, shadowDisc };
}

/**
 * Builds an articulated, high-contrast tactical combat dummy with distinct
 * raycast hitboxes tagged with userData.hitZone ('head' | 'torso' | 'limb').
 */
export function buildCombatDummy(textures: ProceduralTextureSet, castShadow: boolean): DummyRig {
  const root = new THREE.Group();
  root.name = 'enemy_dummy';

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x3a3f38,
    roughness: 0.65,
    metalness: 0.55,
  });
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.07, 12), baseMat);
  basePlate.position.y = 0.035;
  basePlate.receiveShadow = true;
  basePlate.castShadow = castShadow;
  root.add(basePlate);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 16),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  root.add(shadowDisc);

  const pivot = new THREE.Group();
  pivot.position.y = 0.07;
  root.add(pivot);

  const canvasMat = new THREE.MeshStandardMaterial({
    color: 0xc8bca2,
    roughness: 0.86,
    metalness: 0.05,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: 0x454d3f,
    roughness: 0.82,
    metalness: 0.08,
  });
  const targetPlateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.dummyTarget,
    roughness: 0.72,
    metalness: 0.04,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: 0x9b3e28,
    roughness: 0.52,
    metalness: 0.22,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x2c302b,
    roughness: 0.48,
    metalness: 0.5,
  });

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
 * Soft contact shadow decal placed flush beneath the grounded M1 Carbine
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
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  return shadow;
}

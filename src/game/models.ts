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
 * Builds an iconic, unmistakable WWII M1 Carbine composite mesh (~12 parts)
 * oriented facing -Z (downrange) with grip/butt centered logically for both
 * ground pickup display and first-person ADS alignment.
 */
export function buildM1Carbine(textures: ProceduralTextureSet, castShadow: boolean): M1CarbineRig {
  const root = new THREE.Group();
  root.name = 'm1_carbine';

  // Authentic material separation: oiled walnut (matte/warm) vs parkerized steel (cool metallic)
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.walnut,
    roughness: 0.68,
    metalness: 0.04,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x2c312d,
    roughness: 0.36,
    metalness: 0.78,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1e211e,
    roughness: 0.44,
    metalness: 0.72,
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

  // Buttstock (angled downward toward +Z shoulder)
  const buttGeo = new THREE.BoxGeometry(0.046, 0.118, 0.31);
  const butt = addPart(new THREE.Mesh(buttGeo, woodMat));
  butt.position.set(0, -0.056, 0.27);
  butt.rotation.x = 0.22;
  root.add(butt);

  // Metal buttplate cap
  const buttPlate = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.049, 0.122, 0.016), darkSteelMat));
  buttPlate.position.set(0, -0.09, 0.425);
  buttPlate.rotation.x = 0.22;
  root.add(buttPlate);

  // Semi-pistol wrist grip connecting buttstock to action
  const wrist = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.043, 0.068, 0.15), woodMat));
  wrist.position.set(0, -0.025, 0.105);
  wrist.rotation.x = 0.16;
  root.add(wrist);

  // Main wooden forend stock
  const forend = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.058, 0.38), woodMat));
  forend.position.set(0, -0.015, -0.145);
  root.add(forend);

  // Upper wooden handguard over barrel
  const handguard = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.032, 0.22), woodMat));
  handguard.position.set(0, 0.026, -0.145);
  root.add(handguard);

  // Parkerized steel receiver
  const receiver = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.048, 0.21), steelMat));
  receiver.position.set(0, 0.018, 0.01);
  root.add(receiver);

  // Receiver ejection port recess strip
  const port = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, 0.095), new THREE.MeshStandardMaterial({
    color: 0x161816,
    roughness: 0.7,
    metalness: 0.3,
  }));
  port.position.set(0.021, 0.026, -0.01);
  root.add(port);

  // Reciprocating operating slide / bolt handle group
  const boltGroup = new THREE.Group();
  const boltBody = addPart(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.085, 8), brassMat));
  boltBody.rotation.x = Math.PI / 2;
  boltBody.position.set(0.008, 0.026, -0.01);
  boltGroup.add(boltBody);

  const boltHandle = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.014, 0.018), darkSteelMat));
  boltHandle.position.set(0.032, 0.022, 0.022);
  boltGroup.add(boltHandle);
  root.add(boltGroup);

  // Barrel extending forward (-Z)
  const barrel = addPart(new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0125, 0.44, 10), steelMat));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.024, -0.31);
  root.add(barrel);

  // Distinctive M1 Carbine barrel band + bayonet lug clamp
  const barrelBand = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.072, 0.032), darkSteelMat));
  barrelBand.position.set(0, 0.01, -0.305);
  root.add(barrelBand);

  // Rear aperture sight block (aligned directly at y = 0.056 for crisp ADS sight picture)
  const rearSightBase = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.016, 0.028), darkSteelMat));
  rearSightBase.position.set(0, 0.048, 0.085);
  root.add(rearSightBase);

  const rearEarL = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.02, 0.01), darkSteelMat);
  rearEarL.position.set(-0.011, 0.063, 0.085);
  root.add(rearEarL);
  const rearEarR = rearEarL.clone();
  rearEarR.position.x = 0.011;
  root.add(rearEarR);

  // Front sight band + protective wings + blade post
  const frontBand = addPart(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.026, 8), darkSteelMat));
  frontBand.rotation.x = Math.PI / 2;
  frontBand.position.set(0, 0.024, -0.50);
  root.add(frontBand);

  const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.034, 0.008), darkSteelMat);
  frontPost.position.set(0, 0.058, -0.50);
  root.add(frontPost);

  const frontWingL = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.032, 0.016), darkSteelMat);
  frontWingL.position.set(-0.013, 0.055, -0.50);
  root.add(frontWingL);
  const frontWingR = frontWingL.clone();
  frontWingR.position.x = 0.013;
  root.add(frontWingR);

  // Trigger guard & trigger blade
  const triggerGuard = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.032, 0.072), darkSteelMat));
  triggerGuard.position.set(0, -0.026, 0.042);
  root.add(triggerGuard);

  // Iconic detachable 15-round straight box magazine
  const magazine = addPart(new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.132, 0.052), darkSteelMat));
  magazine.position.set(0, -0.068, -0.062);
  magazine.rotation.x = 0.08;
  root.add(magazine);

  // Muzzle & ejection anchor points
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.024, -0.55);
  root.add(muzzlePoint);

  const ejectPoint = new THREE.Object3D();
  ejectPoint.position.set(0.035, 0.032, -0.005);
  root.add(ejectPoint);

  // Lightweight crossed-card muzzle flash (visible only for 45ms per shot)
  const flashMat = new THREE.MeshBasicMaterial({
    map: textures.muzzleFlash,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), flashMat);
  muzzleFlash.position.set(0, 0.024, -0.60);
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
    // Sight post sits around (0, 0.062, -0.50); aligning eye down rear ears -> crisp iron sight picture!
    adsOffset: new THREE.Vector3(0, -0.064, -0.34),
  };
}

/**
 * Builds an articulated, high-contrast tactical combat dummy with distinct
 * raycast hitboxes tagged with userData.hitZone ('head' | 'torso' | 'limb').
 */
export function buildCombatDummy(textures: ProceduralTextureSet, castShadow: boolean): DummyRig {
  const root = new THREE.Group();
  root.name = 'enemy_dummy';

  // Fixed steel stand plate sitting flush on ground (does not topple with body)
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

  // Soft contact shadow decal under stand
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 16),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  root.add(shadowDisc);

  // Hinged pivot at base-center so the dummy topples cleanly backward on KO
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
    color: 0x9b3e28, // crisp enemy silhouette rust-orange helmet/stripe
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

  // Legs + boots
  for (const side of [-1, 1]) {
    const boot = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.24), jointMat), 'limb');
    boot.position.set(side * 0.14, 0.07, 0.03);
    pivot.add(boot);

    const leg = registerHit(new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.072, 0.74, 8), canvasMat), 'limb');
    leg.position.set(side * 0.14, 0.50, 0);
    pivot.add(leg);
  }

  // Pelvis / belt block
  const pelvis = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), vestMat), 'torso');
  pelvis.position.set(0, 0.94, 0);
  pivot.add(pelvis);

  // Main armored torso
  const torso = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.54, 0.26), vestMat), 'torso');
  torso.position.set(0, 1.30, 0);
  pivot.add(torso);

  // Front high-contrast bullseye chest plate
  const chestPlate = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.03), targetPlateMat), 'torso');
  chestPlate.position.set(0, 1.30, 0.14);
  pivot.add(chestPlate);

  // Back bullseye plate too (readable if flanked)
  const backPlate = registerHit(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.03), targetPlateMat), 'torso');
  backPlate.position.set(0, 1.30, -0.14);
  pivot.add(backPlate);

  // Shoulders & hanging arms
  for (const side of [-1, 1]) {
    const shoulder = registerHit(new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), jointMat), 'limb');
    shoulder.position.set(side * 0.31, 1.48, 0);
    pivot.add(shoulder);

    const arm = registerHit(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.58, 8), canvasMat), 'limb');
    arm.position.set(side * 0.33, 1.16, 0.03);
    arm.rotation.z = side * 0.08;
    pivot.add(arm);
  }

  // Neck post
  const neck = registerHit(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8), jointMat), 'torso');
  neck.position.set(0, 1.62, 0);
  pivot.add(neck);

  // Head + high-visibility rust-orange enemy helmet band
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

  // World-space mini health bar above dummy head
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
 * Adds a subtle flat canvas drop-mat under the grounded M1 Carbine so the rifle
 * immediately reads as an interactable weapon resting on the ground from spawn.
 */
export function buildGroundWeaponPad(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x3b3d30,
    roughness: 0.94,
    metalness: 0.02,
  });
  const tarp = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.028, 0.72), mat);
  tarp.position.y = 0.014;
  tarp.receiveShadow = true;
  g.add(tarp);

  // Corner brass/canvas stencil ticks
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xd9b25a,
    roughness: 0.65,
    metalness: 0.15,
  });
  const frontStrip = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.006, 0.036), stripeMat);
  frontStrip.position.set(0, 0.03, 0.28);
  g.add(frontStrip);
  const backStrip = frontStrip.clone();
  backStrip.position.z = -0.28;
  g.add(backStrip);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 0.36),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.031;
  g.add(shadow);

  return g;
}

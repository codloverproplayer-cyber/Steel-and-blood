import * as THREE from 'three';

export interface ProceduralTextureSet {
  ground: THREE.CanvasTexture;
  lanePath: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  bermDirt: THREE.CanvasTexture;
  hillGrass: THREE.CanvasTexture;
  walnut: THREE.CanvasTexture;
  dummyTarget: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  muzzleFlash: THREE.CanvasTexture;
  skyDome: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  dustDot: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draws a radial blotch wrapped seamlessly across horizontal (and optionally vertical) edges. */
function drawWrappedBlob(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  x: number,
  y: number,
  rx: number,
  ry: number,
  innerColor: string,
  outerColor: string,
  wrapY = false
): void {
  const dxOffsets = [-w, 0, w];
  const dyOffsets = wrapY ? [-h, 0, h] : [0];
  for (const dx of dxOffsets) {
    for (const dy of dyOffsets) {
      const px = x + dx;
      const py = y + dy;
      if (px + rx < 0 || px - rx > w || py + ry < 0 || py - ry > h) continue;
      ctx.save();
      ctx.translate(px, py);
      if (rx !== ry) ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      grad.addColorStop(0, innerColor);
      grad.addColorStop(1, outerColor);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Seamless sunlit war-torn battlefield meadow & churned earth (512x512)
  const [gCanvas, gCtx] = makeCanvas(512, 512);
  const gRng = mulberry32(101);
  gCtx.fillStyle = '#6c6a4b'; // Warm olive-khaki base (reads bright & crisp under sunlight)
  gCtx.fillRect(0, 0, 512, 512);

  // Broad seamless grass vs. damp soil vs. dry straw patches
  for (let i = 0; i < 96; i++) {
    const x = gRng() * 512;
    const y = gRng() * 512;
    const r = 28 + gRng() * 88;
    const pick = gRng();
    if (pick < 0.34) {
      drawWrappedBlob(gCtx, 512, 512, x, y, r, r, 'rgba(94, 78, 52, 0.38)', 'rgba(94, 78, 52, 0)', true);
    } else if (pick < 0.68) {
      drawWrappedBlob(gCtx, 512, 512, x, y, r, r, 'rgba(116, 120, 74, 0.34)', 'rgba(116, 120, 74, 0)', true);
    } else if (pick < 0.88) {
      drawWrappedBlob(gCtx, 512, 512, x, y, r * 0.85, r * 0.85, 'rgba(136, 124, 88, 0.28)', 'rgba(136, 124, 88, 0)', true);
    } else {
      drawWrappedBlob(gCtx, 512, 512, x, y, r * 0.55, r * 0.55, 'rgba(54, 46, 32, 0.30)', 'rgba(54, 46, 32, 0)', true);
    }
  }

  // Soft organic gravel, dirt clods & sunlit grass tufts (larger 3-4px dots prevent mobile shimmering/aliasing!)
  for (let i = 0; i < 1800; i++) {
    const x = gRng() * 512;
    const y = gRng() * 512;
    const pick = gRng();
    if (pick > 0.62) {
      gCtx.fillStyle = 'rgba(150, 146, 94, 0.22)';
      gCtx.fillRect(x, y, 3, 4);
    } else if (pick > 0.32) {
      gCtx.fillStyle = 'rgba(62, 52, 36, 0.20)';
      gCtx.fillRect(x, y, 3.5, 3.5);
    } else {
      gCtx.fillStyle = 'rgba(164, 148, 114, 0.16)';
      gCtx.fillRect(x, y, 3.5, 2.5);
    }
  }

  const ground = new THREE.CanvasTexture(gCanvas);
  ground.colorSpace = THREE.SRGBColorSpace;
  ground.wrapS = THREE.RepeatWrapping;
  ground.wrapT = THREE.RepeatWrapping;
  ground.repeat.set(14, 14);
  ground.generateMipmaps = true;
  ground.minFilter = THREE.LinearMipmapLinearFilter;
  ground.magFilter = THREE.LinearFilter;
  ground.anisotropy = Math.min(4, aniso);

  // 2. Feathered worn-dirt range footpath (soft transparent edges — blends naturally into grass/mud)
  const [lCanvas, lCtx] = makeCanvas(256, 512);
  const lRng = mulberry32(155);
  lCtx.clearRect(0, 0, 256, 512);
  const pathGrad = lCtx.createLinearGradient(0, 0, 256, 0);
  pathGrad.addColorStop(0.0, 'rgba(158, 140, 108, 0.0)');
  pathGrad.addColorStop(0.18, 'rgba(158, 140, 108, 0.24)');
  pathGrad.addColorStop(0.42, 'rgba(170, 152, 118, 0.42)');
  pathGrad.addColorStop(0.58, 'rgba(170, 152, 118, 0.42)');
  pathGrad.addColorStop(0.82, 'rgba(158, 140, 108, 0.24)');
  pathGrad.addColorStop(1.0, 'rgba(158, 140, 108, 0.0)');
  lCtx.fillStyle = pathGrad;
  lCtx.fillRect(0, 0, 256, 512);

  // Subtle foot-traffic wear variation & dusty edge grit
  for (let i = 0; i < 36; i++) {
    const px = 42 + lRng() * 172;
    const py = lRng() * 512;
    const rx = 20 + lRng() * 34;
    const ry = 28 + lRng() * 54;
    drawWrappedBlob(
      lCtx,
      256,
      512,
      px,
      py,
      rx,
      ry,
      lRng() > 0.4 ? 'rgba(130, 112, 82, 0.18)' : 'rgba(196, 180, 146, 0.16)',
      'rgba(130, 112, 82, 0)',
      true
    );
  }
  const lanePath = new THREE.CanvasTexture(lCanvas);
  lanePath.colorSpace = THREE.SRGBColorSpace;
  lanePath.wrapS = THREE.ClampToEdgeWrapping;
  lanePath.wrapT = THREE.RepeatWrapping;
  lanePath.repeat.set(1, 5);
  lanePath.anisotropy = aniso;

  // 3. Weathered sunlit bunker concrete (lighter realistic gray-olive stone + formwork seams + chips)
  const [cCanvas, cCtx] = makeCanvas(256, 256);
  const cRng = mulberry32(202);
  cCtx.fillStyle = '#8b8d82';
  cCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 64) {
    cCtx.fillStyle = 'rgba(56, 58, 50, 0.22)';
    cCtx.fillRect(0, y, 256, 2);
    cCtx.fillStyle = 'rgba(218, 220, 208, 0.16)';
    cCtx.fillRect(0, y + 2, 256, 2);
  }
  for (let i = 0; i < 20; i++) {
    const sx = cRng() * 256;
    const sw = 5 + cRng() * 14;
    const sh = 50 + cRng() * 150;
    const sGrad = cCtx.createLinearGradient(0, 0, 0, sh);
    sGrad.addColorStop(0, 'rgba(48, 50, 42, 0.28)');
    sGrad.addColorStop(1, 'rgba(48, 50, 42, 0)');
    cCtx.fillStyle = sGrad;
    cCtx.fillRect(sx, 0, sw, sh);
  }
  const mossGrad = cCtx.createLinearGradient(0, 178, 0, 256);
  mossGrad.addColorStop(0, 'rgba(68, 70, 48, 0)');
  mossGrad.addColorStop(1, 'rgba(56, 58, 38, 0.42)');
  cCtx.fillStyle = mossGrad;
  cCtx.fillRect(0, 178, 256, 78);

  for (let i = 0; i < 1600; i++) {
    const x = cRng() * 256;
    const y = cRng() * 256;
    const sz = 1 + cRng() * 2.2;
    cCtx.fillStyle = cRng() > 0.5 ? 'rgba(218, 220, 206, 0.18)' : 'rgba(50, 52, 44, 0.18)';
    cCtx.fillRect(x, y, sz, sz);
  }
  for (let i = 0; i < 10; i++) {
    const bx = 18 + cRng() * 220;
    const by = 24 + cRng() * 180;
    const br = 2 + cRng() * 3.5;
    cCtx.fillStyle = 'rgba(46, 48, 40, 0.52)';
    cCtx.beginPath();
    cCtx.arc(bx, by, br, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.strokeStyle = 'rgba(216, 218, 204, 0.4)';
    cCtx.lineWidth = 1;
    cCtx.stroke();
  }
  const concrete = new THREE.CanvasTexture(cCanvas);
  concrete.colorSpace = THREE.SRGBColorSpace;
  concrete.wrapS = THREE.RepeatWrapping;
  concrete.wrapT = THREE.RepeatWrapping;
  concrete.anisotropy = aniso;

  // 4. Natural compacted sandy-earth backstop berm (seamless, warm clay-olive, no red blotches)
  const [bCanvas, bCtx] = makeCanvas(256, 256);
  const bRng = mulberry32(404);
  bCtx.fillStyle = '#7c6b4f';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 52; i++) {
    const bx = bRng() * 256;
    const by = bRng() * 256;
    const rx = 20 + bRng() * 44;
    const ry = 10 + bRng() * 24;
    drawWrappedBlob(
      bCtx,
      256,
      256,
      bx,
      by,
      rx,
      ry,
      bRng() > 0.45 ? 'rgba(110, 94, 68, 0.34)' : 'rgba(146, 128, 96, 0.28)',
      'rgba(110, 94, 68, 0)',
      true
    );
  }
  for (let i = 0; i < 2000; i++) {
    const x = bRng() * 256;
    const y = bRng() * 256;
    bCtx.fillStyle = bRng() > 0.5 ? 'rgba(62, 52, 36, 0.22)' : 'rgba(176, 158, 124, 0.22)';
    bCtx.fillRect(x, y, 2, 1.5);
  }
  const bermDirt = new THREE.CanvasTexture(bCanvas);
  bermDirt.colorSpace = THREE.SRGBColorSpace;
  bermDirt.wrapS = THREE.RepeatWrapping;
  bermDirt.wrapT = THREE.RepeatWrapping;
  bermDirt.repeat.set(0.35, 0.35);
  bermDirt.anisotropy = aniso;

  // 5. Soft mottled olive-slate distant hillside grass (256x256, zero plastic bubble look)
  const [hCanvas, hCtx] = makeCanvas(256, 256);
  const hRng = mulberry32(606);
  hCtx.fillStyle = '#6f7359';
  hCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    const hx = hRng() * 256;
    const hy = hRng() * 256;
    const r = 18 + hRng() * 44;
    drawWrappedBlob(
      hCtx,
      256,
      256,
      hx,
      hy,
      r,
      r * 0.65,
      hRng() > 0.5 ? 'rgba(92, 98, 72, 0.36)' : 'rgba(130, 128, 98, 0.28)',
      'rgba(92, 98, 72, 0)',
      true
    );
  }
  const hillGrass = new THREE.CanvasTexture(hCanvas);
  hillGrass.colorSpace = THREE.SRGBColorSpace;
  hillGrass.wrapS = THREE.RepeatWrapping;
  hillGrass.wrapT = THREE.RepeatWrapping;
  hillGrass.repeat.set(3, 2);

  // 6. Smooth oiled American Walnut gunstock (subtle natural grain, NO harsh zebra stripes)
  const [wCanvas, wCtx] = makeCanvas(256, 128);
  const wRng = mulberry32(303);
  wCtx.fillStyle = '#734424';
  wCtx.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 2) {
    const wave = Math.sin(y * 0.08) * 4 + Math.cos(y * 0.03) * 2;
    wCtx.strokeStyle =
      wRng() > 0.45 ? 'rgba(66, 36, 16, 0.22)' : 'rgba(142, 92, 48, 0.18)';
    wCtx.lineWidth = 1.6 + wRng() * 1.8;
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    wCtx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    wCtx.stroke();
  }
  for (let i = 0; i < 480; i++) {
    wCtx.fillStyle = 'rgba(54, 28, 12, 0.14)';
    wCtx.fillRect(wRng() * 256, wRng() * 128, 6 + wRng() * 10, 1);
  }
  const walnut = new THREE.CanvasTexture(wCanvas);
  walnut.colorSpace = THREE.SRGBColorSpace;
  walnut.wrapS = THREE.RepeatWrapping;
  walnut.wrapT = THREE.RepeatWrapping;
  walnut.generateMipmaps = true;
  walnut.minFilter = THREE.LinearMipmapLinearFilter;
  walnut.magFilter = THREE.LinearFilter;
  walnut.anisotropy = Math.min(8, aniso);

  // 7. Weathered tactical dummy torso silhouette bullseye plate
  const [tCanvas, tCtx] = makeCanvas(256, 256);
  const tRng = mulberry32(505);
  tCtx.fillStyle = '#d4c9b2';
  tCtx.fillRect(0, 0, 256, 256);
  tCtx.strokeStyle = '#31362c';
  tCtx.lineWidth = 10;
  tCtx.strokeRect(10, 10, 236, 236);
  tCtx.fillStyle = '#3b4135';
  tCtx.fillRect(28, 22, 200, 12);
  tCtx.fillRect(28, 222, 200, 12);
  const cx = 128;
  const cy = 122;
  const rings: Array<[number, string]> = [
    [82, '#2d3129'],
    [62, '#d4c9b2'],
    [42, '#c0442a'],
    [20, '#ece2cc'],
    [8, '#1b1e19'],
  ];
  for (const [radius, color] of rings) {
    tCtx.fillStyle = color;
    tCtx.beginPath();
    tCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    tCtx.fill();
  }
  tCtx.strokeStyle = 'rgba(26,28,22,0.4)';
  tCtx.lineWidth = 2;
  tCtx.beginPath();
  tCtx.moveTo(cx - 95, cy);
  tCtx.lineTo(cx + 95, cy);
  tCtx.moveTo(cx, cy - 95);
  tCtx.lineTo(cx, cy + 95);
  tCtx.stroke();
  for (let i = 0; i < 360; i++) {
    tCtx.fillStyle = tRng() > 0.5 ? 'rgba(62,52,36,0.12)' : 'rgba(24,22,18,0.1)';
    tCtx.fillRect(tRng() * 256, tRng() * 256, 2, 2);
  }
  const dummyTarget = new THREE.CanvasTexture(tCanvas);
  dummyTarget.colorSpace = THREE.SRGBColorSpace;
  dummyTarget.anisotropy = Math.min(4, aniso);

  // 8. Soft radial contact shadow decal
  const [sCanvas, sCtx] = makeCanvas(128, 128);
  const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sGrad.addColorStop(0, 'rgba(22, 24, 16, 0.54)');
  sGrad.addColorStop(0.55, 'rgba(22, 24, 16, 0.24)');
  sGrad.addColorStop(1, 'rgba(22, 24, 16, 0.0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(sCanvas);

  // 9. Crisp star-burst muzzle flash card
  const [mCanvas, mCtx] = makeCanvas(128, 128);
  mCtx.clearRect(0, 0, 128, 128);
  const mGrad = mCtx.createRadialGradient(64, 64, 2, 64, 64, 52);
  mGrad.addColorStop(0, 'rgba(255, 250, 220, 1.0)');
  mGrad.addColorStop(0.32, 'rgba(255, 198, 92, 0.92)');
  mGrad.addColorStop(0.7, 'rgba(230, 112, 34, 0.35)');
  mGrad.addColorStop(1, 'rgba(230, 112, 34, 0.0)');
  mCtx.fillStyle = mGrad;
  mCtx.beginPath();
  mCtx.arc(64, 64, 54, 0, Math.PI * 2);
  mCtx.fill();
  mCtx.fillStyle = 'rgba(255, 245, 200, 0.95)';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    mCtx.save();
    mCtx.translate(64, 64);
    mCtx.rotate(a);
    mCtx.beginPath();
    mCtx.moveTo(-5, 0);
    mCtx.lineTo(0, -56 - (i % 2) * 6);
    mCtx.lineTo(5, 0);
    mCtx.closePath();
    mCtx.fill();
    mCtx.restore();
  }
  const muzzleFlash = new THREE.CanvasTexture(mCanvas);
  muzzleFlash.colorSpace = THREE.SRGBColorSpace;

  // 10. 100% SEAMLESS 1024x512 crisp late-afternoon battlefield sky dome (zero vertical seam in 360°)
  const SW = 1024;
  const SH = 512;
  const [skyCanvas, skyCtx] = makeCanvas(SW, SH);
  const skyRng = mulberry32(808);
  const skyGrad = skyCtx.createLinearGradient(0, 0, 0, SH);
  skyGrad.addColorStop(0.0, '#365470'); // Crisp slate-blue upper sky
  skyGrad.addColorStop(0.24, '#5a7691'); // Clear overcast daylight blue
  skyGrad.addColorStop(0.42, '#9ca8b0'); // Pale misty mid-horizon
  skyGrad.addColorStop(0.51, '#dfc49f'); // Warm golden atmospheric horizon
  skyGrad.addColorStop(0.59, '#ab9e87'); // Soft haze blending into distant hills
  skyGrad.addColorStop(1.0, '#6a6552');
  skyCtx.fillStyle = skyGrad;
  skyCtx.fillRect(0, 0, SW, SH);

  // Seamless wrapped low golden sun glow near far right-front horizon
  drawWrappedBlob(skyCtx, SW, SH, 620, 246, 220, 150, 'rgba(255, 240, 200, 0.78)', 'rgba(255, 222, 162, 0)', false);
  drawWrappedBlob(skyCtx, SW, SH, 620, 248, 46, 46, 'rgba(255, 252, 232, 0.92)', 'rgba(255, 236, 188, 0)', false);

  // Seamless wrapped layered cloud bands (kept below the pole band so looking straight up never swirls!)
  for (let i = 0; i < 64; i++) {
    const cxCloud = skyRng() * SW;
    const cyCloud = 102 + skyRng() * 136;
    const rx = 56 + skyRng() * 140;
    const ry = 10 + skyRng() * 24;
    const pick = skyRng();
    if (pick > 0.44) {
      drawWrappedBlob(skyCtx, SW, SH, cxCloud, cyCloud, rx, ry, 'rgba(238, 234, 224, 0.24)', 'rgba(238, 234, 224, 0)', false);
    } else if (pick > 0.16) {
      drawWrappedBlob(skyCtx, SW, SH, cxCloud, cyCloud, rx, ry, 'rgba(248, 222, 180, 0.20)', 'rgba(248, 222, 180, 0)', false);
    } else {
      drawWrappedBlob(skyCtx, SW, SH, cxCloud, cyCloud, rx, ry, 'rgba(84, 96, 108, 0.26)', 'rgba(84, 96, 108, 0)', false);
    }
  }
  const skyDome = new THREE.CanvasTexture(skyCanvas);
  skyDome.colorSpace = THREE.SRGBColorSpace;
  skyDome.wrapS = THREE.RepeatWrapping;
  skyDome.wrapT = THREE.ClampToEdgeWrapping;
  skyDome.generateMipmaps = false;
  skyDome.minFilter = THREE.LinearFilter;
  skyDome.magFilter = THREE.LinearFilter;

  // 11. Soft irregular billowing distant smoke puff sprite
  const [smCanvas, smCtx] = makeCanvas(128, 128);
  const smRng = mulberry32(909);
  smCtx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 7; i++) {
    const ox = 46 + smRng() * 36;
    const oy = 46 + smRng() * 36;
    const or = 24 + smRng() * 24;
    const sg = smCtx.createRadialGradient(ox, oy, 2, ox, oy, or);
    sg.addColorStop(0, 'rgba(96, 94, 88, 0.30)');
    sg.addColorStop(0.55, 'rgba(116, 112, 104, 0.14)');
    sg.addColorStop(1, 'rgba(116, 112, 104, 0)');
    smCtx.fillStyle = sg;
    smCtx.beginPath();
    smCtx.arc(ox, oy, or, 0, Math.PI * 2);
    smCtx.fill();
  }
  const smokePuff = new THREE.CanvasTexture(smCanvas);
  smokePuff.colorSpace = THREE.SRGBColorSpace;

  // 12. Soft radial dust/ash mote sprite
  const [dCanvas, dCtx] = makeCanvas(32, 32);
  const dGrad = dCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
  dGrad.addColorStop(0, 'rgba(246, 228, 194, 0.85)');
  dGrad.addColorStop(0.5, 'rgba(228, 206, 168, 0.36)');
  dGrad.addColorStop(1, 'rgba(228, 206, 168, 0)');
  dCtx.fillStyle = dGrad;
  dCtx.fillRect(0, 0, 32, 32);
  const dustDot = new THREE.CanvasTexture(dCanvas);
  dustDot.colorSpace = THREE.SRGBColorSpace;

  return {
    ground,
    lanePath,
    concrete,
    bermDirt,
    hillGrass,
    walnut,
    dummyTarget,
    contactShadow,
    muzzleFlash,
    skyDome,
    smokePuff,
    dustDot,
    dispose: () => {
      ground.dispose();
      lanePath.dispose();
      concrete.dispose();
      bermDirt.dispose();
      hillGrass.dispose();
      walnut.dispose();
      dummyTarget.dispose();
      contactShadow.dispose();
      muzzleFlash.dispose();
      skyDome.dispose();
      smokePuff.dispose();
      dustDot.dispose();
    },
  };
}

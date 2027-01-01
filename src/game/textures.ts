import * as THREE from 'three';

export interface ProceduralTextureSet {
  ground: THREE.CanvasTexture;
  lanePath: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  bermDirt: THREE.CanvasTexture;
  hillGrass: THREE.CanvasTexture;
  walnut: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  grassTuft: THREE.CanvasTexture;
  puddle: THREE.CanvasTexture;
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

  // 1. Rain-dampened battlefield meadow, moss & churned dark loam (512x512, mipmapped, zero phone shimmer)
  const [gCanvas, gCtx] = makeCanvas(512, 512);
  const gRng = mulberry32(101);
  gCtx.fillStyle = '#4f573d'; // Rich rain-darkened olive-moss ground base
  gCtx.fillRect(0, 0, 512, 512);

  // Broad seamless wet mud, olive turf, clover moss & worn straw patches
  for (let i = 0; i < 112; i++) {
    const x = gRng() * 512;
    const y = gRng() * 512;
    const r = 26 + gRng() * 90;
    const pick = gRng();
    if (pick < 0.30) {
      drawWrappedBlob(gCtx, 512, 512, x, y, r, r, 'rgba(62, 52, 36, 0.44)', 'rgba(62, 52, 36, 0)', true);
    } else if (pick < 0.62) {
      drawWrappedBlob(gCtx, 512, 512, x, y, r, r, 'rgba(86, 98, 58, 0.38)', 'rgba(86, 98, 58, 0)', true);
    } else if (pick < 0.84) {
      drawWrappedBlob(gCtx, 512, 512, x, y, r * 0.8, r * 0.8, 'rgba(104, 98, 68, 0.30)', 'rgba(104, 98, 68, 0)', true);
    } else {
      drawWrappedBlob(gCtx, 512, 512, x, y, r * 0.55, r * 0.55, 'rgba(38, 36, 26, 0.34)', 'rgba(38, 36, 26, 0)', true);
    }
  }

  // Soft 3-4px organic clods, damp grass blades & wet stones (prevents aliasing on mobile/Intel HD 600)
  for (let i = 0; i < 1900; i++) {
    const x = gRng() * 512;
    const y = gRng() * 512;
    const pick = gRng();
    if (pick > 0.62) {
      gCtx.fillStyle = 'rgba(116, 126, 78, 0.24)';
      gCtx.fillRect(x, y, 3, 4);
    } else if (pick > 0.28) {
      gCtx.fillStyle = 'rgba(42, 38, 28, 0.24)';
      gCtx.fillRect(x, y, 3.5, 3.5);
    } else {
      gCtx.fillStyle = 'rgba(132, 122, 94, 0.18)';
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

  // 2. Feathered damp mud-and-gravel range footpath with twin worn wheel/boot ruts
  const [lCanvas, lCtx] = makeCanvas(256, 512);
  const lRng = mulberry32(155);
  lCtx.clearRect(0, 0, 256, 512);
  const pathGrad = lCtx.createLinearGradient(0, 0, 256, 0);
  pathGrad.addColorStop(0.0, 'rgba(92, 80, 58, 0.0)');
  pathGrad.addColorStop(0.16, 'rgba(96, 84, 62, 0.28)');
  pathGrad.addColorStop(0.32, 'rgba(72, 62, 46, 0.56)');
  pathGrad.addColorStop(0.50, 'rgba(114, 100, 76, 0.46)');
  pathGrad.addColorStop(0.68, 'rgba(72, 62, 46, 0.56)');
  pathGrad.addColorStop(0.84, 'rgba(96, 84, 62, 0.28)');
  pathGrad.addColorStop(1.0, 'rgba(92, 80, 58, 0.0)');
  lCtx.fillStyle = pathGrad;
  lCtx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 46; i++) {
    const px = 38 + lRng() * 180;
    const py = lRng() * 512;
    const rx = 18 + lRng() * 34;
    const ry = 28 + lRng() * 56;
    drawWrappedBlob(
      lCtx,
      256,
      512,
      px,
      py,
      rx,
      ry,
      lRng() > 0.42 ? 'rgba(62, 54, 40, 0.26)' : 'rgba(148, 134, 104, 0.16)',
      'rgba(62, 54, 40, 0)',
      true
    );
  }
  const lanePath = new THREE.CanvasTexture(lCanvas);
  lanePath.colorSpace = THREE.SRGBColorSpace;
  lanePath.wrapS = THREE.ClampToEdgeWrapping;
  lanePath.wrapT = THREE.RepeatWrapping;
  lanePath.repeat.set(1, 5);
  lanePath.anisotropy = aniso;

  // 3. Rain-streaked weathered WWII bunker concrete (crisp bevel seams, rain runoff & damp moss base)
  const [cCanvas, cCtx] = makeCanvas(256, 256);
  const cRng = mulberry32(202);
  cCtx.fillStyle = '#7c8179';
  cCtx.fillRect(0, 0, 256, 256);

  // Horizontal poured-concrete formwork seams + subtle highlight ridges
  for (let y = 0; y < 256; y += 64) {
    cCtx.fillStyle = 'rgba(38, 42, 36, 0.34)';
    cCtx.fillRect(0, y, 256, 3);
    cCtx.fillStyle = 'rgba(208, 214, 204, 0.22)';
    cCtx.fillRect(0, y + 3, 256, 2);
  }
  // Vertical panel joints
  for (const x of [0, 128]) {
    cCtx.fillStyle = 'rgba(40, 44, 38, 0.26)';
    cCtx.fillRect(x, 0, 2, 256);
  }
  // Rain runoff dark vertical streaks from top cap
  for (let i = 0; i < 28; i++) {
    const sx = cRng() * 256;
    const sw = 4 + cRng() * 14;
    const sh = 64 + cRng() * 165;
    const sGrad = cCtx.createLinearGradient(0, 0, 0, sh);
    sGrad.addColorStop(0, 'rgba(34, 38, 34, 0.42)');
    sGrad.addColorStop(0.6, 'rgba(40, 44, 38, 0.16)');
    sGrad.addColorStop(1, 'rgba(40, 44, 38, 0)');
    cCtx.fillStyle = sGrad;
    cCtx.fillRect(sx, 0, sw, sh);
  }
  // Damp moss & splash-mud base gradient
  const mossGrad = cCtx.createLinearGradient(0, 168, 0, 256);
  mossGrad.addColorStop(0, 'rgba(52, 58, 38, 0)');
  mossGrad.addColorStop(1, 'rgba(42, 48, 30, 0.56)');
  cCtx.fillStyle = mossGrad;
  cCtx.fillRect(0, 168, 256, 88);

  for (let i = 0; i < 1800; i++) {
    const x = cRng() * 256;
    const y = cRng() * 256;
    const sz = 1.2 + cRng() * 2.2;
    cCtx.fillStyle = cRng() > 0.5 ? 'rgba(206, 212, 200, 0.18)' : 'rgba(42, 46, 40, 0.20)';
    cCtx.fillRect(x, y, sz, sz);
  }
  // Bullet chip pockmarks with subtle pale concrete rim
  for (let i = 0; i < 12; i++) {
    const bx = 18 + cRng() * 220;
    const by = 24 + cRng() * 180;
    const br = 2 + cRng() * 3.5;
    cCtx.fillStyle = 'rgba(36, 40, 34, 0.6)';
    cCtx.beginPath();
    cCtx.arc(bx, by, br, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.strokeStyle = 'rgba(202, 208, 196, 0.42)';
    cCtx.lineWidth = 1;
    cCtx.stroke();
  }
  const concrete = new THREE.CanvasTexture(cCanvas);
  concrete.colorSpace = THREE.SRGBColorSpace;
  concrete.wrapS = THREE.RepeatWrapping;
  concrete.wrapT = THREE.RepeatWrapping;
  concrete.anisotropy = aniso;

  // 4. Rain-dampened compacted loam/clay backstop berm (rich strata & soil contrast)
  const [bCanvas, bCtx] = makeCanvas(256, 256);
  const bRng = mulberry32(404);
  bCtx.fillStyle = '#5e503b';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    const bx = bRng() * 256;
    const by = bRng() * 256;
    const rx = 18 + bRng() * 44;
    const ry = 8 + bRng() * 20;
    drawWrappedBlob(
      bCtx,
      256,
      256,
      bx,
      by,
      rx,
      ry,
      bRng() > 0.45 ? 'rgba(78, 66, 46, 0.42)' : 'rgba(118, 102, 74, 0.30)',
      'rgba(78, 66, 46, 0)',
      true
    );
  }
  for (let i = 0; i < 2000; i++) {
    const x = bRng() * 256;
    const y = bRng() * 256;
    bCtx.fillStyle = bRng() > 0.5 ? 'rgba(42, 34, 24, 0.28)' : 'rgba(148, 130, 102, 0.20)';
    bCtx.fillRect(x, y, 2.2, 1.8);
  }
  const bermDirt = new THREE.CanvasTexture(bCanvas);
  bermDirt.colorSpace = THREE.SRGBColorSpace;
  bermDirt.wrapS = THREE.RepeatWrapping;
  bermDirt.wrapT = THREE.RepeatWrapping;
  bermDirt.repeat.set(0.35, 0.35);
  bermDirt.anisotropy = aniso;

  // 5. Misty olive-slate distant hillside grass (atmospheric depth separation)
  const [hCanvas, hCtx] = makeCanvas(256, 256);
  const hRng = mulberry32(606);
  hCtx.fillStyle = '#58624d';
  hCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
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
      hRng() > 0.5 ? 'rgba(68, 78, 58, 0.42)' : 'rgba(104, 112, 92, 0.30)',
      'rgba(68, 78, 58, 0)',
      true
    );
  }
  const hillGrass = new THREE.CanvasTexture(hCanvas);
  hillGrass.colorSpace = THREE.SRGBColorSpace;
  hillGrass.wrapS = THREE.RepeatWrapping;
  hillGrass.wrapT = THREE.RepeatWrapping;
  hillGrass.repeat.set(3, 2);

  // 6. Smooth oiled American Walnut gunstock
  const [wCanvas, wCtx] = makeCanvas(256, 128);
  const wRng = mulberry32(303);
  wCtx.fillStyle = '#6f4022';
  wCtx.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 2) {
    const wave = Math.sin(y * 0.08) * 4 + Math.cos(y * 0.03) * 2;
    wCtx.strokeStyle =
      wRng() > 0.45 ? 'rgba(56, 30, 14, 0.26)' : 'rgba(148, 96, 50, 0.20)';
    wCtx.lineWidth = 1.6 + wRng() * 1.8;
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    wCtx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    wCtx.stroke();
  }
  for (let i = 0; i < 480; i++) {
    wCtx.fillStyle = 'rgba(48, 24, 10, 0.16)';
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

  // 6b. Weathered olive-timber WWII ammo/supply crate plank texture (128x128)
  const [wcCanvas, wcCtx] = makeCanvas(128, 128);
  const wcRng = mulberry32(717);
  wcCtx.fillStyle = '#62563c';
  wcCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 32) {
    wcCtx.fillStyle = 'rgba(28, 24, 16, 0.45)';
    wcCtx.fillRect(0, y, 128, 2);
    wcCtx.fillStyle = 'rgba(142, 128, 94, 0.18)';
    wcCtx.fillRect(0, y + 2, 128, 2);
  }
  for (let i = 0; i < 120; i++) {
    wcCtx.fillStyle = wcRng() > 0.5 ? 'rgba(42, 36, 24, 0.22)' : 'rgba(130, 114, 82, 0.15)';
    wcCtx.fillRect(wcRng() * 128, wcRng() * 128, 14 + wcRng() * 24, 2);
  }
  // Subtle framed timber edge battens
  wcCtx.strokeStyle = 'rgba(44, 38, 26, 0.52)';
  wcCtx.lineWidth = 10;
  wcCtx.strokeRect(5, 5, 118, 118);
  const woodCrate = new THREE.CanvasTexture(wcCanvas);
  woodCrate.colorSpace = THREE.SRGBColorSpace;
  woodCrate.anisotropy = Math.min(4, aniso);

  // 6c. Crisp alpha-cutout damp meadow grass tuft (64x64, zero alpha-blending overdraw!)
  const [gtCanvas, gtCtx] = makeCanvas(64, 64);
  const gtRng = mulberry32(818);
  gtCtx.clearRect(0, 0, 64, 64);
  for (let i = 0; i < 13; i++) {
    const bx = 10 + (i / 12) * 44 + (gtRng() - 0.5) * 4;
    const tipX = bx + (bx - 32) * 0.45 + (gtRng() - 0.5) * 10;
    const tipY = 8 + gtRng() * 24;
    const gShade = Math.round(78 + gtRng() * 34);
    const rShade = Math.round(58 + gtRng() * 26);
    const bShade = Math.round(38 + gtRng() * 18);
    gtCtx.strokeStyle = `rgb(${rShade}, ${gShade}, ${bShade})`;
    gtCtx.lineWidth = 3.2 + gtRng() * 2.2;
    gtCtx.lineCap = 'round';
    gtCtx.beginPath();
    gtCtx.moveTo(bx, 63);
    gtCtx.quadraticCurveTo((bx + tipX) * 0.5, 42, tipX, tipY);
    gtCtx.stroke();
  }
  const grassTuft = new THREE.CanvasTexture(gtCanvas);
  grassTuft.colorSpace = THREE.SRGBColorSpace;

  // 6d. Organic rain-puddle decal with irregular shoreline & silvery overcast sky sheen center (128x128)
  const [pCanvas, pCtx] = makeCanvas(128, 128);
  const pRng = mulberry32(929);
  pCtx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 6; i++) {
    const ox = 64 + (pRng() - 0.5) * 24;
    const oy = 64 + (pRng() - 0.5) * 24;
    const rx = 28 + pRng() * 20;
    const ry = 26 + pRng() * 18;
    pCtx.save();
    pCtx.translate(ox, oy);
    pCtx.scale(1, ry / rx);
    const pg = pCtx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
    pg.addColorStop(0, 'rgba(136, 152, 162, 0.56)');
    pg.addColorStop(0.55, 'rgba(72, 86, 86, 0.40)');
    pg.addColorStop(0.85, 'rgba(48, 52, 42, 0.22)');
    pg.addColorStop(1, 'rgba(48, 52, 42, 0.0)');
    pCtx.fillStyle = pg;
    pCtx.beginPath();
    pCtx.arc(0, 0, rx, 0, Math.PI * 2);
    pCtx.fill();
    pCtx.restore();
  }
  const puddle = new THREE.CanvasTexture(pCanvas);
  puddle.colorSpace = THREE.SRGBColorSpace;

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
  sGrad.addColorStop(0, 'rgba(18, 20, 14, 0.58)');
  sGrad.addColorStop(0.55, 'rgba(18, 20, 14, 0.26)');
  sGrad.addColorStop(1, 'rgba(18, 20, 14, 0.0)');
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

  // 10. 100% SEAMLESS 1024x512 dramatic light-rain overcast sky with warm low sun break
  const SW = 1024;
  const SH = 512;
  const [skyCanvas, skyCtx] = makeCanvas(SW, SH);
  const skyRng = mulberry32(808);
  const skyGrad = skyCtx.createLinearGradient(0, 0, 0, SH);
  skyGrad.addColorStop(0.0, '#2c3d4e'); // Deep rain-cloud slate zenith
  skyGrad.addColorStop(0.24, '#475b6d'); // Cool overcast storm deck
  skyGrad.addColorStop(0.42, '#7d8e9a'); // Pale silver-mist mid sky
  skyGrad.addColorStop(0.51, '#b6bec2'); // Bright misty horizon band matching scene.fog
  skyGrad.addColorStop(0.59, '#8b9088'); // Soft horizon mist over distant hills
  skyGrad.addColorStop(1.0, '#4f5246');
  skyCtx.fillStyle = skyGrad;
  skyCtx.fillRect(0, 0, SW, SH);

  // Seamless wrapped pale golden sun break peeking behind clouds on front-right horizon
  drawWrappedBlob(skyCtx, SW, SH, 620, 246, 230, 145, 'rgba(246, 232, 198, 0.56)', 'rgba(246, 224, 184, 0)', false);
  drawWrappedBlob(skyCtx, SW, SH, 620, 248, 56, 52, 'rgba(255, 248, 228, 0.72)', 'rgba(255, 236, 196, 0)', false);

  // Layered overcast storm-cloud bellies & silver cloud tops (strictly below 45° elevation so zenith stays smooth)
  for (let i = 0; i < 78; i++) {
    const cxCloud = skyRng() * SW;
    const cyCloud = 128 + skyRng() * 108;
    const rx = 62 + skyRng() * 144;
    const ry = 10 + skyRng() * 24;
    const pick = skyRng();
    if (pick > 0.52) {
      drawWrappedBlob(skyCtx, SW, SH, cxCloud, cyCloud, rx, ry, 'rgba(56, 68, 82, 0.34)', 'rgba(56, 68, 82, 0)', false);
    } else if (pick > 0.20) {
      drawWrappedBlob(skyCtx, SW, SH, cxCloud, cyCloud, rx, ry, 'rgba(206, 214, 220, 0.22)', 'rgba(206, 214, 220, 0)', false);
    } else {
      drawWrappedBlob(skyCtx, SW, SH, cxCloud, cyCloud, rx, ry, 'rgba(234, 218, 188, 0.16)', 'rgba(234, 218, 188, 0)', false);
    }
  }
  // Micro-dither the 8-bit sky dome slightly to eliminate gradient banding when looking up
  const skyImg = skyCtx.getImageData(0, 0, SW, SH);
  const sData = skyImg.data;
  for (let i = 0; i < sData.length; i += 4) {
    const d = (skyRng() - 0.5) * 3.0;
    sData[i] = Math.max(0, Math.min(255, sData[i] + d));
    sData[i + 1] = Math.max(0, Math.min(255, sData[i + 1] + d));
    sData[i + 2] = Math.max(0, Math.min(255, sData[i + 2] + d));
  }
  skyCtx.putImageData(skyImg, 0, 0);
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
    sg.addColorStop(0, 'rgba(78, 82, 82, 0.32)');
    sg.addColorStop(0.55, 'rgba(98, 102, 100, 0.15)');
    sg.addColorStop(1, 'rgba(98, 102, 100, 0)');
    smCtx.fillStyle = sg;
    smCtx.beginPath();
    smCtx.arc(ox, oy, or, 0, Math.PI * 2);
    smCtx.fill();
  }
  const smokePuff = new THREE.CanvasTexture(smCanvas);
  smokePuff.colorSpace = THREE.SRGBColorSpace;

  // 12. Soft radial mist/ash mote sprite
  const [dCanvas, dCtx] = makeCanvas(32, 32);
  const dGrad = dCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
  dGrad.addColorStop(0, 'rgba(220, 228, 232, 0.72)');
  dGrad.addColorStop(0.5, 'rgba(196, 206, 212, 0.28)');
  dGrad.addColorStop(1, 'rgba(196, 206, 212, 0)');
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
    woodCrate,
    grassTuft,
    puddle,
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
      woodCrate.dispose();
      grassTuft.dispose();
      puddle.dispose();
      dummyTarget.dispose();
      contactShadow.dispose();
      muzzleFlash.dispose();
      skyDome.dispose();
      smokePuff.dispose();
      dustDot.dispose();
    },
  };
}

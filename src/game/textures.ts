import * as THREE from 'three';

export interface ProceduralTextureSet {
  ground: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  walnut: THREE.CanvasTexture;
  dummyTarget: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  muzzleFlash: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

// Deterministic pseudo-random helper for repeatable procedural grain.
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

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Plain sunlit proving-ground terrain tile (rich olive-sage grass + crisp subtle grid seams)
  const [gCanvas, gCtx] = makeCanvas(512, 512);
  const gRng = mulberry32(101);
  gCtx.fillStyle = '#5c6e4b';
  gCtx.fillRect(0, 0, 512, 512);

  // Subtle broad tonal patches (natural mowed field feel)
  for (let i = 0; i < 48; i++) {
    const x = gRng() * 512;
    const y = gRng() * 512;
    const r = 28 + gRng() * 78;
    const shade = gRng() > 0.5 ? 'rgba(108,128,84,0.22)' : 'rgba(66,82,52,0.22)';
    gCtx.fillStyle = shade;
    gCtx.beginPath();
    gCtx.arc(x, y, r, 0, Math.PI * 2);
    gCtx.fill();
  }

  // Fine grass/grit grain
  for (let i = 0; i < 2000; i++) {
    const x = gRng() * 512;
    const y = gRng() * 512;
    gCtx.fillStyle = gRng() > 0.48 ? 'rgba(126,144,96,0.24)' : 'rgba(46,58,36,0.22)';
    gCtx.fillRect(x, y, 2, 2);
  }

  // Subtle tactical proving-ground tile seams (gives speed/scale cue while moving)
  gCtx.strokeStyle = 'rgba(220,226,204,0.14)';
  gCtx.lineWidth = 2;
  gCtx.strokeRect(1, 1, 510, 510);
  gCtx.strokeStyle = 'rgba(38,48,30,0.14)';
  gCtx.lineWidth = 1;
  gCtx.beginPath();
  gCtx.moveTo(256, 0);
  gCtx.lineTo(256, 512);
  gCtx.moveTo(0, 256);
  gCtx.lineTo(512, 256);
  gCtx.stroke();

  const ground = new THREE.CanvasTexture(gCanvas);
  ground.colorSpace = THREE.SRGBColorSpace;
  ground.wrapS = THREE.RepeatWrapping;
  ground.wrapT = THREE.RepeatWrapping;
  ground.repeat.set(32, 32);
  ground.anisotropy = aniso;

  // 2. Weathered concrete slab texture for range cover walls
  const [cCanvas, cCtx] = makeCanvas(256, 256);
  const cRng = mulberry32(202);
  cCtx.fillStyle = '#747a70';
  cCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1100; i++) {
    const x = cRng() * 256;
    const y = cRng() * 256;
    const sz = 1 + cRng() * 3;
    cCtx.fillStyle = cRng() > 0.5 ? 'rgba(176,182,170,0.16)' : 'rgba(46,50,44,0.18)';
    cCtx.fillRect(x, y, sz, sz);
  }
  cCtx.strokeStyle = 'rgba(38,42,36,0.38)';
  cCtx.lineWidth = 3;
  cCtx.strokeRect(2, 2, 252, 252);
  cCtx.fillStyle = 'rgba(205,210,196,0.16)';
  cCtx.fillRect(0, 0, 256, 10);

  const concrete = new THREE.CanvasTexture(cCanvas);
  concrete.colorSpace = THREE.SRGBColorSpace;
  concrete.wrapS = THREE.RepeatWrapping;
  concrete.wrapT = THREE.RepeatWrapping;
  concrete.anisotropy = aniso;

  // 3. Oiled American Walnut wood grain for M1 Carbine stock
  const [wCanvas, wCtx] = makeCanvas(256, 128);
  const wRng = mulberry32(303);
  wCtx.fillStyle = '#563119';
  wCtx.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 2) {
    const wave = Math.sin(y * 0.14) * 5;
    wCtx.strokeStyle =
      wRng() > 0.42 ? 'rgba(36,18,8,0.42)' : 'rgba(116,70,34,0.28)';
    wCtx.lineWidth = 1.4 + wRng() * 1.4;
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    wCtx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    wCtx.stroke();
  }
  const walnut = new THREE.CanvasTexture(wCanvas);
  walnut.colorSpace = THREE.SRGBColorSpace;
  walnut.wrapS = THREE.RepeatWrapping;
  walnut.wrapT = THREE.RepeatWrapping;
  walnut.generateMipmaps = true;
  walnut.minFilter = THREE.LinearMipmapLinearFilter;
  walnut.magFilter = THREE.LinearFilter;
  walnut.anisotropy = Math.min(8, aniso);

  // 4. Tactical dummy torso silhouette bullseye plate
  const [tCanvas, tCtx] = makeCanvas(256, 256);
  tCtx.fillStyle = '#d8ccb4';
  tCtx.fillRect(0, 0, 256, 256);

  // Border frame
  tCtx.strokeStyle = '#33382f';
  tCtx.lineWidth = 10;
  tCtx.strokeRect(10, 10, 236, 236);

  // Subtle horizontal stencil bands
  tCtx.fillStyle = '#3c4336';
  tCtx.fillRect(28, 22, 200, 12);
  tCtx.fillRect(28, 222, 200, 12);

  // Concentric chest target rings (high contrast at 15–30m)
  const cx = 128;
  const cy = 122;
  const rings: Array<[number, string]> = [
    [82, '#2d312a'],
    [62, '#d8ccb4'],
    [42, '#c84b2e'],
    [20, '#f2e8d4'],
    [8, '#1f221d'],
  ];
  for (const [radius, color] of rings) {
    tCtx.fillStyle = color;
    tCtx.beginPath();
    tCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    tCtx.fill();
  }
  // Crosshair ticks
  tCtx.strokeStyle = 'rgba(30,32,26,0.45)';
  tCtx.lineWidth = 2;
  tCtx.beginPath();
  tCtx.moveTo(cx - 95, cy);
  tCtx.lineTo(cx + 95, cy);
  tCtx.moveTo(cx, cy - 95);
  tCtx.lineTo(cx, cy + 95);
  tCtx.stroke();

  const dummyTarget = new THREE.CanvasTexture(tCanvas);
  dummyTarget.colorSpace = THREE.SRGBColorSpace;
  dummyTarget.anisotropy = Math.min(4, aniso);

  // 5. Soft radial contact shadow decal
  const [sCanvas, sCtx] = makeCanvas(128, 128);
  const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sGrad.addColorStop(0, 'rgba(18, 22, 16, 0.58)');
  sGrad.addColorStop(0.55, 'rgba(18, 22, 16, 0.25)');
  sGrad.addColorStop(1, 'rgba(18, 22, 16, 0.0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(sCanvas);

  // 6. Crisp star-burst muzzle flash card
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

  return {
    ground,
    concrete,
    walnut,
    dummyTarget,
    contactShadow,
    muzzleFlash,
    dispose: () => {
      ground.dispose();
      concrete.dispose();
      walnut.dispose();
      dummyTarget.dispose();
      contactShadow.dispose();
      muzzleFlash.dispose();
    },
  };
}

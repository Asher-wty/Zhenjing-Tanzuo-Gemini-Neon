import * as THREE from 'three';
import type { AtmospherePalette, ProceduralTextureSet } from '../types';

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

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileableValueNoise(u: number, v: number, freq: number, seed: number): number {
  const fx = u * freq;
  const fy = v * freq;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const n00 = hash2D(ix, iy, freq, seed);
  const n10 = hash2D(ix + 1, iy, freq, seed);
  const n01 = hash2D(ix, iy + 1, freq, seed);
  const n11 = hash2D(ix + 1, iy + 1, freq, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function tileableFbm(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number,
  stretchX = 1,
  stretchY = 1
): number {
  let value = 0;
  let amp = 0.5;
  let norm = 0;
  let freqX = baseFreq * stretchX;
  let freqY = baseFreq * stretchY;

  for (let o = 0; o < octaves; o++) {
    const fx = u * freqX;
    const fy = v * freqY;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);

    const px = Math.max(1, Math.round(freqX));
    const py = Math.max(1, Math.round(freqY));

    const ix0 = ((ix % px) + px) % px;
    const ix1 = (((ix + 1) % px) + px) % px;
    const iy0 = ((iy % py) + py) % py;
    const iy1 = (((iy + 1) % py) + py) % py;

    const a00 = hash2D(ix0, iy0, 4096, seed + o * 31);
    const a10 = hash2D(ix1, iy0, 4096, seed + o * 31);
    const a01 = hash2D(ix0, iy1, 4096, seed + o * 31);
    const a11 = hash2D(ix1, iy1, 4096, seed + o * 31);

    const nx0 = a00 + (a10 - a00) * sx;
    const nx1 = a01 + (a11 - a01) * sx;
    value += (nx0 + (nx1 - nx0) * sy) * amp;
    norm += amp;
    amp *= 0.5;
    freqX *= 2;
    freqY *= 2;
  }

  return value / norm;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for procedural textures');
  }
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1. Striated Weathered Architectural Basalt (Albedo + Bump + Roughness)
 */
function generateBasaltSet(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const [albedoC, albedoCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const albedoImg = albedoCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  const coursesY = 6;
  const blocksX = 3;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowF = v * coursesY;
    const rowIdx = Math.floor(rowF);
    const rowLocal = rowF - rowIdx;
    const rowOffset = (rowIdx % 2) * 0.5 + ((rowIdx * 0.27) % 0.35);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const colF = (u + rowOffset) * blocksX;
      const colIdx = Math.floor(colF);
      const colLocal = colF - colIdx;

      // Subtle per-block tonal shift
      const blockHash = hash2D(colIdx, rowIdx, 64, 101);

      // Architectural chamfered ashlar joints
      const edgeY = Math.min(rowLocal, 1 - rowLocal);
      const edgeX = Math.min(colLocal, 1 - colLocal);
      const jointY = edgeY < 0.032 ? edgeY / 0.032 : 1.0;
      const jointX = edgeX < 0.018 ? edgeX / 0.018 : 1.0;
      const jointFactor = Math.min(jointY, jointX);
      const bevelHighlight =
        (edgeY > 0.032 && edgeY < 0.068) || (edgeX > 0.018 && edgeX < 0.042) ? 1.0 : 0.0;

      // Sedimentary horizontal striations + volcanic mineral grain
      const strata = tileableFbm(u, v, 4, 4, 211, 1, 5);
      const coarse = tileableFbm(u, v, 6, 4, 307, 1, 1);
      const fine = tileableValueNoise(u, v, 48, 419);
      const micro = tileableValueNoise(u, v, 96, 523);

      // Faint diagonal tectonic micro-vein
      const veinNoise = Math.abs(tileableFbm(u + v * 0.35, v * 0.9, 6, 3, 613) - 0.5);
      const crackMask = veinNoise < 0.022 ? 1.0 - veinNoise / 0.022 : 0.0;

      const baseTone = 28 + blockHash * 14 + strata * 18 + coarse * 12 + (fine - 0.5) * 9;
      const litBevel = bevelHighlight * 7.5;
      const tone =
        (baseTone + litBevel - crackMask * 14) * (0.34 + 0.66 * jointFactor);

      // Cool obsidian-slate basalt tint with faint warm mineral dust
      const r = clampByte(tone * 0.96 + strata * 4);
      const g = clampByte(tone * 1.01 + coarse * 3);
      const b = clampByte(tone * 1.14 + 4);

      const heightVal = clampByte(
        (0.45 + strata * 0.28 + coarse * 0.16 + fine * 0.08 + micro * 0.05 - crackMask * 0.25) *
          (0.18 + 0.82 * jointFactor) *
          255
      );

      // Roughness: stone face 0.58-0.84, crevices 0.95, mineral glints 0.42
      const glint = micro > 0.86 ? -0.18 : 0.0;
      const roughVal = clampByte(
        (0.76 - strata * 0.12 + (1 - jointFactor) * 0.24 + crackMask * 0.15 + glint) * 255
      );

      const idx = (y * size + x) * 4;
      albedoImg.data[idx] = r;
      albedoImg.data[idx + 1] = g;
      albedoImg.data[idx + 2] = b;
      albedoImg.data[idx + 3] = 255;

      bumpImg.data[idx] = heightVal;
      bumpImg.data[idx + 1] = heightVal;
      bumpImg.data[idx + 2] = heightVal;
      bumpImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  return {
    albedo: configureTexture(albedoC, true),
    bump: configureTexture(bumpC, false),
    roughness: configureTexture(roughC, false),
  };
}

/**
 * 2. Brushed Dark Anodized Titanium Plates (Albedo + Bump + Roughness)
 */
function generateTitaniumSet(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const [albedoC, albedoCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const albedoImg = albedoCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  const panels = 4;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const py = v * panels;
    const iy = Math.floor(py);
    const ly = py - iy;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const px = u * panels;
      const ix = Math.floor(px);
      const lx = px - ix;

      const panelVar = hash2D(ix, iy, panels, 709);

      // Precision aerospace seams + sub-panel divider
      const seamDist = Math.min(lx, 1 - lx, ly, 1 - ly);
      const seamMask = seamDist < 0.022 ? seamDist / 0.022 : 1.0;
      const subSeam =
        Math.abs(ly - 0.5) < 0.008 && lx > 0.06 && lx < 0.94 ? 0.45 : 1.0;
      const bevelEdge = seamDist >= 0.022 && seamDist < 0.044 ? 1.0 : 0.0;

      // Directional horizontal micro-brushing (anisotropic look)
      const brushFine = tileableFbm(u, v, 8, 3, 811, 1, 16);
      const brushMicro = tileableValueNoise(u, v, 128, 907);
      const patina = tileableFbm(u, v, 4, 3, 977, 1, 1);

      const base = 46 + panelVar * 16 + brushFine * 14 + (brushMicro - 0.5) * 6 + bevelEdge * 10;
      const shaded = base * (0.28 + 0.72 * Math.min(seamMask, subSeam));

      const r = clampByte(shaded * 0.94);
      const g = clampByte(shaded * 1.01);
      const b = clampByte(shaded * 1.16 + 4);

      const heightVal = clampByte(
        (0.64 + brushFine * 0.14 + bevelEdge * 0.08) *
          (0.15 + 0.85 * Math.min(seamMask, subSeam)) *
          255
      );

      const roughVal = clampByte(
        (0.32 + patina * 0.14 - brushFine * 0.08 + (1 - Math.min(seamMask, subSeam)) * 0.46) *
          255
      );

      const idx = (y * size + x) * 4;
      albedoImg.data[idx] = r;
      albedoImg.data[idx + 1] = g;
      albedoImg.data[idx + 2] = b;
      albedoImg.data[idx + 3] = 255;

      bumpImg.data[idx] = heightVal;
      bumpImg.data[idx + 1] = heightVal;
      bumpImg.data[idx + 2] = heightVal;
      bumpImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  // Add crisp machined hex-rivets & inspection hatch marks on each panel corner
  const cell = size / panels;
  for (let py = 0; py < panels; py++) {
    for (let px = 0; px < panels; px++) {
      const ox = px * cell;
      const oy = py * cell;
      const pad = 11;
      const corners: [number, number][] = [
        [ox + pad, oy + pad],
        [ox + cell - pad, oy + pad],
        [ox + pad, oy + cell - pad],
        [ox + cell - pad, oy + cell - pad],
        [ox + cell * 0.5, oy + pad],
        [ox + cell * 0.5, oy + cell - pad],
      ];

      for (const [cx, cy] of corners) {
        // Dark socket ring
        albedoCtx.fillStyle = '#181d27';
        albedoCtx.beginPath();
        albedoCtx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        albedoCtx.fill();

        // Bright chamfered bolt head
        albedoCtx.fillStyle = '#5c687e';
        albedoCtx.beginPath();
        albedoCtx.arc(cx - 0.5, cy - 0.5, 2.0, 0, Math.PI * 2);
        albedoCtx.fill();

        // Bump raised bolt in recessed socket
        bumpCtx.fillStyle = '#262626';
        bumpCtx.beginPath();
        bumpCtx.arc(cx, cy, 3.3, 0, Math.PI * 2);
        bumpCtx.fill();
        bumpCtx.fillStyle = '#f0f0f0';
        bumpCtx.beginPath();
        bumpCtx.arc(cx, cy, 1.9, 0, Math.PI * 2);
        bumpCtx.fill();

        // Polished bolt roughness
        roughCtx.fillStyle = '#383838';
        roughCtx.beginPath();
        roughCtx.arc(cx, cy, 2.1, 0, Math.PI * 2);
        roughCtx.fill();
      }
    }
  }

  return {
    albedo: configureTexture(albedoC, true),
    bump: configureTexture(bumpC, false),
    roughness: configureTexture(roughC, false),
  };
}

/**
 * 3. Engraved Champagne-Gold Astrolabe Brass (Albedo + Bump)
 */
function generateGoldSet(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const [albedoC, albedoCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);

  const albedoImg = albedoCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Lathe-turned horizontal micro-sheen + subtle hammered patina
      const lathe = tileableFbm(u, v, 6, 3, 1103, 1, 14);
      const hammer = tileableFbm(u, v, 10, 3, 1217, 1, 1);
      const patina = tileableFbm(u, v, 4, 3, 1301, 1, 1);

      const lum = 0.78 + lathe * 0.14 + (hammer - 0.5) * 0.1 - patina * 0.12;
      const r = clampByte(226 * lum);
      const g = clampByte(179 * lum);
      const b = clampByte(104 * lum);

      const h = clampByte((0.68 + lathe * 0.12 + (hammer - 0.5) * 0.12) * 255);

      const idx = (y * size + x) * 4;
      albedoImg.data[idx] = r;
      albedoImg.data[idx + 1] = g;
      albedoImg.data[idx + 2] = b;
      albedoImg.data[idx + 3] = 255;

      bumpImg.data[idx] = h;
      bumpImg.data[idx + 1] = h;
      bumpImg.data[idx + 2] = h;
      bumpImg.data[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);

  // Precision Swiss-horology astronomical ruler engravings
  const drawEngravedLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    depthDark: string,
    bumpDark: string
  ) => {
    albedoCtx.strokeStyle = depthDark;
    albedoCtx.lineWidth = width;
    albedoCtx.beginPath();
    albedoCtx.moveTo(x1, y1);
    albedoCtx.lineTo(x2, y2);
    albedoCtx.stroke();

    bumpCtx.strokeStyle = bumpDark;
    bumpCtx.lineWidth = width;
    bumpCtx.beginPath();
    bumpCtx.moveTo(x1, y1);
    bumpCtx.lineTo(x2, y2);
    bumpCtx.stroke();
  };

  // Horizontal framing flutes
  const railYs = [24, 34, 152, 162, 350, 360, 478, 488];
  for (const ry of railYs) {
    drawEngravedLine(0, ry, size, ry, 2.2, 'rgba(90, 62, 26, 0.85)', '#282828');
    drawEngravedLine(0, ry + 2.2, size, ry + 2.2, 1.0, 'rgba(255, 232, 178, 0.45)', '#ececec');
  }

  // Degree vernier graduations along upper and lower calibration bands
  const totalTicks = 64;
  for (let i = 0; i < totalTicks; i++) {
    const x = (i / totalTicks) * size;
    const isMajor = i % 8 === 0;
    const isMedium = i % 4 === 0;
    const len = isMajor ? 36 : isMedium ? 22 : 12;
    const w = isMajor ? 2.2 : 1.1;

    // Upper band ticks
    drawEngravedLine(x, 38, x, 38 + len, w, 'rgba(84, 56, 22, 0.82)', '#262626');
    drawEngravedLine(x, 148, x, 148 - len * 0.7, w, 'rgba(84, 56, 22, 0.72)', '#323232');

    // Lower band ticks
    drawEngravedLine(x, 364, x, 364 + len * 0.75, w, 'rgba(84, 56, 22, 0.82)', '#262626');
    drawEngravedLine(x, 474, x, 474 - len, w, 'rgba(84, 56, 22, 0.82)', '#262626');

    if (isMajor) {
      // Engraved meridian diamond & ring reticle in central astronomical band
      const cy = 256;
      albedoCtx.strokeStyle = 'rgba(86, 58, 22, 0.85)';
      albedoCtx.lineWidth = 1.8;
      bumpCtx.strokeStyle = '#242424';
      bumpCtx.lineWidth = 1.8;

      for (const ctx of [albedoCtx, bumpCtx]) {
        ctx.beginPath();
        ctx.arc(x, cy, 24, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, cy, 10, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(x - 32, cy);
        ctx.lineTo(x + 32, cy);
        ctx.moveTo(x, cy - 32);
        ctx.lineTo(x, cy + 32);
        ctx.stroke();
      }
    }
  }

  // Fine meridian crosshatch lines in middle band
  drawEngravedLine(0, 256, size, 256, 1.5, 'rgba(92, 63, 25, 0.65)', '#383838');
  drawEngravedLine(0, 210, size, 210, 1.0, 'rgba(92, 63, 25, 0.45)', '#525252');
  drawEngravedLine(0, 302, size, 302, 1.0, 'rgba(92, 63, 25, 0.45)', '#525252');

  return {
    albedo: configureTexture(albedoC, true),
    bump: configureTexture(bumpC, false),
  };
}

/**
 * 4. Hexagonal/Diamond Solar-Foil Thermal Tile Normal Map (Tangent-Space RGB)
 */
function generateFoilNormal(): THREE.CanvasTexture {
  const size = 512;
  const height = new Float32Array(size * size);

  // Tileable hexagonal / quilted diamond solar-collector grid
  // Choose integer-aligned aspect ratios so both X and Y wrap seamlessly across [0, 1]
  const cols = 12;
  const rows = 14;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Compute distance to nearest point in a staggered hex-like lattice (periodic on [0,1])
      const gx = u * cols;
      const gy = v * rows;
      const baseCellX = Math.floor(gx);
      const baseCellY = Math.floor(gy);

      let d1 = 1e9;
      let d2 = 1e9;
      let bestIdX = 0;
      let bestIdY = 0;

      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const cx = baseCellX + ox;
          const cy = baseCellY + oy;
          const stagger = (((cy % 2) + 2) % 2) * 0.5;
          const px = cx + stagger + 0.5;
          const py = cy + 0.5;

          const dx = (gx - px) * 1.0;
          const dy = (gy - py) * 0.8660254;
          const d = Math.hypot(dx, dy);

          if (d < d1) {
            d2 = d1;
            d1 = d;
            bestIdX = ((cx % cols) + cols) % cols;
            bestIdY = ((cy % rows) + rows) % rows;
          } else if (d < d2) {
            d2 = d;
          }
        }
      }

      // Edge distance between adjacent Voronoi hex facets
      const border = d2 - d1;
      // Crisp chamfered bevel groove at hex borders
      const bevel = Math.min(1.0, Math.max(0.0, (border - 0.045) / 0.11));
      const smoothBevel = bevel * bevel * (3 - 2 * bevel);

      // Subtle per-tile tilt + metallic foil crinkle inside each facet
      const cellTiltX = (hash2D(bestIdX, bestIdY, 64, 1511) - 0.5) * 0.24;
      const cellTiltY = (hash2D(bestIdX, bestIdY, 64, 1607) - 0.5) * 0.24;
      const crinkle = tileableFbm(u, v, 16, 3, 1721, 1, 1) * 0.22;
      const centerDome = (1.0 - Math.min(1.0, d1 * 1.4)) * 0.16;

      height[y * size + x] =
        smoothBevel * (0.72 + centerDome + crinkle + (u * cellTiltX + v * cellTiltY) * 0.15);
    }
  }

  // Sobel gradient -> Tangent-Space Normal Map
  const [normC, normCtx] = createCanvas(size, size);
  const normImg = normCtx.createImageData(size, size);
  const strength = 4.2;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const tc = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const ml = sampleH(x - 1, y);
      const mr = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const bc = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
      const dz = 1.0;

      const invLen = 1.0 / Math.hypot(dx, dy, dz);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = dz * invLen;

      const idx = (y * size + x) * 4;
      normImg.data[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      normImg.data[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      normImg.data[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      normImg.data[idx + 3] = 255;
    }
  }

  normCtx.putImageData(normImg, 0, 0);
  return configureTexture(normC, false);
}

/**
 * 5. Crisp Astronomical Glyph / Rune Emissive Strip (1024 x 256 seamless)
 */
function generateRuneEmissive(): THREE.CanvasTexture {
  const width = 1024;
  const height = 256;
  const [canvas, ctx] = createCanvas(width, height);
  const rand = mulberry32(42069);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.strokeStyle = '#fff3d6';
  ctx.fillStyle = '#fff3d6';
  ctx.shadowColor = '#ffb85c';
  ctx.shadowBlur = 10;

  // Dual razor-thin longitudinal energy rails
  const rails = [28, 38, height - 38, height - 28];
  for (let i = 0; i < rails.length; i++) {
    ctx.lineWidth = i === 1 || i === 2 ? 1.5 : 2.8;
    ctx.beginPath();
    ctx.moveTo(0, rails[i]);
    ctx.lineTo(width, rails[i]);
    ctx.stroke();
  }

  // Central segmented conduit line
  ctx.lineWidth = 2.0;
  for (let x = 0; x < width; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x + 8, height * 0.5);
    ctx.lineTo(x + 42, height * 0.5);
    ctx.stroke();
  }

  // 8 sacred astronomical astrolabe glyphs evenly spaced for seamless repeat
  const count = 8;
  const step = width / count;
  for (let i = 0; i < count; i++) {
    const cx = i * step + step * 0.5;
    const cy = height * 0.5;

    ctx.lineWidth = 2.4;
    // Outer orbital circle
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.stroke();

    // Inner precision reticle
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.stroke();

    // Variation per glyph: eclipse crescent, diamond, meridian axis, hex star
    const variant = i % 4;
    ctx.lineWidth = 2.2;
    if (variant === 0) {
      // Diamond + vertical axis
      ctx.beginPath();
      ctx.moveTo(cx, cy - 52);
      ctx.lineTo(cx + 28, cy);
      ctx.lineTo(cx, cy + 52);
      ctx.lineTo(cx - 28, cy);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (variant === 1) {
      // Solar cross + crescent arc
      ctx.beginPath();
      ctx.moveTo(cx - 52, cy);
      ctx.lineTo(cx + 52, cy);
      ctx.moveTo(cx, cy - 54);
      ctx.lineTo(cx, cy + 54);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 8, cy, 24, Math.PI * 0.35, Math.PI * 1.65);
      ctx.stroke();
    } else if (variant === 2) {
      // Concentric planetary conjunction nodes
      ctx.beginPath();
      ctx.moveTo(cx - 46, cy - 26);
      ctx.lineTo(cx + 46, cy + 26);
      ctx.moveTo(cx - 46, cy + 26);
      ctx.lineTo(cx + 46, cy - 26);
      ctx.stroke();
      for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * 40, cy + Math.sin(ang) * 40, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Inscribed equilateral sanctuary triad
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;
        const px = cx + Math.cos(a) * 40;
        const py = cy + Math.sin(a) * 40;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Precision barcode / vernier ticks flanking each glyph
    ctx.lineWidth = 1.4;
    for (let t = 0; t < 5; t++) {
      const tx = cx + 50 + t * 5.5;
      const h = rand() > 0.45 ? 18 : 10;
      ctx.beginPath();
      ctx.moveTo(tx, cy - h);
      ctx.lineTo(tx, cy + h);
      ctx.stroke();
    }
  }

  ctx.restore();
  return configureTexture(canvas, true);
}

/**
 * Create the complete procedural PBR texture set shared by the Sunforge Megastructure.
 */
export function createProceduralTextures(): ProceduralTextureSet {
  const basalt = generateBasaltSet();
  const titanium = generateTitaniumSet();
  const gold = generateGoldSet();
  const foilNormal = generateFoilNormal();
  const runeEmissive = generateRuneEmissive();

  return {
    basaltAlbedo: basalt.albedo,
    basaltBump: basalt.bump,
    basaltRoughness: basalt.roughness,
    titaniumAlbedo: titanium.albedo,
    titaniumBump: titanium.bump,
    titaniumRoughness: titanium.roughness,
    goldAlbedo: gold.albedo,
    goldBump: gold.bump,
    foilNormal,
    runeEmissive,
    dispose() {
      basalt.albedo.dispose();
      basalt.bump.dispose();
      basalt.roughness.dispose();
      titanium.albedo.dispose();
      titanium.bump.dispose();
      titanium.roughness.dispose();
      gold.albedo.dispose();
      gold.bump.dispose();
      foilNormal.dispose();
      runeEmissive.dispose();
    },
  };
}

/**
 * Generates an HDR-intensity procedural PMREM studio+sky IBL environment cubemap
 * calibrated to the active AtmospherePalette so every metallic bevel gleams with
 * true physical warm-key / cool-ion-rim reflections.
 */
export function createProceduralEnvironment(
  renderer: THREE.WebGLRenderer,
  palette: AtmospherePalette
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();

  const envScene = new THREE.Scene();
  const disposables: { dispose(): void }[] = [];

  // 1. Atmospheric gradient sky enclosure
  const skyGeo = new THREE.SphereGeometry(50, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(palette.skyZenith) },
      uHorizon: { value: new THREE.Color(palette.skyHorizon) },
      uCloudLit: { value: new THREE.Color(palette.cloudLit) },
      uCloudShadow: { value: new THREE.Color(palette.cloudShadow) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudShadow;
      varying vec3 vWorldDir;
      void main() {
        float y = clamp(vWorldDir.y, -1.0, 1.0);
        vec3 col;
        if (y >= 0.0) {
          float t = pow(y, 0.55);
          col = mix(uHorizon * 1.55, uZenith * 1.1, t);
        } else {
          float t = pow(-y, 0.6);
          col = mix(uCloudLit * 0.72, uCloudShadow * 0.85, t);
        }
        // Subtle luminous equatorial scattering ring
        float eqBand = exp(-abs(y) * 9.0);
        col += uHorizon * eqBand * 0.75;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));
  disposables.push(skyGeo, skyMat);

  // Helper to place HDR studio softbox light panels in the PMREM rig
  const addSoftbox = (
    w: number,
    h: number,
    colorHex: string,
    hdrIntensity: number,
    pos: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0]
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const col = new THREE.Color(colorHex).multiplyScalar(hdrIntensity);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
    disposables.push(geo, mat);
  };

  // 2. Primary blazing warm Solar Key reflection lobe
  addSoftbox(14, 14, palette.starCoreHot, 7.5, [18, 12, 16]);
  addSoftbox(24, 16, palette.starCoreMid, 3.6, [22, 6, 14]);

  // 3. Secondary Solar Corona warm wrap
  addSoftbox(20, 8, palette.accentGold, 2.8, [-14, 18, 22]);

  // 4. Opposing Cool Stratospheric Ion Rim Strip (crucial for metallic edge definition!)
  addSoftbox(30, 10, palette.rimLight, 4.2, [-24, 10, -18]);
  addSoftbox(26, 6, palette.rimLight, 2.6, [6, 22, -26]);

  // 5. Zenith Cathedral Specular Strip (illuminates upper horizontal bevels)
  addSoftbox(22, 6, palette.starCoreHot, 2.2, [0, 32, 0]);

  // 6. Warm Cloud-Cauldron Upward Bounce (illuminates undersides of arches, viaducts & petals)
  addSoftbox(28, 28, palette.cloudLit, 1.85, [0, -24, 0]);
  addSoftbox(18, 10, palette.starCorona, 1.5, [10, -18, -12]);

  const renderTarget = pmrem.fromScene(envScene, 0.025);
  const envTexture = renderTarget.texture;

  // Tie renderTarget cleanup into envTexture.dispose() so callers never leak GPU FBOs
  const origDispose = envTexture.dispose.bind(envTexture);
  envTexture.dispose = () => {
    renderTarget.dispose();
    origDispose();
  };

  for (const item of disposables) {
    item.dispose();
  }
  pmrem.dispose();

  return envTexture;
}

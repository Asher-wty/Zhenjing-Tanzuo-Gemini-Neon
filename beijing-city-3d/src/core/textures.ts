import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

const textureSetCache = new Map<string, PBRTextureSet>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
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

/** Deterministic PRNG (Mulberry32) so procedural textures look crisp and reproducible */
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

/**
 * Imperial Chinese glazed barrel-tile roof textures (琉璃瓦).
 * Variants: 'gold' (Forbidden City / Tiananmen), 'blue' (Temple of Heaven),
 *           'green' (Gates / Six Palaces), 'grey' (Hutongs / City Walls / Bell Tower).
 */
export function createGlazedRoofTexture(
  color: 'gold' | 'blue' | 'green' | 'grey' = 'gold'
): PBRTextureSet {
  const key = `glazed-roof:${color}`;
  const cached = textureSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);

  const palettes = {
    gold: { base: '#c9931c', light: '#f4ca52', dark: '#7c510a', rough: '#484848' },
    blue: { base: '#15468d', light: '#2c72cf', dark: '#0b224b', rough: '#3e3e3e' },
    green: { base: '#1e6b4c', light: '#359c72', dark: '#103b29', rough: '#454545' },
    grey: { base: '#595e66', light: '#7b818c', dark: '#36393f', rough: '#989898' },
  };
  const pal = palettes[color];
  const rand = mulberry32(color.charCodeAt(0) * 997);

  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = pal.rough;
  rCtx.fillRect(0, 0, w, h);

  // Vertical cylindrical barrel-tile ribs (筒瓦)
  const cols = 16;
  const colW = w / cols;
  for (let i = 0; i < cols; i++) {
    const x = i * colW;
    const grad = ctx.createLinearGradient(x, 0, x + colW, 0);
    grad.addColorStop(0.0, pal.dark);
    grad.addColorStop(0.22, pal.base);
    grad.addColorStop(0.46, pal.light);
    grad.addColorStop(0.75, pal.base);
    grad.addColorStop(1.0, pal.dark);
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, colW, h);

    const bGrad = bCtx.createLinearGradient(x, 0, x + colW, 0);
    bGrad.addColorStop(0.0, '#181818');
    bGrad.addColorStop(0.48, '#f0f0f0');
    bGrad.addColorStop(1.0, '#181818');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(x, 0, colW, h);
  }

  // Horizontal overlapping tile rows
  const rows = 20;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Slight per-tile glaze tint variation
    for (let c = 0; c < cols; c++) {
      const alpha = (rand() - 0.5) * 0.14;
      ctx.fillStyle = alpha > 0 ? `rgba(255,250,230,${alpha})` : `rgba(10,8,5,${-alpha})`;
      ctx.fillRect(c * colW, y, colW, rowH);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, y, w, 2.2);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, y + 2.2, w, 1.4);

    bCtx.fillStyle = '#0c0c0c';
    bCtx.fillRect(0, y, w, 3);
    rCtx.fillStyle = '#a0a0a0';
    rCtx.fillRect(0, y, w, 2);
  }

  // Ornamental eave drip discs (瓦当) along bottom edge
  for (let c = 0; c < cols; c++) {
    const cx = c * colW + colW * 0.5;
    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.arc(cx, h - 10, colW * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(cMap, true, 1, 1),
    bumpMap: finalizeTexture(cBump, false, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, 1, 1),
  };
  textureSetCache.set(key, set);
  return set;
}

/**
 * Imperial crimson palace wall (故宫红墙) with aged plaster variation,
 * subtle stone-masonry courses, and white marble dado trim at bottom.
 */
export function createCrimsonWallTexture(): PBRTextureSet {
  const key = 'crimson-wall';
  const cached = textureSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);
  const rand = mulberry32(1420);

  // Rich imperial cinnabar-crimson gradient (slightly weathered darker at base)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#8d2420');
  bg.addColorStop(0.45, '#9d2924');
  bg.addColorStop(0.84, '#7d1f1b');
  bg.addColorStop(1.0, '#681a17');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, w, h);

  // Subtle lime plaster mottling & weathering patina
  for (let i = 0; i < 650; i++) {
    const x = rand() * w;
    const y = rand() * (h * 0.88);
    const rx = 8 + rand() * 34;
    const ry = 6 + rand() * 24;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright
      ? `rgba(195, 76, 56, ${0.02 + rand() * 0.04})`
      : `rgba(55, 10, 8, ${0.02 + rand() * 0.05})`;
    ctx.fillRect(x, y, rx, ry);

    const bVal = Math.floor(110 + rand() * 36);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(x, y, rx * 0.6, ry * 0.6);
  }

  // Faint brick courses showing through lime-wash plaster
  const rowH = 22;
  ctx.strokeStyle = 'rgba(48, 10, 8, 0.16)';
  ctx.lineWidth = 1.2;
  bCtx.strokeStyle = '#606060';
  bCtx.lineWidth = 1.5;
  for (let r = 0; r < 19; r++) {
    const y = r * rowH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w, y);
    bCtx.stroke();
  }

  // Carved golden-ochre frieze band near top
  ctx.fillStyle = '#5c3c18';
  ctx.fillRect(0, 0, w, 18);
  ctx.fillStyle = '#c5973b';
  ctx.fillRect(0, 18, w, 6);

  // White stone foundation dado trim along bottom
  ctx.fillStyle = '#d8d2c6';
  ctx.fillRect(0, h - 42, w, 42);
  ctx.fillStyle = '#b4aca0';
  ctx.fillRect(0, h - 44, w, 4);
  for (let x = 0; x < w; x += 64) {
    ctx.fillStyle = 'rgba(60, 55, 48, 0.25)';
    ctx.fillRect(x, h - 42, 2, 42);
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(cMap, true, 1, 1),
    bumpMap: finalizeTexture(cBump, false, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, 1, 1),
  };
  textureSetCache.set(key, set);
  return set;
}

/**
 * Carved Beijing white jade marble (汉白玉) for Sumeru terraces, balustrades, and bridges.
 */
export function createWhiteMarbleTexture(): PBRTextureSet {
  const key = 'white-marble';
  const cached = textureSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);
  const rand = mulberry32(2024);

  ctx.fillStyle = '#ebe6dc';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#787878';
  rCtx.fillRect(0, 0, w, h);

  // Delicate warm-grey marble veins
  for (let i = 0; i < 42; i++) {
    ctx.strokeStyle = `rgba(155, 148, 138, ${0.08 + rand() * 0.14})`;
    ctx.lineWidth = 1 + rand() * 2.8;
    ctx.beginPath();
    let vx = rand() * w;
    let vy = rand() * h;
    ctx.moveTo(vx, vy);
    for (let s = 0; s < 6; s++) {
      vx += (rand() - 0.35) * 90;
      vy += (rand() - 0.5) * 65;
      ctx.lineTo(vx, vy);
    }
    ctx.stroke();
  }

  // Carved ashlar marble block seams & relief panels
  const rows = 6;
  const cols = 4;
  const rh = h / rows;
  const cw = w / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cw + offset;
      const by = r * rh;
      ctx.strokeStyle = 'rgba(120, 112, 100, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, cw, rh);

      // Recessed carved relief frame inside block
      ctx.strokeStyle = 'rgba(145, 138, 126, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx + 10, by + 10, cw - 20, rh - 20);

      bCtx.strokeStyle = '#383838';
      bCtx.lineWidth = 3;
      bCtx.strokeRect(bx, by, cw, rh);
      bCtx.strokeStyle = '#c8c8c8';
      bCtx.lineWidth = 2;
      bCtx.strokeRect(bx + 10, by + 10, cw - 20, rh - 20);
    }
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(cMap, true, 1, 1),
    bumpMap: finalizeTexture(cBump, false, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, 1, 1),
  };
  textureSetCache.set(key, set);
  return set;
}

/**
 * Modern glass skyscraper curtain wall + realistic night lit office emissive map.
 * Variants 0..3 give distinct architectural curtain walls across CBD, Zhongguancun, Wangjing & Financial Street.
 */
export function createSkyscraperTextures(variant = 0): PBRTextureSet {
  const v = ((variant % 4) + 4) % 4;
  const key = `skyscraper:${v}`;
  const cached = textureSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cEmis, eCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);

  const rand = mulberry32(4100 + v * 317);

  const styles = [
    // 0: Sunlit Beijing CBD cerulean-silver architectural glass
    { glassA: '#6289ad', glassB: '#9ec4e6', mullion: '#516375', spandrel: '#758fa8', accent: '#7bc6ff' },
    // 1: Sunlit champagne-limestone luxury corporate tower
    { glassA: '#8b8373', glassB: '#c9bfa8', mullion: '#6e6659', spandrel: '#a99e8b', accent: '#f2c374' },
    // 2: Contemporary steel-blue & bright aluminum tech skyscraper
    { glassA: '#547892', glassB: '#89b3cf', mullion: '#4c5f70', spandrel: '#7c94a8', accent: '#62d4f0' },
    // 3: Prestigious Financial Street sunlit granite & sky-reflective glass
    { glassA: '#708496', glassB: '#a9c0d4', mullion: '#a8a298', spandrel: '#cbc5ba', accent: '#f5ce8a' },
  ];
  const st = styles[v];

  ctx.fillStyle = st.mullion;
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#525252';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#b0b0b0';
  bCtx.fillRect(0, 0, w, h);

  const floors = 16;
  const bays = 12;
  const fh = h / floors;
  const bw = w / bays;

  for (let f = 0; f < floors; f++) {
    const fy = f * fh;
    const isMechFloor = f === 0 || f === 8;
    const floorLitProb = isMechFloor ? 0.06 : 0.24 + rand() * 0.28;

    // Horizontal spandrel slab
    ctx.fillStyle = st.spandrel;
    ctx.fillRect(0, fy, w, fh * 0.28);
    rCtx.fillStyle = '#9e9e9e';
    rCtx.fillRect(0, fy, w, fh * 0.28);
    bCtx.fillStyle = '#e0e0e0';
    bCtx.fillRect(0, fy, w, fh * 0.26);

    for (let b = 0; b < bays; b++) {
      const bx = b * bw;
      const wx = bx + 2;
      const wy = fy + fh * 0.28;
      const ww = bw - 4;
      const wh = fh * 0.68;

      // Crisp sky-reflecting glass gradient per pane
      const paneGrad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      const tintShift = (rand() - 0.5) * 24;
      paneGrad.addColorStop(0, st.glassB);
      paneGrad.addColorStop(1, st.glassA);
      ctx.fillStyle = paneGrad;
      ctx.fillRect(wx, wy, ww, wh);

      if (tintShift > 0) {
        ctx.fillStyle = `rgba(235, 246, 255, ${tintShift / 145})`;
        ctx.fillRect(wx, wy, ww, wh * 0.58);
      }

      // Specular glass smoothness & recessed pane bump
      rCtx.fillStyle = '#323232';
      rCtx.fillRect(wx, wy, ww, wh);
      bCtx.fillStyle = '#484848';
      bCtx.fillRect(wx, wy, ww, wh);

      // Refined architectural night office rhythm (~38–44% lit, zero white blowout)
      const lit = rand() < floorLitProb;
      if (lit) {
        const tempPick = rand();
        let colorStr = '#ebb666'; // warm refined office tungsten
        if (tempPick < 0.30) colorStr = '#9bd0f5'; // sleek cool white/sky LED
        else if (tempPick < 0.52) colorStr = '#f5d292'; // warm ivory office light
        else if (tempPick > 0.92) colorStr = st.accent; // subtle architectural highlight

        const brightness = 0.38 + rand() * 0.42;
        eCtx.globalAlpha = brightness;
        eCtx.fillStyle = colorStr;
        eCtx.fillRect(wx + 1.5, wy + 1.5, ww - 3, wh - 3);

        // Subtle interior ceiling fixture band
        eCtx.fillStyle = 'rgba(255,248,232,0.22)';
        eCtx.fillRect(wx + 1.5, wy + 1.5, ww - 3, Math.max(2, wh * 0.2));
        eCtx.globalAlpha = 1.0;
      }
    }

    // Subtle slender architectural crown accent on top floor (refined, never blown out)
    if (f === 0) {
      eCtx.fillStyle = st.accent;
      eCtx.globalAlpha = 0.48;
      eCtx.fillRect(0, fy + 2, w, 2.5);
      eCtx.globalAlpha = 1.0;
    }
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(cMap, true, 1, 1),
    emissiveMap: finalizeTexture(cEmis, true, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, 1, 1),
    bumpMap: finalizeTexture(cBump, false, 1, 1),
  };
  textureSetCache.set(key, set);
  return set;
}

/**
 * Beijing high-rise residential & mixed-use urban facade textures (variants 0..3)
 * with warm glowing apartment windows at night.
 */
export function createResidentialTextures(variant = 0): PBRTextureSet {
  const v = ((variant % 4) + 4) % 4;
  const key = `residential:${v}`;
  const cached = textureSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cEmis, eCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);

  const rand = mulberry32(7200 + v * 521);

  const palettes = [
    // 0: Classic Beijing sunlit warm travertine cream residential tower
    { wall: '#e2d7c5', trim: '#c2b49e', window: '#586d82' },
    // 1: Modern crisp sunlit off-white & cool slate apartment slab
    { wall: '#e4e9ef', trim: '#b4bec9', window: '#52687e' },
    // 2: Warm sunlit sandstone-terracotta brick high-rise
    { wall: '#d5b29a', trim: '#af8b74', window: '#576270' },
    // 3: Contemporary bright dove-grey residential compound
    { wall: '#cad1da', trim: '#9fa8b4', window: '#4f6275' },
  ];
  const pal = palettes[v];

  ctx.fillStyle = pal.wall;
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#a0a0a0';
  bCtx.fillRect(0, 0, w, h);

  const floors = 14;
  const cols = 8;
  const fh = h / floors;
  const cw = w / cols;

  for (let f = 0; f < floors; f++) {
    const fy = f * fh;
    // Horizontal concrete slab line
    ctx.fillStyle = pal.trim;
    ctx.fillRect(0, fy, w, 4);
    bCtx.fillStyle = '#d4d4d4';
    bCtx.fillRect(0, fy, w, 5);

    for (let c = 0; c < cols; c++) {
      const cx = c * cw;
      const isBalcony = c % 2 === 1;
      const padX = isBalcony ? 6 : 10;
      const wx = cx + padX;
      const wy = fy + fh * 0.22;
      const ww = cw - padX * 2;
      const wh = fh * 0.62;

      // Window frame & sky-reflective glass
      ctx.fillStyle = '#6b727d';
      ctx.fillRect(wx - 1.5, wy - 1.5, ww + 3, wh + 3);
      ctx.fillStyle = pal.window;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = 'rgba(220, 238, 255, 0.22)';
      ctx.fillRect(wx, wy, ww, wh * 0.42);

      // Balcony railing band
      if (isBalcony) {
        ctx.fillStyle = pal.trim;
        ctx.fillRect(wx - 2, wy + wh * 0.62, ww + 4, wh * 0.38);
      }

      rCtx.fillStyle = '#484848';
      rCtx.fillRect(wx, wy, ww, wh);
      bCtx.fillStyle = '#3a3a3a';
      bCtx.fillRect(wx, wy, ww, wh);

      // Warm cozy apartment lights (~28% lit, refined glow)
      if (rand() < 0.28) {
        const pick = rand();
        const col =
          pick < 0.58
            ? '#efb562'
            : pick < 0.84
              ? '#f7d496'
              : '#b8d4f2';
        eCtx.globalAlpha = 0.36 + rand() * 0.42;
        eCtx.fillStyle = col;
        const litH = isBalcony ? wh * 0.6 : wh - 2;
        eCtx.fillRect(wx + 1, wy + 1, ww - 2, litH);
        eCtx.globalAlpha = 1.0;
      }
    }
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(cMap, true, 1, 1),
    emissiveMap: finalizeTexture(cEmis, true, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, 1, 1),
    bumpMap: finalizeTexture(cBump, false, 1, 1),
  };
  textureSetCache.set(key, set);
  return set;
}

/**
 * Ming Dynasty Great Wall weathered granite ashlar stone blocks + deep bump map.
 */
export function createGreatWallStoneTexture(): PBRTextureSet {
  const key = 'great-wall-stone';
  const cached = textureSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);
  const rand = mulberry32(1570);

  // Dark lime-mortar background
  ctx.fillStyle = '#4e4a44';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#1c1c1c';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, w, h);

  const rows = 14;
  const rowH = h / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    let x = -(rand() * 40);
    while (x < w) {
      const bw = 42 + rand() * 54;
      // Weathered grey-ochre granite stone tones
      const base = 112 + Math.floor((rand() - 0.5) * 44);
      const warm = Math.floor((rand() - 0.3) * 18);
      const cr = Math.min(220, Math.max(60, base + warm));
      const cg = Math.min(215, Math.max(58, base + Math.floor(warm * 0.6)));
      const cb = Math.min(205, Math.max(54, base - Math.floor(warm * 0.4)));

      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(x + 2, y + 2, bw - 4, rowH - 4);

      // Chiseled stone face highlight & shadow bevel
      ctx.fillStyle = 'rgba(255,250,235,0.14)';
      ctx.fillRect(x + 2, y + 2, bw - 4, 3);
      ctx.fillStyle = 'rgba(20,18,15,0.22)';
      ctx.fillRect(x + 2, y + rowH - 5, bw - 4, 3);

      // Subtle lichen / dust speckles
      for (let s = 0; s < 5; s++) {
        ctx.fillStyle =
          rand() > 0.7
            ? 'rgba(92, 102, 74, 0.18)'
            : `rgba(40, 36, 32, ${0.08 + rand() * 0.14})`;
        ctx.fillRect(x + 4 + rand() * (bw - 10), y + 4 + rand() * (rowH - 10), 4 + rand() * 8, 3 + rand() * 5);
      }

      const bVal = 155 + Math.floor((rand() - 0.5) * 65);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(x + 3, y + 3, bw - 6, rowH - 6);

      x += bw;
    }
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(cMap, true, 1, 1),
    bumpMap: finalizeTexture(cBump, false, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, 1, 1),
  };
  textureSetCache.set(key, set);
  return set;
}

/**
 * Multi-lane Beijing Ring Road & Expressway asphalt texture with crisp lane markings.
 * U runs across road width, V runs along road length.
 */
export function createRoadTexture(lanes = 6): PBRTextureSet {
  const clampedLanes = Math.max(2, Math.min(10, Math.round(lanes / 2) * 2));
  const key = `road:${clampedLanes}`;
  const cached = textureSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);
  const rand = mulberry32(9100 + clampedLanes);

  // Dark weathered asphalt base
  ctx.fillStyle = '#252830';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#c2c2c2';
  rCtx.fillRect(0, 0, w, h);

  // Fine asphalt mineral grain
  for (let i = 0; i < 4000; i++) {
    const gx = rand() * w;
    const gy = rand() * h;
    const v = 26 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(gx, gy, 2, 2);

    const bv = 95 + Math.floor(rand() * 65);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(gx, gy, 2, 2);
  }

  const margin = 26;
  const roadW = w - margin * 2;
  const laneW = roadW / clampedLanes;

  // Subtle tire-wear polishing tracks along each lane
  for (let l = 0; l < clampedLanes; l++) {
    const lx = margin + l * laneW;
    ctx.fillStyle = 'rgba(12, 14, 18, 0.25)';
    ctx.fillRect(lx + laneW * 0.22, 0, laneW * 0.16, h);
    ctx.fillRect(lx + laneW * 0.62, 0, laneW * 0.16, h);
    rCtx.fillStyle = '#929292';
    rCtx.fillRect(lx + laneW * 0.22, 0, laneW * 0.16, h);
    rCtx.fillRect(lx + laneW * 0.62, 0, laneW * 0.16, h);
  }

  // Outer solid white shoulder lines
  ctx.fillStyle = '#dfe5ec';
  ctx.fillRect(margin - 4, 0, 5, h);
  ctx.fillRect(w - margin - 1, 0, 5, h);

  // Double amber-yellow center median divider
  const mid = w * 0.5;
  ctx.fillStyle = '#e5a928';
  ctx.fillRect(mid - 6, 0, 4, h);
  ctx.fillRect(mid + 2, 0, 4, h);

  // Dashed crisp white lane dividers
  ctx.fillStyle = 'rgba(232, 238, 245, 0.88)';
  const halfLanes = clampedLanes / 2;
  for (let l = 1; l < clampedLanes; l++) {
    if (l === halfLanes) continue;
    const lx = margin + l * laneW;
    for (let y = 16; y < h; y += 64) {
      ctx.fillRect(lx - 2, y, 4, 30);
    }
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(cMap, true, 1, 1),
    bumpMap: finalizeTexture(cBump, false, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, 1, 1),
  };
  textureSetCache.set(key, set);
  return set;
}

/**
 * Authentic Old Beijing Hutong & Siheyuan grey brick wall (青砖胡同墙).
 */
export function createHutongWallTexture(): PBRTextureSet {
  const key = 'hutong-wall';
  const cached = textureSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);
  const rand = mulberry32(1644);

  ctx.fillStyle = '#4c5057';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, w, h);

  const rows = 24;
  const cols = 10;
  const rh = h / rows;
  const cw = w / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const shift = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + shift;
      const tone = 104 + Math.floor((rand() - 0.5) * 32);
      ctx.fillStyle = `rgb(${tone},${tone + 2},${tone + 5})`;
      ctx.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);

      const bv = 145 + Math.floor((rand() - 0.5) * 45);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
    }
  }

  // Subtle dark grey roof shadow band at top & damp plinth near base
  const topShadow = ctx.createLinearGradient(0, 0, 0, 56);
  topShadow.addColorStop(0, 'rgba(18, 20, 24, 0.52)');
  topShadow.addColorStop(1, 'rgba(18, 20, 24, 0)');
  ctx.fillStyle = topShadow;
  ctx.fillRect(0, 0, w, 56);

  const set: PBRTextureSet = {
    map: finalizeTexture(cMap, true, 1, 1),
    bumpMap: finalizeTexture(cBump, false, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, 1, 1),
  };
  textureSetCache.set(key, set);
  return set;
}

/**
 * Warm ceremonial granite flagstone paving for Tiananmen Square, Forbidden City courtyards & Olympic Plaza.
 */
export function createPlazaStoneTexture(): PBRTextureSet {
  const key = 'plaza-stone';
  const cached = textureSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);
  const rand = mulberry32(1949);

  ctx.fillStyle = '#aba294';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, w, h);

  const grid = 8;
  const step = w / grid;
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const shade = 192 + Math.floor((rand() - 0.5) * 22);
      ctx.fillStyle = `rgb(${shade},${shade - 6},${shade - 15})`;
      ctx.fillRect(c * step + 2, r * step + 2, step - 4, step - 4);

      const bv = 165 + Math.floor((rand() - 0.5) * 35);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(c * step + 2, r * step + 2, step - 4, step - 4);
    }
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(cMap, true, 1, 1),
    bumpMap: finalizeTexture(cBump, false, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, 1, 1),
  };
  textureSetCache.set(key, set);
  return set;
}

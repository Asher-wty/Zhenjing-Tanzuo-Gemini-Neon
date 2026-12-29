import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createCrimsonWallTexture,
  createGlazedRoofTexture,
  createGreatWallStoneTexture,
  createHutongWallTexture,
  createPlazaStoneTexture,
  createWhiteMarbleTexture,
} from '../../core/textures';
import type { Season } from '../../core/types';

export type RoofColor = 'gold' | 'blue' | 'green' | 'grey';

/**
 * Shared reactive controller for all Imperial Beijing landmarks:
 * manages night architectural floodlights, glowing lanterns, animated elements,
 * winter snow dusting (world-normal shader), and seasonal foliage tinting.
 */
export interface ImperialSharedUniforms {
  uImperialSnow: { value: number };
  uImperialNight: { value: number };
}

export interface AnimatedEmissiveEntry {
  material: THREE.MeshStandardMaterial;
  dayIntensity: number;
  nightIntensity: number;
}

export interface ImperialContext {
  uniforms: ImperialSharedUniforms;
  materials: ImperialMaterialLibrary;
  emissiveMaterials: AnimatedEmissiveEntry[];
  updateHooks: Array<(elapsed: number, nightFactor: number) => void>;
  seasonHooks: Array<(season: Season) => void>;
  treeGroups: THREE.Group[];
  disposables: Array<{ dispose: () => void }>;
  registerEmissive(
    material: THREE.MeshStandardMaterial,
    dayIntensity: number,
    nightIntensity: number
  ): void;
  registerUpdate(fn: (elapsed: number, nightFactor: number) => void): void;
  registerSeason(fn: (season: Season) => void): void;
}

export interface ImperialMaterialLibrary {
  roofGold: THREE.MeshStandardMaterial;
  roofBlue: THREE.MeshStandardMaterial;
  roofGreen: THREE.MeshStandardMaterial;
  roofGrey: THREE.MeshStandardMaterial;
  crimsonWall: THREE.MeshStandardMaterial;
  crimsonColumn: THREE.MeshStandardMaterial;
  crimsonDark: THREE.MeshStandardMaterial;
  whiteMarble: THREE.MeshStandardMaterial;
  carvedMarble: THREE.MeshStandardMaterial;
  graniteGrey: THREE.MeshStandardMaterial;
  graniteWarm: THREE.MeshStandardMaterial;
  cityBrick: THREE.MeshStandardMaterial;
  darkVoid: THREE.MeshStandardMaterial;
  goldOrnament: THREE.MeshStandardMaterial;
  bronzePatina: THREE.MeshStandardMaterial;
  dougongFrieze: THREE.MeshStandardMaterial;
  palaceWindow: THREE.MeshStandardMaterial;
  lanternRed: THREE.MeshStandardMaterial;
  uplightWarm: THREE.MeshStandardMaterial;
  magnoliaGlobe: THREE.MeshStandardMaterial;
  flagRed: THREE.MeshStandardMaterial;
  roofOf(color: RoofColor): THREE.MeshStandardMaterial;
}

/**
 * Injects zero-z-fighting world-normal snow accumulation & warm night architectural
 * floodlighting directly into standard PBR materials while preserving instancing support.
 */
export function patchImperialMaterial(
  mat: THREE.MeshStandardMaterial,
  shared: ImperialSharedUniforms,
  options: {
    snowScale?: number;
    nightColor?: number;
    nightStrength?: number;
  } = {}
): THREE.MeshStandardMaterial {
  const snowScale = options.snowScale ?? 1.0;
  const nightColor = new THREE.Color(options.nightColor ?? 0xffb347);
  const nightStrength = options.nightStrength ?? 0.22;

  mat.customProgramCacheKey = () => 'imperial-pbr-snow-night-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uImperialSnow = shared.uImperialSnow;
    shader.uniforms.uImperialNight = shared.uImperialNight;
    shader.uniforms.uImperialSnowScale = { value: snowScale };
    shader.uniforms.uImperialNightColor = { value: nightColor };
    shader.uniforms.uImperialNightStrength = { value: nightStrength };

    shader.vertexShader =
      `varying vec3 vImperialWorldNormal;\n` +
      shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec3 impNorm = objectNormal;
        #ifdef USE_INSTANCING
          impNorm = mat3(instanceMatrix) * impNorm;
        #endif
        vImperialWorldNormal = normalize(mat3(modelMatrix) * impNorm);`
      );

    shader.fragmentShader =
      `varying vec3 vImperialWorldNormal;
      uniform float uImperialSnow;
      uniform float uImperialNight;
      uniform float uImperialSnowScale;
      uniform vec3 uImperialNightColor;
      uniform float uImperialNightStrength;\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float impSnowMask = smoothstep(0.36, 0.78, vImperialWorldNormal.y) * uImperialSnow * uImperialSnowScale;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.99), clamp(impSnowMask * 0.92, 0.0, 0.94));`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.42, clamp(impSnowMask * 0.72, 0.0, 0.72));`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float impNightWeight = 0.42 + 0.58 * (1.0 - abs(vImperialWorldNormal.y) * 0.55);
          totalEmissiveRadiance += uImperialNightColor * (uImperialNightStrength * uImperialNight * impNightWeight);`
        );
  };
  return mat;
}

/** Procedural ornate turquoise, cobalt & gilded imperial Dougong / architrave frieze texture */
function createDougongFriezeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  // Deep lapis-cobalt & malachite-green painted architrave bands (和玺彩画)
  ctx.fillStyle = '#123e54';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#15604e';
  ctx.fillRect(0, 44, 512, 46);
  ctx.fillStyle = '#182b4d';
  ctx.fillRect(0, 90, 512, 38);

  // Rhythmic carved dougong bracket clusters
  const count = 16;
  const step = 512 / count;
  for (let i = 0; i < count; i++) {
    const x = i * step;
    // Upper bracket cap
    ctx.fillStyle = '#1b8a6b';
    ctx.fillRect(x + 4, 8, step - 8, 22);
    ctx.fillStyle = '#e5b94c';
    ctx.fillRect(x + 2, 28, step - 4, 5);
    // Bracket shadow pocket
    ctx.fillStyle = '#091824';
    ctx.fillRect(x + 9, 34, step - 18, 12);
    // Golden dragon medallion motif on frieze
    ctx.fillStyle = '#deb042';
    ctx.beginPath();
    ctx.arc(x + step * 0.5, 66, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6b2019';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Lower gilded molding lines
    ctx.fillStyle = '#f2cc6b';
    ctx.fillRect(0, 88, 512, 4);
    ctx.fillRect(0, 118, 512, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural palace lattice doors & warm interior windows (隔扇门) */
function createPalaceWindowTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const cMap = document.createElement('canvas');
  cMap.width = 256;
  cMap.height = 256;
  const ctx = cMap.getContext('2d')!;

  const cEm = document.createElement('canvas');
  cEm.width = 256;
  cEm.height = 256;
  const eCtx = cEm.getContext('2d')!;

  // Crimson wooden door surround
  ctx.fillStyle = '#6f1815';
  ctx.fillRect(0, 0, 256, 256);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 256);

  // 4 tall lattice door bays
  const bays = 4;
  const bw = 256 / bays;
  for (let i = 0; i < bays; i++) {
    const x = i * bw;
    // Lower crimson panel with golden trim
    ctx.fillStyle = '#821c18';
    ctx.fillRect(x + 6, 152, bw - 12, 92);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x + 9, 156, bw - 18, 84);

    // Upper translucent warm mulberry-paper lattice window
    ctx.fillStyle = '#cfa972';
    ctx.fillRect(x + 7, 16, bw - 14, 126);
    eCtx.fillStyle = '#ffbe58';
    eCtx.fillRect(x + 9, 18, bw - 18, 122);

    // Traditional wooden mullions (菱花格心)
    ctx.strokeStyle = '#6b1815';
    ctx.lineWidth = 3;
    eCtx.strokeStyle = '#180604';
    eCtx.lineWidth = 3;
    for (let y = 32; y < 140; y += 22) {
      ctx.beginPath();
      ctx.moveTo(x + 7, y);
      ctx.lineTo(x + bw - 7, y);
      ctx.stroke();
      eCtx.beginPath();
      eCtx.moveTo(x + 7, y);
      eCtx.lineTo(x + bw - 7, y);
      eCtx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x + bw * 0.5, 16);
    ctx.lineTo(x + bw * 0.5, 142);
    ctx.stroke();
    eCtx.beginPath();
    eCtx.moveTo(x + bw * 0.5, 16);
    eCtx.lineTo(x + bw * 0.5, 142);
    eCtx.stroke();
  }

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.needsUpdate = true;

  return { map, emissiveMap };
}

export function createImperialContext(): ImperialContext {
  const uniforms: ImperialSharedUniforms = {
    uImperialSnow: { value: 0 },
    uImperialNight: { value: 0 },
  };

  const emissiveMaterials: AnimatedEmissiveEntry[] = [];
  const updateHooks: Array<(elapsed: number, nightFactor: number) => void> = [];
  const seasonHooks: Array<(season: Season) => void> = [];
  const treeGroups: THREE.Group[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const roofGoldTex = createGlazedRoofTexture('gold');
  const roofBlueTex = createGlazedRoofTexture('blue');
  const roofGreenTex = createGlazedRoofTexture('green');
  const roofGreyTex = createGlazedRoofTexture('grey');
  const crimsonTex = createCrimsonWallTexture();
  const marbleTex = createWhiteMarbleTexture();
  const plazaTex = createPlazaStoneTexture();
  const stoneTex = createGreatWallStoneTexture();
  const brickTex = createHutongWallTexture();
  const dougongTex = createDougongFriezeTexture();
  const winTex = createPalaceWindowTextures();

  disposables.push(dougongTex, winTex.map, winTex.emissiveMap);

  const makeRoofMat = (
    tex: ReturnType<typeof createGlazedRoofTexture>,
    nightColor: number,
    nightStrength: number,
    roughness = 0.28,
    metalness = 0.22
  ) => {
    const m = patchImperialMaterial(
      new THREE.MeshStandardMaterial({
        map: tex.map,
        bumpMap: tex.bumpMap,
        bumpScale: 0.45,
        roughnessMap: tex.roughnessMap,
        roughness,
        metalness,
      }),
      uniforms,
      { snowScale: 1.05, nightColor, nightStrength }
    );
    disposables.push(m);
    return m;
  };

  const roofGold = makeRoofMat(roofGoldTex, 0xffaa33, 0.42, 0.24, 0.3);
  const roofBlue = makeRoofMat(roofBlueTex, 0x3b86ff, 0.48, 0.24, 0.26);
  const roofGreen = makeRoofMat(roofGreenTex, 0x3cc78a, 0.32, 0.28, 0.22);
  const roofGrey = makeRoofMat(roofGreyTex, 0xffb35c, 0.2, 0.62, 0.08);

  const crimsonWall = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      map: crimsonTex.map,
      bumpMap: crimsonTex.bumpMap,
      bumpScale: 0.25,
      roughnessMap: crimsonTex.roughnessMap,
      roughness: 0.78,
      metalness: 0.04,
    }),
    uniforms,
    { snowScale: 0.42, nightColor: 0xff7b38, nightStrength: 0.26 }
  );

  const crimsonColumn = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x991e1a,
      roughness: 0.42,
      metalness: 0.08,
    }),
    uniforms,
    { snowScale: 0.15, nightColor: 0xff8c42, nightStrength: 0.24 }
  );

  const crimsonDark = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x6b1412,
      roughness: 0.65,
      metalness: 0.05,
    }),
    uniforms,
    { snowScale: 0.2, nightColor: 0xff7733, nightStrength: 0.16 }
  );

  const whiteMarble = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      map: marbleTex.map,
      bumpMap: marbleTex.bumpMap,
      bumpScale: 0.22,
      roughnessMap: marbleTex.roughnessMap,
      roughness: 0.48,
      metalness: 0.06,
    }),
    uniforms,
    { snowScale: 0.92, nightColor: 0xffe0ad, nightStrength: 0.29 }
  );

  const carvedMarble = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xf1ece2,
      bumpMap: marbleTex.bumpMap,
      bumpScale: 0.18,
      roughness: 0.44,
      metalness: 0.06,
    }),
    uniforms,
    { snowScale: 0.85, nightColor: 0xffe4b8, nightStrength: 0.3 }
  );

  const graniteGrey = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      map: stoneTex.map,
      bumpMap: stoneTex.bumpMap,
      bumpScale: 0.32,
      roughness: 0.82,
      metalness: 0.05,
    }),
    uniforms,
    { snowScale: 0.85, nightColor: 0xffc985, nightStrength: 0.19 }
  );

  const graniteWarm = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      map: plazaTex.map,
      bumpMap: plazaTex.bumpMap,
      bumpScale: 0.2,
      color: 0xe6dccb,
      roughness: 0.68,
      metalness: 0.05,
    }),
    uniforms,
    { snowScale: 0.82, nightColor: 0xffd599, nightStrength: 0.26 }
  );

  const cityBrick = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      map: brickTex.map,
      bumpMap: brickTex.bumpMap,
      bumpScale: 0.35,
      roughness: 0.86,
      metalness: 0.04,
    }),
    uniforms,
    { snowScale: 0.55, nightColor: 0xffb86c, nightStrength: 0.19 }
  );

  const darkVoid = new THREE.MeshStandardMaterial({
    color: 0x161110,
    roughness: 0.95,
    metalness: 0.0,
  });

  const goldOrnament = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xf2c144,
      roughness: 0.24,
      metalness: 0.82,
    }),
    uniforms,
    { snowScale: 0.25, nightColor: 0xffc845, nightStrength: 0.54 }
  );

  const bronzePatina = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x735b32,
      roughness: 0.38,
      metalness: 0.72,
    }),
    uniforms,
    { snowScale: 0.3, nightColor: 0xffc259, nightStrength: 0.24 }
  );

  const dougongFrieze = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      map: dougongTex,
      roughness: 0.48,
      metalness: 0.18,
    }),
    uniforms,
    { snowScale: 0.05, nightColor: 0xffb84d, nightStrength: 0.48 }
  );

  const palaceWindow = new THREE.MeshStandardMaterial({
    map: winTex.map,
    emissive: new THREE.Color(0xffb44c),
    emissiveMap: winTex.emissiveMap,
    emissiveIntensity: 0.08,
    roughness: 0.55,
    metalness: 0.08,
  });

  const lanternRed = new THREE.MeshStandardMaterial({
    color: 0xd91e18,
    emissive: new THREE.Color(0xff3b18),
    emissiveIntensity: 0.25,
    roughness: 0.35,
    metalness: 0.05,
  });

  const uplightWarm = new THREE.MeshStandardMaterial({
    color: 0xffd68a,
    emissive: new THREE.Color(0xffb740),
    emissiveIntensity: 0.0,
    roughness: 0.3,
  });

  const magnoliaGlobe = new THREE.MeshStandardMaterial({
    color: 0xfaf6ec,
    emissive: new THREE.Color(0xffe7b8),
    emissiveIntensity: 0.08,
    roughness: 0.22,
  });

  const flagRed = new THREE.MeshStandardMaterial({
    color: 0xdc1e1e,
    emissive: new THREE.Color(0x991010),
    emissiveIntensity: 0.08,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });

  disposables.push(
    crimsonWall,
    crimsonColumn,
    crimsonDark,
    whiteMarble,
    carvedMarble,
    graniteGrey,
    graniteWarm,
    cityBrick,
    darkVoid,
    goldOrnament,
    bronzePatina,
    dougongFrieze,
    palaceWindow,
    lanternRed,
    uplightWarm,
    magnoliaGlobe,
    flagRed
  );

  const materials: ImperialMaterialLibrary = {
    roofGold,
    roofBlue,
    roofGreen,
    roofGrey,
    crimsonWall,
    crimsonColumn,
    crimsonDark,
    whiteMarble,
    carvedMarble,
    graniteGrey,
    graniteWarm,
    cityBrick,
    darkVoid,
    goldOrnament,
    bronzePatina,
    dougongFrieze,
    palaceWindow,
    lanternRed,
    uplightWarm,
    magnoliaGlobe,
    flagRed,
    roofOf(color: RoofColor) {
      switch (color) {
        case 'blue':
          return roofBlue;
        case 'green':
          return roofGreen;
        case 'grey':
          return roofGrey;
        default:
          return roofGold;
      }
    },
  };

  const ctx: ImperialContext = {
    uniforms,
    materials,
    emissiveMaterials,
    updateHooks,
    seasonHooks,
    treeGroups,
    disposables,
    registerEmissive(material, dayIntensity, nightIntensity) {
      material.emissiveIntensity = dayIntensity;
      emissiveMaterials.push({ material, dayIntensity, nightIntensity });
    },
    registerUpdate(fn) {
      updateHooks.push(fn);
    },
    registerSeason(fn) {
      seasonHooks.push(fn);
    },
  };

  // Register core reactive emissives (tuned carefully for UnrealBloomPass!)
  ctx.registerEmissive(palaceWindow, 0.05, 1.18);
  ctx.registerEmissive(lanternRed, 0.22, 1.85);
  ctx.registerEmissive(uplightWarm, 0.0, 1.15);
  ctx.registerEmissive(magnoliaGlobe, 0.05, 1.75);
  ctx.registerEmissive(flagRed, 0.05, 0.45);

  return ctx;
}

// ============================================================================
// PARAMETRIC CHINESE IMPERIAL CURVED ROOFS (庑殿顶 / 歇山顶 / 攒尖顶 / 飞檐)
// ============================================================================

/**
 * Generates a sweeping, concave-curved rectangular imperial hip roof (庑殿顶) or
 * hip-and-gable lower/upper roof with upturned corner flying eaves (飞檐翘角).
 * Base sits at y = 0, ridge at y = height.
 */
export function createCurvedHipRoofGeometry(
  baseW: number,
  baseD: number,
  ridgeW: number,
  ridgeD: number,
  height: number,
  curveDrop = 0.22,
  cornerLift = 0.55,
  rings = 7,
  edgeSegs = 6
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const totalSideSegs = edgeSegs * 4;
  const ringStride = totalSideSegs + 1;

  // Perimeter point helper for a rounded/sharp rectangle at normalized t in [0, 1]
  // along 4 edges (front +Z, right +X, back -Z, left -X)
  for (let r = 0; r <= rings; r++) {
    // v = 0 at eaves (bottom), v = 1 at ridge (top)
    const v = r / rings;
    // Concave traditional Chinese roof curve (举折): steep near ridge, sweeping flat toward eaves
    const curveY = height * Math.pow(v, 1.48) - height * curveDrop * Math.sin(v * Math.PI) * 0.42;

    // Horizontal interpolation flares slightly outward near eaves
    const flare = 1 + 0.06 * Math.pow(1 - v, 2.2);
    const halfW = THREE.MathUtils.lerp(baseW * 0.5, ridgeW * 0.5, v) * flare;
    const halfD = THREE.MathUtils.lerp(baseD * 0.5, ridgeD * 0.5, v) * flare;

    for (let s = 0; s <= totalSideSegs; s++) {
      const sideIdx = Math.min(3, Math.floor(s / edgeSegs));
      const localT = (s - sideIdx * edgeSegs) / edgeSegs;
      const signed = localT * 2 - 1; // -1 to +1 along this edge

      let x = 0;
      let z = 0;
      if (sideIdx === 0) {
        x = signed * halfW;
        z = halfD;
      } else if (sideIdx === 1) {
        x = halfW;
        z = -signed * halfD;
      } else if (sideIdx === 2) {
        x = -signed * halfW;
        z = -halfD;
      } else {
        x = -halfW;
        z = signed * halfD;
      }

      // Upturned flying eaves (飞檐) peak sharply right at the 4 corners near v = 0!
      const cornerProximity = Math.pow(Math.abs(signed), 3.2);
      const eaveWeight = Math.pow(1 - v, 2.4);
      const liftY = cornerLift * cornerProximity * eaveWeight;

      // Subtle outward wing extension at corners
      const wingOut = 1 + 0.055 * cornerProximity * eaveWeight;
      positions.push(x * wingOut, curveY + liftY, z * wingOut);

      // Tile UV: U along edge length, V from ridge down to eave
      const edgeLen = sideIdx % 2 === 0 ? baseW : baseD;
      uvs.push(localT * Math.max(1, edgeLen / 5.5), (1 - v) * Math.max(1, height / 3.8));
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < totalSideSegs; s++) {
      const a = r * ringStride + s;
      const b = a + 1;
      const c = (r + 1) * ringStride + s;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  // Cap top ridge if ridgeD > 0.05
  if (ridgeD > 0.05 && ridgeW > 0.05) {
    const centerIdx = positions.length / 3;
    positions.push(0, height + 0.04, 0);
    uvs.push(0.5, 0.5);
    const topStart = rings * ringStride;
    for (let s = 0; s < totalSideSegs; s++) {
      indices.push(topStart + s, topStart + s + 1, centerIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved concave polygonal/conical imperial pavilion roof (攒尖顶)
 * for square (sides=4), octagonal (sides=8), or circular Temple of Heaven (sides=28) roofs.
 */
export function createCurvedConicalRoofGeometry(
  bottomRadius: number,
  topRadius: number,
  height: number,
  sides = 8,
  cornerLift = 0.45,
  rings = 8,
  subSegsPerSide = 2
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const isSmoothCircle = sides >= 16;
  const sub = isSmoothCircle ? 1 : subSegsPerSide;
  const totalSegs = sides * sub;
  const stride = totalSegs + 1;

  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    const curveY = height * Math.pow(v, 1.52) - height * 0.14 * Math.sin(v * Math.PI);
    const rad = THREE.MathUtils.lerp(bottomRadius, topRadius, v) * (1 + 0.05 * Math.pow(1 - v, 2.2));

    for (let s = 0; s <= totalSegs; s++) {
      const sideIdx = Math.floor(s / sub) % sides;
      const frac = (s % sub) / sub;
      const a0 = (sideIdx / sides) * Math.PI * 2 + Math.PI / sides;
      const a1 = ((sideIdx + 1) / sides) * Math.PI * 2 + Math.PI / sides;

      let x: number;
      let z: number;
      let cornerProximity = 0;

      if (isSmoothCircle) {
        const ang = (s / totalSegs) * Math.PI * 2;
        x = Math.cos(ang) * rad;
        z = Math.sin(ang) * rad;
        cornerProximity = 0.25; // gentle uniform upturned Chinese circular eave lip
      } else {
        const x0 = Math.cos(a0) * rad;
        const z0 = Math.sin(a0) * rad;
        const x1 = Math.cos(a1) * rad;
        const z1 = Math.sin(a1) * rad;
        x = THREE.MathUtils.lerp(x0, x1, frac);
        z = THREE.MathUtils.lerp(z0, z1, frac);
        cornerProximity = Math.pow(Math.abs(frac * 2 - 1), 2.5);
      }

      const eaveWeight = Math.pow(1 - v, 2.4);
      const lift = cornerLift * cornerProximity * eaveWeight;
      const wing = 1 + (isSmoothCircle ? 0.02 : 0.06) * cornerProximity * eaveWeight;
      positions.push(x * wing, curveY + lift, z * wing);
      uvs.push((s / totalSegs) * Math.max(4, (2 * Math.PI * bottomRadius) / 5.0), (1 - v) * Math.max(1, height / 3.4));
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < totalSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Adds a gleaming imperial golden finial (宝顶) atop conical or pyramidal pavilion roofs.
 */
export function createRoofFinial(ctx: ImperialContext, scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45 * scale, 0.72 * scale, 0.45 * scale, 12),
    ctx.materials.goldOrnament
  );
  base.position.y = 0.22 * scale;
  g.add(base);

  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.48 * scale, 12, 10),
    ctx.materials.goldOrnament
  );
  orb.position.y = 0.78 * scale;
  g.add(orb);

  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(0.24 * scale, 1.15 * scale, 10),
    ctx.materials.goldOrnament
  );
  spire.position.y = 1.62 * scale;
  g.add(spire);
  return g;
}

/**
 * Adds main ridge beam (正脊) + upturned dragon-tail Chiwen finials (大吻 / 鸱吻) to a roof.
 */
export function addRoofRidgeOrnaments(
  parent: THREE.Group,
  ctx: ImperialContext,
  ridgeW: number,
  ridgeY: number,
  roofColor: RoofColor = 'gold',
  scale = 1.0
): void {
  const ridgeMat = roofColor === 'gold' ? ctx.materials.goldOrnament : ctx.materials.roofOf(roofColor);
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(1.2, ridgeW + 0.5), 0.55 * scale, 0.55 * scale),
    ridgeMat
  );
  beam.position.y = ridgeY + 0.2 * scale;
  beam.castShadow = true;
  parent.add(beam);

  // Twin upturned Chiwen dragon-tail finials at both ends of the main ridge
  for (const side of [-1, 1]) {
    const chiwen = new THREE.Mesh(
      new THREE.BoxGeometry(0.65 * scale, 1.35 * scale, 0.6 * scale),
      ctx.materials.goldOrnament
    );
    chiwen.position.set(side * (ridgeW * 0.5 + 0.12), ridgeY + 0.65 * scale, 0);
    chiwen.rotation.z = -side * 0.22;
    parent.add(chiwen);
  }
}

/**
 * Builds a complete museum-grade Chinese imperial roof:
 * - 'wudian' (庑殿顶 — highest-rank imperial hip roof)
 * - 'xieshan' (歇山顶 — classic hip-and-gable roof with recessed ornate gable triangles)
 */
export function createImperialRoof(
  ctx: ImperialContext,
  options: {
    width: number;
    depth: number;
    height: number;
    style: 'wudian' | 'xieshan';
    color?: RoofColor;
    doubleEave?: boolean;
    greenTrim?: boolean;
    ridgeScale?: number;
  }
): THREE.Group {
  const {
    width,
    depth,
    height,
    style,
    color = 'gold',
    doubleEave = false,
    greenTrim = false,
    ridgeScale = 1.0,
  } = options;
  const g = new THREE.Group();
  const roofMat = ctx.materials.roofOf(color);

  const addEaveTrim = (w: number, d: number, y: number) => {
    if (!greenTrim) return;
    const trimH = 0.36;
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.3, trimH, d + 0.3),
      ctx.materials.roofGreen
    );
    trim.position.y = y + trimH * 0.5;
    g.add(trim);
  };

  if (doubleEave) {
    // Lower sweeping skirt roof (下檐)
    const lowerH = height * 0.38;
    const lowerGeo = createCurvedHipRoofGeometry(
      width + 2.8,
      depth + 2.8,
      width * 0.78,
      depth * 0.76,
      lowerH,
      0.24,
      0.62,
      6,
      5
    );
    ctx.disposables.push(lowerGeo);
    const lowerMesh = new THREE.Mesh(lowerGeo, roofMat);
    lowerMesh.castShadow = true;
    lowerMesh.receiveShadow = true;
    g.add(lowerMesh);
    addEaveTrim(width + 2.6, depth + 2.6, 0.02);

    // Clerestory recessed crimson & dougong neck between lower and upper eaves (平坐层)
    const neckH = Math.max(1.2, height * 0.24);
    const neckW = width * 0.76;
    const neckD = depth * 0.72;
    const neck = new THREE.Mesh(
      new THREE.BoxGeometry(neckW, neckH, neckD),
      ctx.materials.crimsonWall
    );
    neck.position.y = lowerH + neckH * 0.45;
    neck.castShadow = true;
    g.add(neck);

    const upperDougong = new THREE.Mesh(
      new THREE.BoxGeometry(neckW + 0.7, Math.min(1.0, neckH * 0.45), neckD + 0.7),
      ctx.materials.dougongFrieze
    );
    upperDougong.position.y = lowerH + neckH * 0.85;
    g.add(upperDougong);

    // Subtle warm eave uplight bar tucked beneath upper eave
    const uplight = new THREE.Mesh(
      new THREE.BoxGeometry(neckW + 0.4, 0.16, neckD + 0.4),
      ctx.materials.uplightWarm
    );
    uplight.position.y = lowerH + neckH * 0.98;
    g.add(uplight);

    // Upper sweeping crown roof (上檐)
    const upperY = lowerH + neckH * 0.92;
    const upperH = height * 0.62;
    const upperW = neckW + 2.6;
    const upperD = neckD + 2.6;
    const ridgeW = style === 'xieshan' ? upperW * 0.56 : Math.max(1.5, upperW - upperD * 0.68);
    const ridgeD = 0.35;

    const upperGeo = createCurvedHipRoofGeometry(
      upperW,
      upperD,
      ridgeW,
      ridgeD,
      upperH,
      0.24,
      0.68,
      7,
      6
    );
    ctx.disposables.push(upperGeo);
    const upperMesh = new THREE.Mesh(upperGeo, roofMat);
    upperMesh.position.y = upperY;
    upperMesh.castShadow = true;
    upperMesh.receiveShadow = true;
    g.add(upperMesh);
    addEaveTrim(upperW - 0.1, upperD - 0.1, upperY + 0.02);

    if (style === 'xieshan') {
      // Recessed ornate Xieshan gable triangles (山花板) at east & west ends
      const gableW = upperD * 0.44;
      const gableH = upperH * 0.62;
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-gableW * 0.5, 0);
      gableShape.lineTo(gableW * 0.5, 0);
      gableShape.lineTo(0, gableH);
      gableShape.closePath();
      const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
        depth: 0.4,
        bevelEnabled: false,
      });
      ctx.disposables.push(gableGeo);
      for (const side of [-1, 1]) {
        const gm = new THREE.Mesh(gableGeo, ctx.materials.crimsonDark);
        gm.rotation.y = Math.PI * 0.5;
        gm.position.set(side * (ridgeW * 0.5), upperY + upperH * 0.36, 0);
        g.add(gm);
      }
    }

    addRoofRidgeOrnaments(g, ctx, ridgeW, upperY + upperH, color, ridgeScale);
  } else {
    // Single sweeping roof
    const baseW = width + 2.2;
    const baseD = depth + 2.2;
    const ridgeW = style === 'xieshan' ? baseW * 0.56 : Math.max(1.2, baseW - baseD * 0.68);
    const roofGeo = createCurvedHipRoofGeometry(baseW, baseD, ridgeW, 0.3, height, 0.22, 0.55, 6, 5);
    ctx.disposables.push(roofGeo);
    const mesh = new THREE.Mesh(roofGeo, roofMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    addEaveTrim(baseW - 0.1, baseD - 0.1, 0.02);
    addRoofRidgeOrnaments(g, ctx, ridgeW, height, color, ridgeScale * 0.88);
  }

  return g;
}

// ============================================================================
// SUMERU WHITE MARBLE TERRACES (须弥座 / 三台须弥座) & BALUSTRADES
// ============================================================================

/**
 * Builds a perimeter row of white marble balustrade panels and carved Wangzhu posts (汉白玉栏杆).
 */
export function addMarbleBalustradeRect(
  parent: THREE.Group,
  ctx: ImperialContext,
  width: number,
  depth: number,
  baseY: number,
  options: {
    height?: number;
    southGap?: number;
    northGap?: number;
    eastGap?: number;
    westGap?: number;
    postSpacing?: number;
  } = {}
): void {
  const h = options.height ?? 1.05;
  const hw = width * 0.5 - 0.35;
  const hd = depth * 0.5 - 0.35;
  const spacing = options.postSpacing ?? 3.4;

  const railMat = ctx.materials.carvedMarble;

  const addRun = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    gapWidth: number
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) return;
    const angle = Math.atan2(dx, dz);

    const segments: Array<[number, number]> =
      gapWidth > 0.5 && gapWidth < len - 1.5
        ? [
            [0, (len - gapWidth) * 0.5],
            [(len + gapWidth) * 0.5, len],
          ]
        : [[0, len]];

    for (const [s0, s1] of segments) {
      const segLen = s1 - s0;
      if (segLen < 0.5) continue;
      const mid = (s0 + s1) * 0.5;
      const mx = x1 + (dx / len) * mid;
      const mz = z1 + (dz / len) * mid;

      // Carved marble slab panel
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.28, h * 0.72, segLen), railMat);
      panel.position.set(mx, baseY + h * 0.42, mz);
      panel.rotation.y = angle;
      parent.add(panel);

      // Top rail coping
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, segLen + 0.1), railMat);
      cap.position.set(mx, baseY + h * 0.84, mz);
      cap.rotation.y = angle;
      parent.add(cap);

      // Carved Wangzhu finial posts along run
      const count = Math.max(2, Math.round(segLen / spacing) + 1);
      for (let i = 0; i < count; i++) {
        const dAlong = s0 + (segLen * i) / (count - 1);
        const px = x1 + (dx / len) * dAlong;
        const pz = z1 + (dz / len) * dAlong;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, h * 1.12, 0.42), railMat);
        post.position.set(px, baseY + h * 0.56, pz);
        parent.add(post);
      }
    }
  };

  addRun(-hw, hd, hw, hd, options.southGap ?? 0);
  addRun(-hw, -hd, hw, -hd, options.northGap ?? 0);
  addRun(hw, -hd, hw, hd, options.eastGap ?? 0);
  addRun(-hw, -hd, -hw, hd, options.westGap ?? 0);
}

/**
 * Builds a circular marble balustrade (used for Temple of Heaven Qigutan & Circular Mound).
 */
export function addMarbleBalustradeCircle(
  parent: THREE.Group,
  ctx: ImperialContext,
  radius: number,
  baseY: number,
  postCount = 36,
  cardinalGaps = true
): void {
  const h = 1.05;
  const mat = ctx.materials.carvedMarble;
  const gapAngle = cardinalGaps ? Math.min(0.24, 3.6 / radius) : 0;

  // Ring rail segments between cardinal stair openings
  const quarters = cardinalGaps
    ? [
        [gapAngle, Math.PI * 0.5 - gapAngle],
        [Math.PI * 0.5 + gapAngle, Math.PI - gapAngle],
        [Math.PI + gapAngle, Math.PI * 1.5 - gapAngle],
        [Math.PI * 1.5 + gapAngle, Math.PI * 2 - gapAngle],
      ]
    : [[0, Math.PI * 2]];

  for (const [aStart, aEnd] of quarters) {
    const arc = aEnd - aStart;
    if (arc <= 0.05) continue;
    const segs = Math.max(4, Math.round((arc / (Math.PI * 2)) * postCount));
    const segArc = arc / segs;
    for (let i = 0; i < segs; i++) {
      const aMid = aStart + (i + 0.5) * segArc;
      const chord = 2 * radius * Math.sin(segArc * 0.5);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(chord + 0.08, h * 0.78, 0.32), mat);
      panel.position.set(Math.cos(aMid) * radius, baseY + h * 0.42, Math.sin(aMid) * radius);
      panel.rotation.y = -aMid + Math.PI * 0.5;
      parent.add(panel);
    }

    for (let i = 0; i <= segs; i++) {
      const a = aStart + i * segArc;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, h * 1.18, 0.42), mat);
      post.position.set(Math.cos(a) * radius, baseY + h * 0.59, Math.sin(a) * radius);
      post.rotation.y = -a;
      parent.add(post);
    }
  }
}

/**
 * Builds an authentic 1-, 2-, or 3-tier imperial white marble Sumeru Terrace (须弥座)
 * complete with recessed waist moldings, carved balustrades, grand staircases,
 * and an imperial carved dragon ramp (丹陛石).
 */
export function createSumeruTerrace(
  ctx: ImperialContext,
  options: {
    width: number;
    depth: number;
    tiers?: 1 | 2 | 3;
    tierHeight?: number;
    stepInset?: number;
    southStairs?: boolean;
    northStairs?: boolean;
    dragonRamp?: boolean;
    foundationDepth?: number;
  }
): { group: THREE.Group; topY: number } {
  const {
    width,
    depth,
    tiers = 1,
    tierHeight = 1.65,
    stepInset = 3.2,
    southStairs = true,
    northStairs = false,
    dragonRamp = true,
    foundationDepth = 0,
  } = options;

  const g = new THREE.Group();

  // Optional deep stone skirt for hilltop landmarks so they NEVER float on sloped terrain!
  if (foundationDepth > 0.1) {
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(width + 1.4, foundationDepth, depth + 1.4),
      ctx.materials.graniteGrey
    );
    skirt.position.y = -foundationDepth * 0.5 + 0.05;
    skirt.receiveShadow = true;
    g.add(skirt);
  }

  let curY = 0;
  for (let t = 0; t < tiers; t++) {
    const tw = width - t * stepInset * 2;
    const td = depth - t * stepInset * 2;

    // Lower plinth molding
    const basePlinth = new THREE.Mesh(
      new THREE.BoxGeometry(tw + 0.5, tierHeight * 0.24, td + 0.5),
      ctx.materials.whiteMarble
    );
    basePlinth.position.y = curY + tierHeight * 0.12;
    basePlinth.receiveShadow = true;
    g.add(basePlinth);

    // Recessed Sumeru waist (束腰)
    const waist = new THREE.Mesh(
      new THREE.BoxGeometry(tw - 0.35, tierHeight * 0.52, td - 0.35),
      ctx.materials.whiteMarble
    );
    waist.position.y = curY + tierHeight * 0.5;
    waist.castShadow = true;
    waist.receiveShadow = true;
    g.add(waist);

    // Upper cornice deck
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(tw + 0.45, tierHeight * 0.24, td + 0.45),
      ctx.materials.carvedMarble
    );
    deck.position.y = curY + tierHeight * 0.88;
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);

    const stairGap = Math.min(tw * 0.32, 11.5);
    addMarbleBalustradeRect(g, ctx, tw, td, curY + tierHeight, {
      height: 0.98,
      southGap: southStairs ? stairGap : 0,
      northGap: northStairs ? stairGap : 0,
      postSpacing: 3.6,
    });

    curY += tierHeight;
  }

  const totalH = curY;

  const buildStairBlock = (dirZ: 1 | -1) => {
    const stairW = Math.min((width - (tiers - 1) * stepInset * 2) * 0.3, 10.6);
    const runLen = totalH * 1.45 + (tiers - 1) * stepInset * 0.7;
    const topZ = dirZ * ((depth - (tiers - 1) * stepInset * 2) * 0.5);
    const steps = Math.max(4, Math.round(totalH * 2.2));

    for (let i = 0; i < steps; i++) {
      const sh = totalH / steps;
      const sd = runLen * (1 - i / steps);
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(stairW, sh, sd),
        ctx.materials.carvedMarble
      );
      step.position.set(0, sh * (i + 0.5), topZ + dirZ * (sd * 0.5));
      step.receiveShadow = true;
      g.add(step);
    }

    // Sloped white marble balustrade cheeks & central imperial dragon ramp (丹陛石)
    const slopeLen = Math.hypot(runLen, totalH);
    const slopePitch = Math.atan2(totalH, runLen);
    const cheekOffsets = dragonRamp
      ? [-stairW * 0.5, -stairW * 0.16, stairW * 0.16, stairW * 0.5]
      : [-stairW * 0.5, stairW * 0.5];

    for (const ox of cheekOffsets) {
      const cheek = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.95, slopeLen),
        ctx.materials.carvedMarble
      );
      cheek.position.set(ox, totalH * 0.5 + 0.32, topZ + dirZ * (runLen * 0.5));
      cheek.rotation.x = dirZ * slopePitch;
      g.add(cheek);
    }

    if (dragonRamp) {
      // Sculpted golden-cream relief dragon slab down center lane
      const ramp = new THREE.Mesh(
        new THREE.BoxGeometry(stairW * 0.28, 0.26, slopeLen * 0.96),
        ctx.materials.graniteWarm
      );
      ramp.position.set(0, totalH * 0.5 + 0.12, topZ + dirZ * (runLen * 0.5));
      ramp.rotation.x = dirZ * slopePitch;
      g.add(ramp);
    }
  };

  if (southStairs) buildStairBlock(1);
  if (northStairs) buildStairBlock(-1);

  return { group: g, topY: totalH };
}

// ============================================================================
// IMPERIAL PALACE HALL BUILDER (大殿 / 宫阁)
// ============================================================================

export interface ImperialHallOptions {
  width: number;
  depth: number;
  wallHeight: number;
  roofHeight: number;
  roofStyle?: 'wudian' | 'xieshan';
  roofColor?: RoofColor;
  doubleEave?: boolean;
  greenTrim?: boolean;
  bays?: number;
  plinthHeight?: number;
  lanterns?: boolean;
  windows?: boolean;
  foundationDepth?: number;
}

/**
 * Builds a complete, richly articulated Chinese imperial palace hall with
 * marble plinth, crimson colonnade, lattice doors, painted dougong frieze,
 * sweeping curved roof, and optional hanging red palace lanterns.
 */
export function createImperialHall(
  ctx: ImperialContext,
  opts: ImperialHallOptions
): THREE.Group {
  const {
    width,
    depth,
    wallHeight,
    roofHeight,
    roofStyle = 'xieshan',
    roofColor = 'gold',
    doubleEave = false,
    greenTrim = false,
    bays = Math.max(3, Math.round(width / 4.2)),
    plinthHeight = 1.2,
    lanterns = true,
    windows = true,
    foundationDepth = 0,
  } = opts;

  const g = new THREE.Group();

  if (foundationDepth > 0.1) {
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(width + 2.6, foundationDepth, depth + 2.6),
      ctx.materials.graniteGrey
    );
    skirt.position.y = -foundationDepth * 0.5 + 0.05;
    g.add(skirt);
  }

  let baseY = 0;
  if (plinthHeight > 0.05) {
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(width + 2.2, plinthHeight, depth + 2.2),
      ctx.materials.whiteMarble
    );
    plinth.position.y = plinthHeight * 0.5;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);
    baseY = plinthHeight;
  }

  // Recessed inner crimson palace hall core
  const innerW = width - 1.8;
  const innerD = depth - 1.8;
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(innerW, wallHeight, innerD),
    ctx.materials.crimsonWall
  );
  core.position.y = baseY + wallHeight * 0.5;
  core.castShadow = true;
  core.receiveShadow = true;
  g.add(core);

  // Illuminated front & back lattice palace doors (隔扇门)
  if (windows) {
    const winW = innerW * 0.78;
    const winH = wallHeight * 0.68;
    for (const side of [-1, 1]) {
      const winPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(winW, winH),
        ctx.materials.palaceWindow
      );
      winPanel.position.set(0, baseY + winH * 0.52, side * (innerD * 0.5 + 0.04));
      if (side < 0) winPanel.rotation.y = Math.PI;
      g.add(winPanel);
    }
  }

  // Perimeter vermilion colonnade (朱红明柱)
  const colRadius = Math.max(0.24, Math.min(0.46, wallHeight * 0.055));
  const colGeo = new THREE.CylinderGeometry(colRadius, colRadius * 1.08, wallHeight, 8);
  ctx.disposables.push(colGeo);

  const hw = width * 0.5 - 0.35;
  const hd = depth * 0.5 - 0.35;
  const depthCols = Math.max(2, Math.round(depth / 4.4));

  for (let i = 0; i <= bays; i++) {
    const x = -hw + (width - 0.7) * (i / bays);
    for (const z of [-hd, hd]) {
      const col = new THREE.Mesh(colGeo, ctx.materials.crimsonColumn);
      col.position.set(x, baseY + wallHeight * 0.5, z);
      col.castShadow = true;
      g.add(col);
    }
  }
  for (let j = 1; j < depthCols; j++) {
    const z = -hd + (depth - 0.7) * (j / depthCols);
    for (const x of [-hw, hw]) {
      const col = new THREE.Mesh(colGeo, ctx.materials.crimsonColumn);
      col.position.set(x, baseY + wallHeight * 0.5, z);
      col.castShadow = true;
      g.add(col);
    }
  }

  // Painted turquoise-and-gold Dougong architrave frieze band (斗拱彩画额枋)
  const friezeH = Math.max(0.9, wallHeight * 0.22);
  const frieze = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.5, friezeH, depth + 0.5),
    ctx.materials.dougongFrieze
  );
  frieze.position.y = baseY + wallHeight - friezeH * 0.35;
  g.add(frieze);

  // Subtle architectural uplight glow strip right beneath the eave
  const uplight = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.3, 0.16, depth + 0.3),
    ctx.materials.uplightWarm
  );
  uplight.position.y = baseY + wallHeight + 0.05;
  g.add(uplight);

  // Sweeping curved roof
  const roof = createImperialRoof(ctx, {
    width,
    depth,
    height: roofHeight,
    style: roofStyle,
    color: roofColor,
    doubleEave,
    greenTrim,
    ridgeScale: Math.max(0.75, Math.min(1.5, width / 26)),
  });
  roof.position.y = baseY + wallHeight;
  g.add(roof);

  // Glowing crimson palace lanterns hung rhythmically along front & back eaves
  if (lanterns) {
    const lanternCount = Math.min(8, Math.max(2, Math.floor(bays / 2) * 2));
    const lanternGeo = new THREE.SphereGeometry(0.42, 8, 6);
    lanternGeo.scale(0.85, 1.15, 0.85);
    ctx.disposables.push(lanternGeo);

    for (let i = 0; i < lanternCount; i++) {
      const lx = -hw * 0.82 + (hw * 1.64 * i) / Math.max(1, lanternCount - 1);
      const lMesh = new THREE.Mesh(lanternGeo, ctx.materials.lanternRed);
      lMesh.position.set(lx, baseY + wallHeight - 1.1, hd + 0.55);
      g.add(lMesh);
    }
  }

  return g;
}

// ============================================================================
// BATTERED ARCHED CITY GATE BASTION (城台 + 拱券门洞)
// ============================================================================

/**
 * Builds an authentic trapezoidally tapered (battered) imperial gate bastion
 * pierced by crisp arched gateway tunnels with white marble archivolts and parapet wall.
 */
export function createGateBastion(
  ctx: ImperialContext,
  options: {
    width: number;
    depth: number;
    height: number;
    arches: number;
    material: THREE.MeshStandardMaterial;
    parapet?: boolean;
    parapetCrenellations?: boolean;
    marbleBase?: boolean;
  }
): THREE.Group {
  const {
    width,
    depth,
    height,
    arches,
    material,
    parapet = true,
    parapetCrenellations = false,
    marbleBase = true,
  } = options;
  const g = new THREE.Group();

  // Tapered trapezoidal bastion (wider at bottom than top — authentic Beijing city gate!)
  const batter = Math.min(1.6, height * 0.14);
  const topW = width - batter * 2;
  const topD = depth - batter * 2;

  // Build trapezoidal prism via scaled cylinder(4) rotated 45 deg
  const geo = new THREE.BufferGeometry();
  const hw0 = width * 0.5;
  const hd0 = depth * 0.5;
  const hw1 = topW * 0.5;
  const hd1 = topD * 0.5;

  const verts = new Float32Array([
    // Front (+Z)
    -hw0, 0, hd0, hw0, 0, hd0, hw1, height, hd1, -hw1, height, hd1,
    // Back (-Z)
    hw0, 0, -hd0, -hw0, 0, -hd0, -hw1, height, -hd1, hw1, height, -hd1,
    // Right (+X)
    hw0, 0, hd0, hw0, 0, -hd0, hw1, height, -hd1, hw1, height, hd1,
    // Left (-X)
    -hw0, 0, -hd0, -hw0, 0, hd0, -hw1, height, hd1, -hw1, height, -hd1,
    // Top (+Y)
    -hw1, height, hd1, hw1, height, hd1, hw1, height, -hd1, -hw1, height, -hd1,
  ]);
  const uRepX = Math.max(1, width / 12);
  const uRepZ = Math.max(1, depth / 12);
  const vRep = Math.max(1, height / 9);
  const uvArr = new Float32Array([
    0, 0, uRepX, 0, uRepX, vRep, 0, vRep,
    0, 0, uRepX, 0, uRepX, vRep, 0, vRep,
    0, 0, uRepZ, 0, uRepZ, vRep, 0, vRep,
    0, 0, uRepZ, 0, uRepZ, vRep, 0, vRep,
    0, 0, uRepX, 0, uRepX, uRepZ, 0, uRepZ,
  ]);
  const idx = [
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15,
    16, 17, 18, 16, 18, 19,
  ];
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  ctx.disposables.push(geo);

  const bastionMesh = new THREE.Mesh(geo, material);
  bastionMesh.castShadow = true;
  bastionMesh.receiveShadow = true;
  g.add(bastionMesh);

  // White marble Sumeru base plinth around bottom of bastion
  if (marbleBase) {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.8, 1.1, depth + 0.8),
      ctx.materials.whiteMarble
    );
    base.position.y = 0.55;
    base.receiveShadow = true;
    g.add(base);
  }

  // Carved arched gateway portals flush with front (+Z) and back (-Z) battered slopes
  if (arches > 0) {
    const centerSpacing = Math.min((width * 0.62) / arches, 6.2);
    const startX = -((arches - 1) * centerSpacing) * 0.5;
    const batterAngle = Math.atan2(hd0 - hd1, height);

    for (let i = 0; i < arches; i++) {
      const ax = startX + i * centerSpacing;
      const isCenter = arches % 2 === 1 && i === Math.floor(arches / 2);
      const archW = isCenter ? Math.min(3.6, centerSpacing * 0.64) : Math.min(2.7, centerSpacing * 0.54);
      const archH = isCenter ? height * 0.6 : height * 0.52;
      const rectH = archH - archW * 0.5;

      const archShape = new THREE.Shape();
      archShape.moveTo(-archW * 0.5, 0);
      archShape.lineTo(archW * 0.5, 0);
      archShape.lineTo(archW * 0.5, rectH);
      archShape.absarc(0, rectH, archW * 0.5, 0, Math.PI, false);
      archShape.closePath();

      const portalGeo = new THREE.ShapeGeometry(archShape, 16);
      const rimGeo = new THREE.TorusGeometry(archW * 0.5 + 0.14, 0.22, 6, 16, Math.PI);
      const jambGeo = new THREE.BoxGeometry(0.32, rectH, 0.28);
      ctx.disposables.push(portalGeo, rimGeo, jambGeo);

      for (const side of [-1, 1]) {
        const portalGroup = new THREE.Group();
        portalGroup.position.set(ax, 0.04, side * (hd0 + 0.08));
        // Euler order is XYZ (Ry * Rx): Rx(-batterAngle) tilts top inward & normal upward,
        // and Ry(PI) flips cleanly to the back (-Z) battered wall face.
        portalGroup.rotation.x = -batterAngle;
        if (side < 0) {
          portalGroup.rotation.y = Math.PI;
        }

        const voidMesh = new THREE.Mesh(portalGeo, ctx.materials.darkVoid);
        portalGroup.add(voidMesh);

        const rim = new THREE.Mesh(rimGeo, ctx.materials.carvedMarble);
        rim.position.set(0, rectH, 0.04);
        portalGroup.add(rim);

        for (const js of [-1, 1]) {
          const jamb = new THREE.Mesh(jambGeo, ctx.materials.carvedMarble);
          jamb.position.set(js * (archW * 0.5 + 0.14), rectH * 0.5, 0.02);
          portalGroup.add(jamb);
        }

        g.add(portalGroup);
      }
    }
  }

  // Top parapet / marble balustrade or crenelated city battlements
  if (parapet) {
    if (parapetCrenellations) {
      const merlonSpacing = 2.6;
      const pMat = material;
      const addWall = (x1: number, z1: number, x2: number, z2: number) => {
        const len = Math.hypot(x2 - x1, z2 - z1);
        const angle = Math.atan2(x2 - x1, z2 - z1);
        const baseWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, len), pMat);
        baseWall.position.set((x1 + x2) * 0.5, height + 0.45, (z1 + z2) * 0.5);
        baseWall.rotation.y = angle;
        g.add(baseWall);

        const count = Math.max(2, Math.floor(len / merlonSpacing));
        for (let i = 0; i < count; i++) {
          const t = (i + 0.5) / count;
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.85, 1.35), pMat);
          m.position.set(
            THREE.MathUtils.lerp(x1, x2, t),
            height + 1.25,
            THREE.MathUtils.lerp(z1, z2, t)
          );
          m.rotation.y = angle;
          g.add(m);
        }
      };
      addWall(-hw1 + 0.35, hd1 - 0.35, hw1 - 0.35, hd1 - 0.35);
      addWall(-hw1 + 0.35, -hd1 + 0.35, hw1 - 0.35, -hd1 + 0.35);
      addWall(hw1 - 0.35, -hd1 + 0.35, hw1 - 0.35, hd1 - 0.35);
      addWall(-hw1 + 0.35, -hd1 + 0.35, -hw1 + 0.35, hd1 - 0.35);
    } else {
      addMarbleBalustradeRect(g, ctx, topW, topD, height, {
        height: 1.05,
        postSpacing: 3.2,
      });
    }
  }

  return g;
}

// ============================================================================
// FORBIDDEN CITY CROSS-GABLED CORNER WATCHTOWER (故宫角楼 — 九梁十八柱七十二脊)
// ============================================================================

export function createCornerWatchtower(ctx: ImperialContext, baseY = 10): THREE.Group {
  const g = new THREE.Group();

  // Projecting square bastion pedestal rising from the palace wall corner
  const bastion = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, baseY + 0.8, 11.6),
    ctx.materials.crimsonWall
  );
  bastion.position.y = (baseY + 0.8) * 0.5;
  bastion.castShadow = true;
  bastion.receiveShadow = true;
  g.add(bastion);

  // White marble Sumeru cornice + balustrade encircling corner tower platform
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(12.2, 0.85, 12.2),
    ctx.materials.whiteMarble
  );
  cap.position.y = baseY + 0.8;
  g.add(cap);
  addMarbleBalustradeRect(g, ctx, 11.6, 11.6, baseY + 1.2, { height: 0.9, postSpacing: 2.8 });

  const ty = baseY + 1.2;

  // Cruciform crimson wooden pavilion lower tier (十字形楼身)
  const armA = new THREE.Mesh(
    new THREE.BoxGeometry(8.6, 3.8, 4.8),
    ctx.materials.crimsonColumn
  );
  armA.position.y = ty + 1.9;
  armA.castShadow = true;
  g.add(armA);

  const armB = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 3.8, 8.6),
    ctx.materials.crimsonColumn
  );
  armB.position.y = ty + 1.9;
  armB.castShadow = true;
  g.add(armB);

  // Glowing palace lattice panels on all 4 arms
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.5), ctx.materials.palaceWindow);
    const a = (i * Math.PI) / 2;
    p.position.set(Math.sin(a) * 4.35, ty + 1.9, Math.cos(a) * 4.35);
    p.rotation.y = a;
    g.add(p);
  }

  // Lower intersecting curved Xieshan roofs (下层十字重檐)
  for (const rotY of [0, Math.PI * 0.5]) {
    const rLow = createImperialRoof(ctx, {
      width: 9.4,
      depth: 5.4,
      height: 2.4,
      style: 'xieshan',
      color: 'gold',
      ridgeScale: 0.65,
    });
    rLow.position.y = ty + 3.7;
    rLow.rotation.y = rotY;
    g.add(rLow);
  }

  // Middle clerestory neck with gilded dougong frieze
  const midNeck = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 2.1, 5.6),
    ctx.materials.dougongFrieze
  );
  midNeck.position.y = ty + 6.1;
  g.add(midNeck);

  // Upper intersecting cross-gable roofs (上层十字歇山飞檐)
  for (const rotY of [0, Math.PI * 0.5]) {
    const rHigh = createImperialRoof(ctx, {
      width: 8.2,
      depth: 4.5,
      height: 2.7,
      style: 'xieshan',
      color: 'gold',
      ridgeScale: 0.72,
    });
    rHigh.position.y = ty + 7.1;
    rHigh.rotation.y = rotY;
    g.add(rHigh);
  }

  // Central golden spire crown (宝顶)
  const finial = createRoofFinial(ctx, 1.15);
  finial.position.y = ty + 9.75;
  g.add(finial);

  return g;
}

// ============================================================================
// OCTAGONAL / SQUARE / CIRCULAR IMPERIAL PAVILION (亭阁)
// ============================================================================

export function createImperialPavilion(
  ctx: ImperialContext,
  options: {
    radius: number;
    sides?: 4 | 6 | 8 | 24;
    tiers?: 1 | 2 | 3;
    baseHeight?: number;
    storyHeight?: number;
    roofColor?: RoofColor;
    foundationDepth?: number;
    lanterns?: boolean;
  }
): THREE.Group {
  const {
    radius,
    sides = 8,
    tiers = 2,
    baseHeight = 1.6,
    storyHeight = 3.8,
    roofColor = 'gold',
    foundationDepth = 0,
    lanterns = true,
  } = options;

  const g = new THREE.Group();
  const rotOff = sides === 4 ? Math.PI * 0.25 : Math.PI / sides;

  if (foundationDepth > 0.1) {
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.24, radius * 1.38, foundationDepth, Math.max(8, sides)),
      ctx.materials.graniteGrey
    );
    skirt.rotation.y = rotOff;
    skirt.position.y = -foundationDepth * 0.5 + 0.1;
    g.add(skirt);
  }

  // White marble platform
  const plat = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.2, radius * 1.26, baseHeight, Math.max(8, sides)),
    ctx.materials.whiteMarble
  );
  plat.rotation.y = rotOff;
  plat.position.y = baseHeight * 0.5;
  plat.castShadow = true;
  plat.receiveShadow = true;
  g.add(plat);

  let curY = baseHeight;
  let curR = radius;

  for (let t = 0; t < tiers; t++) {
    const h = storyHeight * (t === 0 ? 1.0 : 0.72);
    const isTop = t === tiers - 1;

    // Inner core
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(curR * 0.78, curR * 0.78, h, Math.max(8, sides)),
      t === 0 ? ctx.materials.palaceWindow : ctx.materials.crimsonWall
    );
    core.rotation.y = rotOff;
    core.position.y = curY + h * 0.5;
    core.castShadow = true;
    g.add(core);

    // Perimeter crimson columns
    const colCount = Math.min(16, sides);
    const colGeo = new THREE.CylinderGeometry(0.2, 0.23, h, 6);
    ctx.disposables.push(colGeo);
    for (let i = 0; i < colCount; i++) {
      const a = (i / colCount) * Math.PI * 2 + rotOff;
      const col = new THREE.Mesh(colGeo, ctx.materials.crimsonColumn);
      col.position.set(Math.cos(a) * curR * 0.96, curY + h * 0.5, Math.sin(a) * curR * 0.96);
      g.add(col);
    }

    // Painted dougong ring
    const frieze = new THREE.Mesh(
      new THREE.CylinderGeometry(curR * 1.04, curR * 1.02, 0.65, Math.max(8, sides)),
      ctx.materials.dougongFrieze
    );
    frieze.rotation.y = rotOff;
    frieze.position.y = curY + h - 0.25;
    g.add(frieze);

    // Sweeping curved conical/pyramidal roof
    const roofBottomR = curR * 1.38;
    const roofTopR = isTop ? 0.15 : curR * 0.74;
    const roofH = isTop ? curR * 0.95 : curR * 0.44;
    const roofGeo = createCurvedConicalRoofGeometry(
      roofBottomR,
      roofTopR,
      roofH,
      sides,
      0.48,
      7,
      2
    );
    ctx.disposables.push(roofGeo);

    const roof = new THREE.Mesh(roofGeo, ctx.materials.roofOf(roofColor));
    roof.position.y = curY + h;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    if (lanterns && t === 0) {
      const lCount = Math.min(8, sides);
      const lGeo = new THREE.SphereGeometry(0.32, 7, 6);
      ctx.disposables.push(lGeo);
      for (let i = 0; i < lCount; i++) {
        const a = ((i + 0.5) / lCount) * Math.PI * 2 + rotOff;
        const lm = new THREE.Mesh(lGeo, ctx.materials.lanternRed);
        lm.position.set(Math.cos(a) * curR * 1.06, curY + h - 0.85, Math.sin(a) * curR * 1.06);
        g.add(lm);
      }
    }

    curY += h + (isTop ? roofH : roofH * 0.75);
    curR *= 0.74;
  }

  // Golden crown finial
  const finial = createRoofFinial(ctx, Math.max(0.75, radius * 0.18));
  finial.position.y = curY - 0.1;
  g.add(finial);

  return g;
}

// ============================================================================
// ICONIC IMPERIAL DETAILS: HUABIAO, ARCHED MARBLE BRIDGES, PAIFANG, LAMPS
// ============================================================================

/** Carved Beijing white marble Huabiao column (天安门汉白玉华表) */
export function createHuabiao(ctx: ImperialContext, height = 9.5): THREE.Group {
  const g = new THREE.Group();
  const s = height / 9.5;
  const mat = ctx.materials.carvedMarble;

  // Octagonal Sumeru carved base & fence
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15 * s, 1.38 * s, 1.25 * s, 8), mat);
  base.position.y = 0.62 * s;
  base.castShadow = true;
  g.add(base);

  // Carved dragon-cloud octagonal marble shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38 * s, 0.46 * s, 6.4 * s, 8), mat);
  shaft.position.y = 4.4 * s;
  shaft.castShadow = true;
  g.add(shaft);

  // Iconic winged horizontal cloud board (云板)
  const cloudBoard = new THREE.Mesh(new THREE.BoxGeometry(2.5 * s, 0.68 * s, 0.24 * s), mat);
  cloudBoard.position.y = 6.95 * s;
  g.add(cloudBoard);

  // Lotus dew-basin cap (承露盘)
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.95 * s, 0.55 * s, 0.42 * s, 12), mat);
  cap.position.y = 7.85 * s;
  g.add(cap);

  // Sculpted mythical crouching Wangtianhou beast (望天吼)
  const beast = new THREE.Mesh(new THREE.BoxGeometry(0.55 * s, 0.95 * s, 0.72 * s), mat);
  beast.position.y = 8.5 * s;
  g.add(beast);

  return g;
}

/** Traditional stone guardian lion on carved marble pedestal */
export function createStoneLion(ctx: ImperialContext, scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const ped = new THREE.Mesh(
    new THREE.BoxGeometry(1.15 * scale, 1.1 * scale, 1.45 * scale),
    ctx.materials.carvedMarble
  );
  ped.position.y = 0.55 * scale;
  g.add(ped);

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.75 * scale, 0.95 * scale, 1.05 * scale),
    ctx.materials.carvedMarble
  );
  body.position.y = 1.55 * scale;
  g.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.42 * scale, 8, 8),
    ctx.materials.carvedMarble
  );
  head.position.set(0, 2.25 * scale, 0.26 * scale);
  g.add(head);

  return g;
}

/**
 * Graceful arched white marble imperial bridge (金水桥 / 永安桥 / 十七孔桥).
 * Bridge runs along the Z axis by default (length in Z, width in X).
 */
export function createArchedMarbleBridge(
  ctx: ImperialContext,
  options: {
    length: number;
    width: number;
    arches: number;
    maxRise: number;
    baseY?: number;
    pierDepth?: number;
  }
): THREE.Group {
  const { length, width, arches, maxRise, baseY = 0.2, pierDepth = 3.2 } = options;
  const g = new THREE.Group();
  const mat = ctx.materials.carvedMarble;

  const halfL = length * 0.5;
  const deckProfileY = (t: number) => {
    // t in [-1, 1] along bridge length -> graceful rainbow arch crest
    return baseY + maxRise * Math.cos(t * Math.PI * 0.5);
  };

  // Smooth segmented arched bridge deck & white marble parapets
  const segs = Math.max(12, arches * 2);
  const segLen = length / segs;

  for (let i = 0; i < segs; i++) {
    const t0 = -1 + (2 * i) / segs;
    const t1 = -1 + (2 * (i + 1)) / segs;
    const tMid = (t0 + t1) * 0.5;
    const y0 = deckProfileY(t0);
    const y1 = deckProfileY(t1);
    const yMid = (y0 + y1) * 0.5;
    const pitch = Math.atan2(y1 - y0, segLen);
    const actualLen = Math.hypot(segLen, y1 - y0) + 0.08;

    const slab = new THREE.Mesh(new THREE.BoxGeometry(width, 0.55, actualLen), mat);
    slab.position.set(0, yMid, tMid * halfL);
    slab.rotation.x = -pitch;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    // Side carved marble parapets & baluster posts
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.82, actualLen), mat);
      rail.position.set(side * (width * 0.5 - 0.18), yMid + 0.62, tMid * halfL);
      rail.rotation.x = -pitch;
      g.add(rail);

      if (i % Math.max(1, Math.floor(segs / 18)) === 0) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.15, 0.38), mat);
        post.position.set(side * (width * 0.5 - 0.18), yMid + 0.72, t0 * halfL);
        g.add(post);
      }
    }
  }

  // Authentic graduated arch openings & stone piers dipping deep into water bed
  // Compute graduated arch spans (largest in center, tapering gracefully toward ends like 17-Arch Bridge!)
  const weights: number[] = [];
  let weightSum = 0;
  for (let i = 0; i < arches; i++) {
    const u = arches === 1 ? 0 : (i / (arches - 1)) * 2 - 1; // -1 to +1
    const w = 0.58 + 0.42 * Math.cos(u * Math.PI * 0.5);
    weights.push(w);
    weightSum += w;
  }

  let cursorZ = -halfL;
  const pierPositions: number[] = [-halfL];
  for (let i = 0; i < arches; i++) {
    const span = (weights[i] / weightSum) * length;
    const zCenter = cursorZ + span * 0.5;
    const tCenter = zCenter / halfL;
    const topY = deckProfileY(tCenter);

    // Sculpted arch barrel vault (two curved spandrel haunches + dark shadow arch underbelly)
    const archR = Math.min(span * 0.44, Math.max(0.7, topY - baseY + 0.8));
    const spandrelH = Math.max(0.45, topY - (baseY - 0.4) - archR * 0.45);
    const spandrel = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.12, spandrelH, span * 0.94),
      ctx.materials.whiteMarble
    );
    spandrel.position.set(0, topY - spandrelH * 0.5 - 0.22, zCenter);
    g.add(spandrel);

    // Recessed arch opening silhouette on both east & west bridge facades
    const voidArch = new THREE.Mesh(
      new THREE.CylinderGeometry(archR * 0.85, archR * 0.85, width + 0.08, 12, 1, false, 0, Math.PI),
      ctx.materials.darkVoid
    );
    voidArch.rotation.z = Math.PI * 0.5;
    voidArch.rotation.x = Math.PI * 0.5;
    voidArch.position.set(0, topY - spandrelH - archR * 0.25, zCenter);
    g.add(voidArch);

    cursorZ += span;
    pierPositions.push(cursorZ);
  }

  // Stone bridge piers anchored firmly into the lake/riverbed
  for (let i = 0; i < pierPositions.length; i++) {
    const pz = pierPositions[i];
    const t = pz / halfL;
    const py = deckProfileY(t);
    const pierH = py + pierDepth;
    const pierThick = Math.max(0.65, Math.min(1.5, (length / arches) * 0.22));
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.25, pierH, pierThick),
      ctx.materials.whiteMarble
    );
    pier.position.set(0, py - pierH * 0.5 - 0.15, pz);
    pier.castShadow = true;
    g.add(pier);
  }

  return g;
}

/** Ceremonial Chinese Archway / Paifang (牌坊) */
export function createPaifang(
  ctx: ImperialContext,
  width = 11,
  height = 7.5,
  roofColor: RoofColor = 'gold'
): THREE.Group {
  const g = new THREE.Group();
  const cols = [-0.5, -0.18, 0.18, 0.5];
  for (let i = 0; i < cols.length; i++) {
    const x = cols[i] * width;
    const h = i === 1 || i === 2 ? height : height * 0.8;
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, h, 8),
      ctx.materials.crimsonColumn
    );
    col.position.set(x, h * 0.5, 0);
    col.castShadow = true;
    g.add(col);

    const drum = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.9, 1.15),
      ctx.materials.carvedMarble
    );
    drum.position.set(x, 0.45, 0);
    g.add(drum);
  }

  // Painted lintel beam
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.8, 0.85, 0.65),
    ctx.materials.dougongFrieze
  );
  beam.position.y = height * 0.76;
  g.add(beam);

  // Central high roof & flanking lower roofs
  const centerRoof = createImperialRoof(ctx, {
    width: width * 0.44,
    depth: 1.8,
    height: 1.75,
    style: 'xieshan',
    color: roofColor,
    ridgeScale: 0.5,
  });
  centerRoof.position.y = height * 0.96;
  g.add(centerRoof);

  for (const side of [-1, 1]) {
    const sideRoof = createImperialRoof(ctx, {
      width: width * 0.34,
      depth: 1.5,
      height: 1.35,
      style: 'xieshan',
      color: roofColor,
      ridgeScale: 0.4,
    });
    sideRoof.position.set(side * width * 0.36, height * 0.78, 0);
    g.add(sideRoof);
  }

  return g;
}

/** Iconic Beijing Chang'an Avenue & Tiananmen Magnolia Streetlamp (玉兰灯) */
export function createMagnoliaLamp(ctx: ImperialContext, height = 8.2): THREE.Group {
  const g = new THREE.Group();
  const s = height / 8.2;

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32 * s, 0.46 * s, 1.1 * s, 8),
    ctx.materials.carvedMarble
  );
  base.position.y = 0.55 * s;
  g.add(base);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11 * s, 0.16 * s, 6.8 * s, 8),
    ctx.materials.carvedMarble
  );
  pole.position.y = 4.2 * s;
  g.add(pole);

  // Crown cluster of 9 glowing lotus-white magnolia globes
  const globeGeo = new THREE.SphereGeometry(0.34 * s, 8, 6);
  ctx.disposables.push(globeGeo);

  const topGlobe = new THREE.Mesh(globeGeo, ctx.materials.magnoliaGlobe);
  topGlobe.position.y = 8.0 * s;
  g.add(topGlobe);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) * 0.5;
    const gHigh = new THREE.Mesh(globeGeo, ctx.materials.magnoliaGlobe);
    gHigh.position.set(Math.cos(a) * 0.72 * s, 7.35 * s, Math.sin(a) * 0.72 * s);
    g.add(gHigh);

    const gLow = new THREE.Mesh(globeGeo, ctx.materials.magnoliaGlobe);
    gLow.position.set(
      Math.cos(a + Math.PI * 0.25) * 0.92 * s,
      6.75 * s,
      Math.sin(a + Math.PI * 0.25) * 0.92 * s
    );
    g.add(gLow);
  }

  return g;
}

// ============================================================================
// INSTANCED IMPERIAL GARDEN TREES (古柏 / 垂柳 / 枫树 — SEASON & SNOW AWARE)
// ============================================================================

export interface TreeSpec {
  x: number;
  y: number;
  z: number;
  scale: number;
  kind: 'cypress' | 'willow' | 'maple';
}

/**
 * Adds a high-performance instanced grove of ancient imperial cypresses,
 * lakeside weeping willows, and autumn maples with seasonal color transitions & snow dusting.
 */
export function addImperialTreeGrove(
  parent: THREE.Group,
  ctx: ImperialContext,
  trees: TreeSpec[]
): void {
  addImperialTreeGroveInternal(parent, ctx, trees);
}

function addImperialTreeGroveInternal(
  parent: THREE.Group,
  ctx: ImperialContext,
  trees: TreeSpec[]
): void {
  if (trees.length === 0) return;
  const grove = new THREE.Group();
  grove.name = 'imperial-tree-grove';
  parent.add(grove);
  ctx.treeGroups.push(grove);

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.8, 6);
  trunkGeo.translate(0, 1.4, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.92 });
  ctx.disposables.push(trunkGeo, trunkMat);

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trunks.castShadow = true;

  const cypressTrees = trees.filter((t) => t.kind === 'cypress');
  const willowTrees = trees.filter((t) => t.kind === 'willow');
  const mapleTrees = trees.filter((t) => t.kind === 'maple');

  const dummy = new THREE.Object3D();
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    dummy.position.set(t.x, t.y - 0.15, t.z);
    dummy.scale.set(t.scale, t.scale, t.scale);
    dummy.rotation.set(0, (i * 1.618) % (Math.PI * 2), 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  grove.add(trunks);

  // Ancient dark-emerald cypress crowns (evergreen with subtle winter frost)
  if (cypressTrees.length > 0) {
    const cGeo = new THREE.ConeGeometry(1.75, 5.4, 7);
    cGeo.translate(0, 4.6, 0);
    const cMat = patchImperialMaterial(
      new THREE.MeshStandardMaterial({ color: 0x1e4a31, roughness: 0.85 }),
      ctx.uniforms,
      { snowScale: 0.88, nightColor: 0x446644, nightStrength: 0.04 }
    );
    ctx.disposables.push(cGeo, cMat);

    const mesh = new THREE.InstancedMesh(cGeo, cMat, cypressTrees.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    cypressTrees.forEach((t, i) => {
      dummy.position.set(t.x, t.y - 0.1, t.z);
      dummy.scale.set(t.scale, t.scale * (0.95 + (i % 3) * 0.12), t.scale);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    grove.add(mesh);

    ctx.registerSeason((season) => {
      const hex =
        season === 'spring'
          ? 0x265c3b
          : season === 'summer'
            ? 0x1c472e
            : season === 'autumn'
              ? 0x2a4f30
              : 0x233d33;
      cMat.color.setHex(hex);
    });
  }

  // Lakeside weeping willows (Kunming Lake & Beihai)
  if (willowTrees.length > 0) {
    const wGeo = new THREE.DodecahedronGeometry(2.2, 1);
    wGeo.scale(1.15, 0.92, 1.15);
    wGeo.translate(0, 3.8, 0);
    const wMat = patchImperialMaterial(
      new THREE.MeshStandardMaterial({ color: 0x4b8744, roughness: 0.82 }),
      ctx.uniforms,
      { snowScale: 0.82, nightColor: 0x557744, nightStrength: 0.04 }
    );
    ctx.disposables.push(wGeo, wMat);

    const mesh = new THREE.InstancedMesh(wGeo, wMat, willowTrees.length);
    mesh.castShadow = true;
    willowTrees.forEach((t, i) => {
      dummy.position.set(t.x, t.y - 0.1, t.z);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.rotation.set(0, i * 1.3, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    grove.add(mesh);

    ctx.registerSeason((season) => {
      const hex =
        season === 'spring'
          ? 0x6ca852
          : season === 'summer'
            ? 0x3f7d3a
            : season === 'autumn'
              ? 0xc49a38
              : 0x736b5e;
      wMat.color.setHex(hex);
    });
  }

  // Ornamental imperial maples / ginkgoes (stunning crimson/gold in autumn!)
  if (mapleTrees.length > 0) {
    const mGeo = new THREE.DodecahedronGeometry(2.0, 1);
    mGeo.translate(0, 4.1, 0);
    const mMat = patchImperialMaterial(
      new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.8 }),
      ctx.uniforms,
      { snowScale: 0.78, nightColor: 0x664422, nightStrength: 0.04 }
    );
    ctx.disposables.push(mGeo, mMat);

    const mesh = new THREE.InstancedMesh(mGeo, mMat, mapleTrees.length);
    mesh.castShadow = true;
    mapleTrees.forEach((t, i) => {
      dummy.position.set(t.x, t.y - 0.1, t.z);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.rotation.set(0, i * 2.1, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    grove.add(mesh);

    ctx.registerSeason((season) => {
      const hex =
        season === 'spring'
          ? 0xd98aa0 // spring peach/cherry blossom accents!
          : season === 'summer'
            ? 0x367534
            : season === 'autumn'
              ? 0xc93b24 // fiery Beijing autumn maple!
              : 0x6e6258;
      mMat.color.setHex(hex);
    });
  }
}

// ============================================================================
// REGIONAL STATIC-MESH MERGER (6,900+ MESHES -> ~45 SPATIALLY CULLED DRAW CALLS)
// ============================================================================

/**
 * Merges all static single-material meshes inside a landmark region group
 * into minimal merged draw calls bucketed by (material, castShadow),
 * baking exact transforms and preserving InstancedMeshes, PointLights,
 * multi-material meshes (e.g. NCPA dome), and animated meshes (`userData.skipMerge`).
 */
export function mergeStaticImperialMeshes(
  regionGroup: THREE.Group,
  ctx: ImperialContext
): void {
  regionGroup.updateMatrixWorld(true);

  const invRegion = new THREE.Matrix4().copy(regionGroup.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  const noShadowMats = new Set<THREE.Material>([
    ctx.materials.lanternRed,
    ctx.materials.uplightWarm,
    ctx.materials.magnoliaGlobe,
    ctx.materials.palaceWindow,
    ctx.materials.darkVoid,
  ]);

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    geos: THREE.BufferGeometry[];
  }

  const buckets = new Map<string, Bucket>();
  const toRemove: THREE.Mesh[] = [];
  const sourceGeos = new Set<THREE.BufferGeometry>();

  regionGroup.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh) return;
    if (obj.userData.skipMerge) return;
    if (Array.isArray(obj.material)) return;

    const mat = obj.material;
    const isGlowOrVoid = noShadowMats.has(mat);
    // One merged draw call per material: major architectural materials cast & receive shadows;
    // glow/emissive/void materials never cast or receive shadows.
    const castShadow = !isGlowOrVoid && obj.castShadow;
    const receiveShadow = !isGlowOrVoid;

    relMatrix.multiplyMatrices(invRegion, obj.matrixWorld);
    const cloned = obj.geometry.index
      ? obj.geometry.toNonIndexed()
      : obj.geometry.clone();

    cloned.applyMatrix4(relMatrix);

    // Flip winding if negatively scaled
    if (relMatrix.determinant() < 0) {
      const pos = cloned.getAttribute('position');
      for (let i = 0; i < pos.count; i += 3) {
        const x1 = pos.getX(i + 1);
        const y1 = pos.getY(i + 1);
        const z1 = pos.getZ(i + 1);
        pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
        pos.setXYZ(i + 2, x1, y1, z1);
      }
      pos.needsUpdate = true;
      cloned.computeVertexNormals();
    } else if (!cloned.getAttribute('normal')) {
      cloned.computeVertexNormals();
    }

    const posAttr = cloned.getAttribute('position');
    if (!cloned.getAttribute('uv')) {
      cloned.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2)
      );
    }

    // Strip any extra attributes (e.g. color/tangent) so mergeGeometries never mismatches
    for (const attrName of Object.keys(cloned.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        cloned.deleteAttribute(attrName);
      }
    }

    // Merge strictly by material UUID; promote bucket castShadow if any architectural mesh in it casts shadows
    const key = mat.uuid;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: mat, castShadow, receiveShadow, geos: [] };
      buckets.set(key, bucket);
    } else if (castShadow) {
      bucket.castShadow = true;
    }
    bucket.geos.push(cloned);
    toRemove.push(obj);
    sourceGeos.add(obj.geometry);
  });

  // Remove merged source meshes from the scene graph
  for (let i = 0; i < toRemove.length; i++) {
    const mesh = toRemove[i];
    mesh.parent?.remove(mesh);
  }

  // Dispose unshared source geometries no longer referenced by any remaining mesh
  const stillUsedGeos = new Set<THREE.BufferGeometry>();
  regionGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh) stillUsedGeos.add(obj.geometry);
  });
  sourceGeos.forEach((geo) => {
    if (!stillUsedGeos.has(geo)) geo.dispose();
  });

  // Prune now-empty nested groups (preserving lights, tree groves & skipped meshes)
  const pruneEmpty = (node: THREE.Object3D): boolean => {
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i];
      if (child instanceof THREE.Group && child.name !== 'imperial-tree-grove') {
        if (pruneEmpty(child) && child.children.length === 0) {
          node.remove(child);
        }
      }
    }
    return node.children.length === 0;
  };
  pruneEmpty(regionGroup);

  // Create one merged BufferGeometry mesh per bucket with tight frustum-culling bounds
  buckets.forEach((bucket) => {
    if (bucket.geos.length === 0) return;
    const merged = mergeGeometries(bucket.geos, false);
    for (let i = 0; i < bucket.geos.length; i++) {
      bucket.geos[i].dispose();
    }
    if (!merged) return;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    ctx.disposables.push(merged);

    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    regionGroup.add(mesh);
  });
}

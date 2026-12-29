import * as THREE from 'three';
import type { BodyStyle, CameraMode, CarSpec, TuningConfig, VehicleState } from '../types';

export interface CarMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  cockpitCameraAnchor: THREE.Object3D;
  hoodCameraAnchor: THREE.Object3D;
  bumperCameraAnchor: THREE.Object3D;
  exhaustTips: THREE.Object3D[];
  applyTuning(tuning: TuningConfig): void;
  updateFromState(
    state: VehicleState,
    dt: number,
    elapsedTime: number,
    isNightOrRain: boolean,
    cameraMode?: CameraMode
  ): void;
  dispose(): void;
}

interface Disposables {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

interface WheelRig {
  id: 'fl' | 'fr' | 'rl' | 'rr';
  isFront: boolean;
  baseX: number;
  baseY: number;
  baseZ: number;
  steerPivot: THREE.Group;
  spinGroup: THREE.Group;
  rotorMat: THREE.MeshStandardMaterial;
  contactAoMat: THREE.MeshBasicMaterial;
}

interface ExhaustFlameRig {
  outer: THREE.Mesh;
  inner: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  innerMat: THREE.MeshBasicMaterial;
  phaseOffset: number;
}

interface LoftStation {
  /** Longitudinal position (+Z forward, -Z rear) */
  z: number;
  /** Half-width at bottom rocker sill */
  wBottom: number;
  /** Half-width at mid-fender / widest bulge */
  wMid: number;
  /** Half-width at upper shoulder beltline */
  wShoulder: number;
  /** Half-width at inner deck / hood edge */
  wTop: number;
  /** Bottom clearance Y */
  yBottom: number;
  /** Mid fender height Y */
  yMid: number;
  /** Shoulder height Y */
  yShoulder: number;
  /** Centerline crown height Y */
  yCenter: number;
}

// ---------------------------------------------------------------------------
// Procedural High-Resolution Canvas Textures
// ---------------------------------------------------------------------------

function createCarbonFiberTextures(disposables: Disposables): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 128;
  const cColor = document.createElement('canvas');
  cColor.width = size;
  cColor.height = size;
  const ctxC = cColor.getContext('2d')!;

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const ctxB = cBump.getContext('2d')!;

  ctxC.fillStyle = '#0c0e13';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#5a5a5a';
  ctxB.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell + y / cell) % 4 + 4) % 4;
      const bright = diag === 0 || diag === 1;
      const gC = ctxC.createLinearGradient(x, y, x + cell, y + cell);
      if (bright) {
        gC.addColorStop(0, '#1e232c');
        gC.addColorStop(0.5, '#303744');
        gC.addColorStop(1, '#14171e');
      } else {
        gC.addColorStop(0, '#090b0f');
        gC.addColorStop(0.5, '#151922');
        gC.addColorStop(1, '#07090c');
      }
      ctxC.fillStyle = gC;
      ctxC.fillRect(x, y, cell, cell);

      ctxB.fillStyle = bright ? '#d0d0d0' : '#323232';
      ctxB.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }

  const map = new THREE.CanvasTexture(cColor);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(9, 9);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(9, 9);

  disposables.textures.push(map, bumpMap);
  return { map, bumpMap };
}

function createContactShadowTexture(disposables: Disposables): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 26, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  grad.addColorStop(0.52, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.18)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  disposables.textures.push(tex);
  return tex;
}

function createUnderglowTexture(disposables: Disposables): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.90)');
  grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.50)');
  grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  disposables.textures.push(tex);
  return tex;
}

function createRoadGlowBeamTexture(disposables: Disposables): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 224, 8, 128, 150, 122);
  grad.addColorStop(0, 'rgba(255, 252, 240, 0.62)');
  grad.addColorStop(0.35, 'rgba(235, 246, 255, 0.24)');
  grad.addColorStop(0.72, 'rgba(210, 232, 255, 0.06)');
  grad.addColorStop(1, 'rgba(200, 225, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  disposables.textures.push(tex);
  return tex;
}

function createBrakeRotorTexture(disposables: Disposables): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size * 0.5;

  const grad = ctx.createRadialGradient(half, half, 32, half, half, half - 4);
  grad.addColorStop(0, '#22262e');
  grad.addColorStop(0.32, '#7c8696');
  grad.addColorStop(0.65, '#c4cddb');
  grad.addColorStop(0.95, '#8690a0');
  grad.addColorStop(1, '#2a2f38');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Anisotropic brushed radial lines
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  for (let r = 46; r < half - 8; r += 6) {
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cross-drilled motorsport ventilation holes
  ctx.fillStyle = '#12151c';
  for (let i = 0; i < 18; i++) {
    const baseA = (i / 18) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const r = 62 + k * 21;
      const a = baseA + k * 0.11;
      ctx.beginPath();
      ctx.arc(half + Math.cos(a) * r, half + Math.sin(a) * r, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.textures.push(tex);
  return tex;
}

function createJapaneseLicensePlateTexture(
  style: BodyStyle,
  disposables: Disposables
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const plateInfo: Record<BodyStyle, { top: string; kana: string; num: string }> = {
    gtr: { top: '横浜 330', kana: 'に', num: '35-06' },
    rx7: { top: '品川 330', kana: 'ろ', num: '13-07' },
    hypercar: { top: '品川 330', kana: 'ふ', num: '12-06' },
    gt3: { top: '渋谷 330', kana: 'ほ', num: '91-13' },
    ae86: { top: '群馬 55', kana: 'お', num: '13-954' },
  };
  const info = plateInfo[style];

  // Crisp off-white reflective aluminum Japanese plate
  ctx.fillStyle = '#f2f4ef';
  ctx.fillRect(0, 0, 256, 128);

  // Subtle metallic frame border
  ctx.strokeStyle = '#1d222c';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 120);

  // Mounting bolts
  ctx.fillStyle = '#6c7482';
  ctx.beginPath();
  ctx.arc(44, 24, 5, 0, Math.PI * 2);
  ctx.arc(212, 24, 5, 0, Math.PI * 2);
  ctx.fill();

  // Prefecture & class number (authentic JDM dark green)
  ctx.fillStyle = '#0c5c38';
  ctx.font = 'bold 28px "Noto Sans SC", "Hiragino Kaku Gothic ProN", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(info.top, 128, 34);

  // Hiragana registration character
  ctx.font = 'bold 30px "Noto Sans SC", "Hiragino Kaku Gothic ProN", sans-serif';
  ctx.fillText(info.kana, 36, 86);

  // Main bold license plate digits
  ctx.font = '900 50px "Orbitron", monospace, sans-serif';
  ctx.fillText(info.num, 146, 88);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.textures.push(tex);
  return tex;
}

function createAE86DoorDecalTexture(disposables: Disposables): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);

  // Authentic Trueno Panda crisp black door molding line + Fujiwara Tofu Shop calligraphy
  ctx.fillStyle = '#0e1015';
  ctx.fillRect(0, 102, 512, 16);
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 10, 512, 5);

  ctx.fillStyle = '#0b0d12';
  ctx.font = '900 44px "Noto Sans SC", "Hiragino Kaku Gothic ProN", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('藤原とうふ店 (自家用)', 256, 58);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.textures.push(tex);
  return tex;
}

function createCockpitDashTexture(spec: CarSpec, disposables: Disposables): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#06090f';
  ctx.fillRect(0, 0, 512, 160);

  // Crisp glowing motorsport digital telemetry bezel
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 492, 140);

  // Top RPM bar graphic
  for (let i = 0; i <= 20; i++) {
    const x = 32 + i * 22;
    ctx.fillStyle = i >= 16 ? '#ff1c3c' : i >= 12 ? '#ffb800' : '#00e5ff';
    ctx.fillRect(x, 24, 15, i >= 16 ? 26 : 18);
  }

  // Cleanly positioned telemetry strip well inside upper gauge arch (never clipped by wheel!)
  ctx.fillStyle = '#eef6ff';
  ctx.font = 'bold 28px "Orbitron", monospace, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(spec.brand, 34, 92);

  ctx.fillStyle = '#ff2e88';
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${spec.powerHp} HP · ${spec.drivetrain}`, 478, 92);

  ctx.fillStyle = '#6ec8e8';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`REDLINE ${spec.redlineRpm} RPM · HORIZON VI TELEMETRY`, 256, 132);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.textures.push(tex);
  return tex;
}

// ---------------------------------------------------------------------------
// Sculpted Multi-Station Lofted Geometry & Wheel-Arch Cutout Helpers
// ---------------------------------------------------------------------------

function createLoftedBodyGeometry(
  stations: LoftStation[],
  disposables: Disposables
): THREE.BufferGeometry {
  const ringPts = 11;
  const sCount = stations.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zMin = stations[0].z;
  const zMax = stations[sCount - 1].z;
  const zSpan = Math.max(0.001, zMax - zMin);

  function getStationRing(s: LoftStation): Array<[number, number]> {
    return [
      [0, s.yCenter],
      [s.wTop, s.yCenter - (s.yCenter - s.yShoulder) * 0.22],
      [s.wShoulder, s.yShoulder],
      [s.wMid, s.yMid],
      [s.wBottom, s.yBottom + 0.04],
      [s.wBottom * 0.86, s.yBottom],
      [-s.wBottom * 0.86, s.yBottom],
      [-s.wBottom, s.yBottom + 0.04],
      [-s.wMid, s.yMid],
      [-s.wShoulder, s.yShoulder],
      [-s.wTop, s.yCenter - (s.yCenter - s.yShoulder) * 0.22],
    ];
  }

  for (let si = 0; si < sCount; si++) {
    const s = stations[si];
    const ring = getStationRing(s);
    const vCoord = (s.z - zMin) / zSpan;
    for (let ri = 0; ri < ringPts; ri++) {
      const [px, py] = ring[ri];
      positions.push(px, py, s.z);
      uvs.push(ri / ringPts, vCoord * 2.4);
    }
  }

  for (let si = 0; si < sCount - 1; si++) {
    const rowA = si * ringPts;
    const rowB = (si + 1) * ringPts;
    for (let ri = 0; ri < ringPts; ri++) {
      const nextRi = (ri + 1) % ringPts;
      const a0 = rowA + ri;
      const a1 = rowA + nextRi;
      const b0 = rowB + ri;
      const b1 = rowB + nextRi;
      indices.push(a0, b0, a1);
      indices.push(b0, b1, a1);
    }
  }

  // Rear cap (-Z outward)
  const rearCenterIdx = positions.length / 3;
  const s0 = stations[0];
  positions.push(0, (s0.yBottom + s0.yCenter) * 0.5, s0.z);
  uvs.push(0.5, 0);
  for (let ri = 0; ri < ringPts; ri++) {
    const nextRi = (ri + 1) % ringPts;
    indices.push(rearCenterIdx, ri, nextRi);
  }

  // Front cap (+Z outward)
  const frontCenterIdx = positions.length / 3;
  const sLast = stations[sCount - 1];
  const lastRow = (sCount - 1) * ringPts;
  positions.push(0, (sLast.yBottom + sLast.yCenter) * 0.5, sLast.z);
  uvs.push(0.5, 1);
  for (let ri = 0; ri < ringPts; ri++) {
    const nextRi = (ri + 1) % ringPts;
    indices.push(frontCenterIdx, lastRow + nextRi, lastRow + ri);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  disposables.geometries.push(geo);
  return geo;
}

/**
 * Carves true recessed wheel-arch cutouts into a lofted hull so painted bodywork NEVER clips through
 * any wheel face! Interpolates smooth station heights/shoulders, then pinches wBottom & wMid cleanly
 * behind the inner tire wall across each wheel diameter while raising yShoulder cleanly over the tire!
 */
function carveWheelArchCutouts(
  baseStations: LoftStation[],
  spec: CarSpec,
  frontInnerClearX: number,
  rearInnerClearX: number
): LoftStation[] {
  const hWB = spec.wheelbase * 0.5;
  const r = spec.wheelRadius;
  const archSpan = r * 1.18;
  const wellSpan = r * 0.96;
  const minClearY = r * 2.04 + 0.03;

  function sampleBase(z: number): LoftStation {
    if (z <= baseStations[0].z) return { ...baseStations[0], z };
    const last = baseStations[baseStations.length - 1];
    if (z >= last.z) return { ...last, z };
    for (let i = 0; i < baseStations.length - 1; i++) {
      const a = baseStations[i];
      const b = baseStations[i + 1];
      if (z >= a.z && z <= b.z) {
        const u = (z - a.z) / Math.max(1e-5, b.z - a.z);
        const lerp = (v0: number, v1: number): number => v0 + (v1 - v0) * u;
        return {
          z,
          wBottom: lerp(a.wBottom, b.wBottom),
          wMid: lerp(a.wMid, b.wMid),
          wShoulder: lerp(a.wShoulder, b.wShoulder),
          wTop: lerp(a.wTop, b.wTop),
          yBottom: lerp(a.yBottom, b.yBottom),
          yMid: lerp(a.yMid, b.yMid),
          yShoulder: lerp(a.yShoulder, b.yShoulder),
          yCenter: lerp(a.yCenter, b.yCenter),
        };
      }
    }
    return { ...last, z };
  }

  // Collect all Z coordinates (original stations + wheel-arch lip & well stations)
  const zSet: number[] = baseStations.map((s) => s.z);
  const axles: Array<{ cz: number; innerX: number }> = [
    { cz: -hWB, innerX: rearInnerClearX },
    { cz: hWB, innerX: frontInnerClearX },
  ];

  const zMin = baseStations[0].z + 0.04;
  const zMax = baseStations[baseStations.length - 1].z - 0.04;
  for (const ax of axles) {
    const extraZs = [
      ax.cz - archSpan,
      ax.cz - wellSpan,
      ax.cz,
      ax.cz + wellSpan,
      ax.cz + archSpan,
    ];
    for (const ez of extraZs) {
      if (ez > zMin && ez < zMax) {
        zSet.push(ez);
      }
    }
  }

  // Sort and deduplicate stations closer than 3cm
  zSet.sort((a, b) => a - b);
  const uniqueZs: number[] = [];
  for (const z of zSet) {
    if (uniqueZs.length === 0 || z - uniqueZs[uniqueZs.length - 1] > 0.03) {
      uniqueZs.push(z);
    }
  }

  return uniqueZs.map((z) => {
    const st = sampleBase(z);
    for (const ax of axles) {
      const dz = Math.abs(z - ax.cz);
      if (dz < archSpan - 0.005) {
        // Inside wheel opening: tuck lower & mid body deeply behind the inner tire wall!
        const recess =
          dz <= wellSpan
            ? 1.0
            : Math.max(0, Math.min(1, (archSpan - dz) / Math.max(0.01, archSpan - wellSpan)));
        const targetInner = ax.innerX;
        st.wBottom = st.wBottom + (targetInner - st.wBottom) * recess;
        st.wMid = st.wMid + (targetInner - st.wMid) * recess;
        // Arch the fender crown smoothly ABOVE the top of the tire!
        const wheelArcY = r + Math.sqrt(Math.max(0, archSpan * archSpan - dz * dz));
        const desiredShoulder = Math.max(st.yShoulder, Math.min(minClearY + 0.06, wheelArcY + 0.05));
        st.yShoulder = st.yShoulder + (desiredShoulder - st.yShoulder) * recess;
        // Keep yMid high right below yShoulder so the wheelhouse forms a crisp horizontal ceiling
        // above the tire and drops vertically at innerClearX behind the inner tire wall!
        const targetMidY = Math.max(st.yMid, st.yShoulder - 0.055);
        st.yMid = st.yMid + (targetMidY - st.yMid) * recess;
        st.yCenter = Math.max(st.yCenter, st.yShoulder - 0.01);
      }
    }
    return st;
  });
}

function createBeveledProfile(
  ptsZY: Array<[number, number]>,
  width: number,
  bevel: number,
  disposables: Disposables
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(ptsZY[0][0], ptsZY[0][1]);
  for (let i = 1; i < ptsZY.length; i++) {
    shape.lineTo(ptsZY[i][0], ptsZY[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.02, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.75,
    bevelSegments: 3,
    curveSegments: 6,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  disposables.geometries.push(geo);
  return geo;
}

/**
 * Creates a clean crescent fender eyebrow arch sitting strictly ABOVE and OUTSIDE the tire,
 * framing each wheel cutout with authentic widebody/motorsport flare!
 */
function createFenderEyebrowGeometry(
  innerR: number,
  outerR: number,
  depth: number,
  disposables: Disposables
): THREE.BufferGeometry {
  const segs = 18;
  const shape = new THREE.Shape();
  const aStart = -0.14;
  const aEnd = Math.PI + 0.14;
  for (let i = 0; i <= segs; i++) {
    const a = aStart + (i / segs) * (aEnd - aStart);
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = aStart + (i / segs) * (aEnd - aStart);
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  // Shape lies in XY (arch opens downward along -Y). Rotate Y by -PI/2 so arch lies in ZY!
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  disposables.geometries.push(geo);
  return geo;
}

/**
 * Builds a continuous curved solid coupe roof crown + rear fastback sail panels + cant rails,
 * so the greenhouse NEVER looks like a flat floating board on toothpicks!
 */
function buildSculptedGreenhouse(
  bodyGroup: THREE.Group,
  spec: CarSpec,
  cab: CabinConfig,
  paintMat: THREE.Material,
  roofMat: THREE.Material,
  darkTrimMat: THREE.Material,
  glassMat: THREE.Material,
  disposables: Disposables
): void {
  const style = spec.bodyStyle;

  // 1. Flush Curved Tinted Glass Canopy (slightly inset inside the structural pillar/roof frame!)
  const gScale = 0.965;
  const glassStations: LoftStation[] = [
    {
      z: cab.zBack + 0.04,
      wBottom: cab.baseHalfW * gScale,
      wMid: cab.baseHalfW * gScale,
      wShoulder: cab.baseHalfW * 0.93 * gScale,
      wTop: cab.baseHalfW * 0.85 * gScale,
      yBottom: cab.baseY - 0.02,
      yMid: cab.baseY + 0.02,
      yShoulder: cab.baseY + 0.05,
      yCenter: cab.baseY + 0.06,
    },
    {
      z: cab.zRoofBack,
      wBottom: cab.baseHalfW * 0.94 * gScale,
      wMid: cab.baseHalfW * 0.82 * gScale,
      wShoulder: cab.roofHalfW * 0.97 * gScale,
      wTop: cab.roofHalfW * 0.86 * gScale,
      yBottom: cab.baseY - 0.02,
      yMid: (cab.baseY + cab.roofY) * 0.52,
      yShoulder: cab.roofY - 0.055,
      yCenter: cab.roofY - 0.018,
    },
    {
      z: (cab.zRoofBack + cab.zRoofFront) * 0.5,
      wBottom: cab.baseHalfW * 0.95 * gScale,
      wMid: cab.baseHalfW * 0.84 * gScale,
      wShoulder: cab.roofHalfW * 0.99 * gScale,
      wTop: cab.roofHalfW * 0.88 * gScale,
      yBottom: cab.baseY - 0.02,
      yMid: (cab.baseY + cab.roofY) * 0.54,
      yShoulder: cab.roofY - 0.045,
      yCenter: cab.roofY - 0.004,
    },
    {
      z: cab.zRoofFront,
      wBottom: cab.baseHalfW * 0.94 * gScale,
      wMid: cab.baseHalfW * 0.82 * gScale,
      wShoulder: cab.roofHalfW * 0.96 * gScale,
      wTop: cab.roofHalfW * 0.85 * gScale,
      yBottom: cab.baseY - 0.02,
      yMid: (cab.baseY + cab.roofY) * 0.50,
      yShoulder: cab.roofY - 0.06,
      yCenter: cab.roofY - 0.022,
    },
    {
      z: cab.zFront - 0.03,
      wBottom: cab.baseHalfW * 0.91 * gScale,
      wMid: cab.baseHalfW * 0.89 * gScale,
      wShoulder: cab.baseHalfW * 0.85 * gScale,
      wTop: cab.baseHalfW * 0.78 * gScale,
      yBottom: cab.baseY - 0.04,
      yMid: cab.baseY,
      yShoulder: cab.baseY + 0.03,
      yCenter: cab.baseY + 0.045,
    },
  ];
  const canopyGeo = createLoftedBodyGeometry(glassStations, disposables);
  const canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
  bodyGroup.add(canopyMesh);

  // 2. Continuous Curved Domed Roof Shell (Lofted with smooth cross-car camber + front/rear crown!)
  const roofStations: LoftStation[] = [
    {
      z: cab.zRoofBack - 0.05,
      wBottom: cab.roofHalfW * 0.94,
      wMid: cab.roofHalfW * 0.98,
      wShoulder: cab.roofHalfW * 0.94,
      wTop: cab.roofHalfW * 0.74,
      yBottom: cab.roofY - 0.072,
      yMid: cab.roofY - 0.056,
      yShoulder: cab.roofY - 0.042,
      yCenter: cab.roofY - 0.012,
    },
    {
      z: cab.zRoofBack + 0.14,
      wBottom: cab.roofHalfW * 0.98,
      wMid: cab.roofHalfW * 1.03,
      wShoulder: cab.roofHalfW * 0.99,
      wTop: cab.roofHalfW * 0.78,
      yBottom: cab.roofY - 0.052,
      yMid: cab.roofY - 0.038,
      yShoulder: cab.roofY - 0.024,
      yCenter: cab.roofY + 0.012,
    },
    {
      z: (cab.zRoofBack + cab.zRoofFront) * 0.5,
      wBottom: cab.roofHalfW * 0.99,
      wMid: cab.roofHalfW * 1.04,
      wShoulder: cab.roofHalfW * 1.00,
      wTop: cab.roofHalfW * 0.78,
      yBottom: cab.roofY - 0.044,
      yMid: cab.roofY - 0.030,
      yShoulder: cab.roofY - 0.016,
      yCenter: cab.roofY + 0.024,
    },
    {
      z: cab.zRoofFront - 0.12,
      wBottom: cab.roofHalfW * 0.96,
      wMid: cab.roofHalfW * 1.01,
      wShoulder: cab.roofHalfW * 0.97,
      wTop: cab.roofHalfW * 0.76,
      yBottom: cab.roofY - 0.054,
      yMid: cab.roofY - 0.040,
      yShoulder: cab.roofY - 0.028,
      yCenter: cab.roofY + 0.008,
    },
    {
      z: cab.zRoofFront + 0.06,
      wBottom: cab.roofHalfW * 0.92,
      wMid: cab.roofHalfW * 0.96,
      wShoulder: cab.roofHalfW * 0.92,
      wTop: cab.roofHalfW * 0.70,
      yBottom: cab.roofY - 0.076,
      yMid: cab.roofY - 0.062,
      yShoulder: cab.roofY - 0.050,
      yCenter: cab.roofY - 0.022,
    },
  ];
  const roofShellGeo = createLoftedBodyGeometry(roofStations, disposables);
  const roofShell = new THREE.Mesh(roofShellGeo, roofMat);
  roofShell.castShadow = true;
  roofShell.receiveShadow = true;
  bodyGroup.add(roofShell);

  // Dark matte interior roof headliner panel tucked underneath so Cockpit Cam has an authentic dark ceiling!
  const headlinerGeo = new THREE.BoxGeometry(
    cab.roofHalfW * 1.72,
    0.025,
    Math.max(0.4, cab.zRoofFront - cab.zRoofBack)
  );
  disposables.geometries.push(headlinerGeo);
  const headliner = new THREE.Mesh(headlinerGeo, darkTrimMat);
  headliner.position.set(0, cab.roofY - 0.038, (cab.zRoofBack + cab.zRoofFront) * 0.5);
  bodyGroup.add(headliner);

  // Helper to build solid structural swept beams (box-section pillars, NOT skinny toothpicks!)
  const beamGeo = new THREE.BoxGeometry(1, 1, 1);
  disposables.geometries.push(beamGeo);
  const upAxis = new THREE.Vector3(0, 1, 0);

  const addStructBeam = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    thickX: number,
    thickZ: number,
    mat: THREE.Material
  ): void => {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 0.005) return;
    const mesh = new THREE.Mesh(beamGeo, mat);
    mesh.position.copy(p0).addScaledVector(dir, 0.5);
    mesh.scale.set(thickX, len + 0.03, thickZ);
    mesh.quaternion.setFromUnitVectors(upAxis, dir.normalize());
    mesh.castShadow = true;
    bodyGroup.add(mesh);
  };

  // Helper to build solid tapered 3D C-Pillar / Fastback Sail Panels that bridge roof -> rear fender cleanly!
  const buildSailPanel = (sign: number, mat: THREE.Material): void => {
    const sailTopRear = new THREE.Vector3(sign * cab.roofHalfW * 0.99, cab.roofY - 0.04, cab.zRoofBack - 0.04);
    const sailTopFront = new THREE.Vector3(
      sign * cab.roofHalfW * 1.00,
      cab.roofY - 0.035,
      cab.zRoofBack + (style === 'hypercar' ? 0.16 : 0.24)
    );
    const sailBotRear = new THREE.Vector3(sign * cab.baseHalfW * 0.99, cab.baseY - 0.01, cab.zBack + 0.02);
    const sailBotFront = new THREE.Vector3(
      sign * cab.baseHalfW * 0.98,
      cab.baseY - 0.01,
      cab.zBack + (style === 'hypercar' ? 0.34 : 0.44)
    );

    const thick = 0.055;
    const inset = -sign * thick;
    const v = [
      // Outer face (0..3)
      sailTopRear,
      sailTopFront,
      sailBotFront,
      sailBotRear,
      // Inner face (4..7)
      new THREE.Vector3(sailTopRear.x + inset, sailTopRear.y - 0.01, sailTopRear.z),
      new THREE.Vector3(sailTopFront.x + inset, sailTopFront.y - 0.01, sailTopFront.z),
      new THREE.Vector3(sailBotFront.x + inset, sailBotFront.y, sailBotFront.z),
      new THREE.Vector3(sailBotRear.x + inset, sailBotRear.y, sailBotRear.z),
    ];

    const posArr: number[] = [];
    for (const pt of v) posArr.push(pt.x, pt.y, pt.z);
    // Outward winding depends on sign (+1 left vs -1 right)
    const idx =
      sign > 0
        ? [
            0, 1, 2, 0, 2, 3, // outer (+X)
            4, 6, 5, 4, 7, 6, // inner
            0, 3, 7, 0, 7, 4, // rear edge
            1, 5, 6, 1, 6, 2, // front edge
            0, 4, 5, 0, 5, 1, // top
          ]
        : [
            0, 2, 1, 0, 3, 2, // outer (-X)
            4, 5, 6, 4, 6, 7, // inner
            0, 7, 3, 0, 4, 7, // rear edge
            1, 6, 5, 1, 2, 6, // front edge
            0, 5, 4, 0, 1, 5, // top
          ];

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    disposables.geometries.push(geo);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bodyGroup.add(mesh);
  };

  for (const sign of [-1, 1]) {
    const aPillarMat = style === 'gtr' ? darkTrimMat : paintMat;
    const cSailMat = style === 'hypercar' ? roofMat : paintMat;

    // Solid sculpted A-pillar connecting door shoulder smoothly into curved front roof header
    addStructBeam(
      new THREE.Vector3(sign * cab.baseHalfW * 0.91, cab.baseY - 0.02, cab.zFront - 0.02),
      new THREE.Vector3(sign * cab.roofHalfW * 0.96, cab.roofY - 0.048, cab.zRoofFront + 0.02),
      0.052,
      0.068,
      aPillarMat
    );

    // Side Cant Rail (continuous upper door frame connecting A-pillar top to C-pillar sail)
    addStructBeam(
      new THREE.Vector3(sign * cab.roofHalfW * 0.98, cab.roofY - 0.045, cab.zRoofFront + 0.02),
      new THREE.Vector3(sign * cab.roofHalfW * 0.99, cab.roofY - 0.042, cab.zRoofBack - 0.02),
      0.056,
      0.056,
      roofMat
    );

    // Sleek recessed glossy black B-pillar door-glass divider
    addStructBeam(
      new THREE.Vector3(sign * cab.baseHalfW * 0.93, cab.baseY, (cab.zRoofFront + cab.zRoofBack) * 0.5 - 0.06),
      new THREE.Vector3(sign * cab.roofHalfW * 0.97, cab.roofY - 0.045, (cab.zRoofFront + cab.zRoofBack) * 0.5 - 0.02),
      0.032,
      0.078,
      darkTrimMat
    );

    // Wide sculpted C-pillar / fastback sail panel seamlessly tying roof into rear haunch!
    buildSailPanel(sign, cSailMat);

    // Dark window beltline molding sealing side glass smoothly into body shoulder
    addStructBeam(
      new THREE.Vector3(sign * cab.baseHalfW * 0.94, cab.baseY + 0.005, cab.zFront - 0.04),
      new THREE.Vector3(sign * cab.baseHalfW * 0.95, cab.baseY + 0.015, cab.zBack + 0.04),
      0.036,
      0.038,
      darkTrimMat
    );
  }

  // Front Windshield Header Bar + Rear Glass Header Bar (sealing the roof crown cleanly!)
  addStructBeam(
    new THREE.Vector3(-cab.roofHalfW * 0.96, cab.roofY - 0.048, cab.zRoofFront + 0.02),
    new THREE.Vector3(cab.roofHalfW * 0.96, cab.roofY - 0.048, cab.zRoofFront + 0.02),
    0.048,
    0.072,
    roofMat
  );
  addStructBeam(
    new THREE.Vector3(-cab.roofHalfW * 0.98, cab.roofY - 0.044, cab.zRoofBack - 0.03),
    new THREE.Vector3(cab.roofHalfW * 0.98, cab.roofY - 0.044, cab.zRoofBack - 0.03),
    0.048,
    0.072,
    roofMat
  );
  // Windshield base cowl trim strip (prevents any light leak at windshield bottom!)
  addStructBeam(
    new THREE.Vector3(-cab.baseHalfW * 0.90, cab.baseY - 0.005, cab.zFront - 0.02),
    new THREE.Vector3(cab.baseHalfW * 0.90, cab.baseY - 0.005, cab.zFront - 0.02),
    0.055,
    0.09,
    darkTrimMat
  );
}

// ---------------------------------------------------------------------------
// Bespoke Body Station Profiles for All 5 Iconic Cars
// ---------------------------------------------------------------------------

function buildBaseHullStations(spec: CarSpec): LoftStation[] {
  const hL = spec.length * 0.5;
  const hW = spec.width * 0.5;
  const hWB = spec.wheelbase * 0.5;
  const s = spec.bodyStyle;

  if (s === 'hypercar') {
    return [
      { z: -hL, wBottom: hW * 0.80, wMid: hW * 0.90, wShoulder: hW * 0.86, wTop: hW * 0.66, yBottom: 0.22, yMid: 0.56, yShoulder: 0.80, yCenter: 0.83 },
      { z: -hL + 0.32, wBottom: hW * 0.90, wMid: hW * 0.98, wShoulder: hW * 0.95, wTop: hW * 0.74, yBottom: 0.16, yMid: 0.56, yShoulder: 0.85, yCenter: 0.89 },
      { z: -hWB - 0.15, wBottom: hW * 0.94, wMid: hW * 1.00, wShoulder: hW * 0.98, wTop: hW * 0.76, yBottom: 0.15, yMid: 0.58, yShoulder: 0.87, yCenter: 0.90 },
      { z: -hWB + 0.52, wBottom: hW * 0.91, wMid: hW * 0.96, wShoulder: hW * 0.92, wTop: hW * 0.72, yBottom: 0.14, yMid: 0.54, yShoulder: 0.84, yCenter: 0.86 },
      { z: 0.0, wBottom: hW * 0.86, wMid: hW * 0.90, wShoulder: hW * 0.86, wTop: hW * 0.70, yBottom: 0.14, yMid: 0.48, yShoulder: 0.78, yCenter: 0.79 },
      { z: hWB - 0.55, wBottom: hW * 0.89, wMid: hW * 0.94, wShoulder: hW * 0.90, wTop: hW * 0.68, yBottom: 0.14, yMid: 0.49, yShoulder: 0.77, yCenter: 0.74 },
      { z: hWB + 0.12, wBottom: hW * 0.90, wMid: hW * 0.96, wShoulder: hW * 0.92, wTop: hW * 0.65, yBottom: 0.15, yMid: 0.48, yShoulder: 0.75, yCenter: 0.68 },
      { z: hL - 0.46, wBottom: hW * 0.86, wMid: hW * 0.90, wShoulder: hW * 0.80, wTop: hW * 0.56, yBottom: 0.15, yMid: 0.42, yShoulder: 0.58, yCenter: 0.55 },
      { z: hL - 0.12, wBottom: hW * 0.74, wMid: hW * 0.78, wShoulder: hW * 0.68, wTop: hW * 0.44, yBottom: 0.16, yMid: 0.34, yShoulder: 0.44, yCenter: 0.43 },
      { z: hL, wBottom: hW * 0.58, wMid: hW * 0.62, wShoulder: hW * 0.52, wTop: hW * 0.34, yBottom: 0.18, yMid: 0.28, yShoulder: 0.35, yCenter: 0.35 },
    ];
  }

  if (s === 'gt3') {
    return [
      { z: -hL, wBottom: hW * 0.80, wMid: hW * 0.90, wShoulder: hW * 0.85, wTop: hW * 0.66, yBottom: 0.24, yMid: 0.56, yShoulder: 0.83, yCenter: 0.87 },
      { z: -hL + 0.34, wBottom: hW * 0.90, wMid: hW * 0.99, wShoulder: hW * 0.95, wTop: hW * 0.74, yBottom: 0.17, yMid: 0.58, yShoulder: 0.88, yCenter: 0.91 },
      { z: -hWB, wBottom: hW * 0.95, wMid: hW * 1.01, wShoulder: hW * 0.97, wTop: hW * 0.75, yBottom: 0.16, yMid: 0.60, yShoulder: 0.90, yCenter: 0.92 },
      { z: -0.30, wBottom: hW * 0.88, wMid: hW * 0.92, wShoulder: hW * 0.88, wTop: hW * 0.72, yBottom: 0.16, yMid: 0.54, yShoulder: 0.84, yCenter: 0.85 },
      { z: 0.55, wBottom: hW * 0.88, wMid: hW * 0.92, wShoulder: hW * 0.87, wTop: hW * 0.70, yBottom: 0.16, yMid: 0.54, yShoulder: 0.82, yCenter: 0.79 },
      { z: hWB, wBottom: hW * 0.92, wMid: hW * 0.98, wShoulder: hW * 0.93, wTop: hW * 0.65, yBottom: 0.16, yMid: 0.54, yShoulder: 0.80, yCenter: 0.74 },
      { z: hL - 0.50, wBottom: hW * 0.88, wMid: hW * 0.93, wShoulder: hW * 0.84, wTop: hW * 0.58, yBottom: 0.16, yMid: 0.46, yShoulder: 0.68, yCenter: 0.63 },
      { z: hL - 0.14, wBottom: hW * 0.76, wMid: hW * 0.80, wShoulder: hW * 0.70, wTop: hW * 0.48, yBottom: 0.17, yMid: 0.38, yShoulder: 0.52, yCenter: 0.50 },
      { z: hL, wBottom: hW * 0.62, wMid: hW * 0.66, wShoulder: hW * 0.56, wTop: hW * 0.36, yBottom: 0.19, yMid: 0.32, yShoulder: 0.42, yCenter: 0.41 },
    ];
  }

  if (s === 'rx7') {
    return [
      { z: -hL, wBottom: hW * 0.80, wMid: hW * 0.88, wShoulder: hW * 0.82, wTop: hW * 0.64, yBottom: 0.22, yMid: 0.54, yShoulder: 0.79, yCenter: 0.83 },
      { z: -hL + 0.32, wBottom: hW * 0.90, wMid: hW * 0.98, wShoulder: hW * 0.91, wTop: hW * 0.70, yBottom: 0.16, yMid: 0.56, yShoulder: 0.84, yCenter: 0.86 },
      { z: -hWB + 0.05, wBottom: hW * 0.95, wMid: hW * 1.01, wShoulder: hW * 0.96, wTop: hW * 0.72, yBottom: 0.15, yMid: 0.58, yShoulder: 0.86, yCenter: 0.87 },
      { z: -0.25, wBottom: hW * 0.86, wMid: hW * 0.90, wShoulder: hW * 0.85, wTop: hW * 0.68, yBottom: 0.15, yMid: 0.52, yShoulder: 0.80, yCenter: 0.82 },
      { z: 0.48, wBottom: hW * 0.86, wMid: hW * 0.90, wShoulder: hW * 0.85, wTop: hW * 0.68, yBottom: 0.15, yMid: 0.52, yShoulder: 0.80, yCenter: 0.80 },
      { z: hWB, wBottom: hW * 0.94, wMid: hW * 1.00, wShoulder: hW * 0.94, wTop: hW * 0.68, yBottom: 0.15, yMid: 0.53, yShoulder: 0.78, yCenter: 0.75 },
      { z: hL - 0.50, wBottom: hW * 0.88, wMid: hW * 0.93, wShoulder: hW * 0.84, wTop: hW * 0.62, yBottom: 0.16, yMid: 0.46, yShoulder: 0.66, yCenter: 0.64 },
      { z: hL - 0.14, wBottom: hW * 0.78, wMid: hW * 0.82, wShoulder: hW * 0.72, wTop: hW * 0.52, yBottom: 0.17, yMid: 0.39, yShoulder: 0.54, yCenter: 0.53 },
      { z: hL, wBottom: hW * 0.66, wMid: hW * 0.70, wShoulder: hW * 0.60, wTop: hW * 0.42, yBottom: 0.19, yMid: 0.33, yShoulder: 0.44, yCenter: 0.44 },
    ];
  }

  if (s === 'ae86') {
    return [
      { z: -hL, wBottom: hW * 0.88, wMid: hW * 0.94, wShoulder: hW * 0.90, wTop: hW * 0.78, yBottom: 0.22, yMid: 0.52, yShoulder: 0.84, yCenter: 0.86 },
      { z: -hL + 0.22, wBottom: hW * 0.93, wMid: hW * 0.97, wShoulder: hW * 0.94, wTop: hW * 0.82, yBottom: 0.18, yMid: 0.54, yShoulder: 0.86, yCenter: 0.88 },
      { z: -hWB, wBottom: hW * 0.95, wMid: hW * 0.99, wShoulder: hW * 0.96, wTop: hW * 0.84, yBottom: 0.17, yMid: 0.55, yShoulder: 0.86, yCenter: 0.88 },
      { z: 0.0, wBottom: hW * 0.93, wMid: hW * 0.96, wShoulder: hW * 0.93, wTop: hW * 0.82, yBottom: 0.17, yMid: 0.54, yShoulder: 0.85, yCenter: 0.87 },
      { z: hWB, wBottom: hW * 0.95, wMid: hW * 0.99, wShoulder: hW * 0.94, wTop: hW * 0.80, yBottom: 0.17, yMid: 0.52, yShoulder: 0.80, yCenter: 0.82 },
      { z: hL - 0.44, wBottom: hW * 0.92, wMid: hW * 0.95, wShoulder: hW * 0.90, wTop: hW * 0.76, yBottom: 0.18, yMid: 0.48, yShoulder: 0.70, yCenter: 0.72 },
      { z: hL - 0.10, wBottom: hW * 0.88, wMid: hW * 0.91, wShoulder: hW * 0.86, wTop: hW * 0.72, yBottom: 0.19, yMid: 0.44, yShoulder: 0.61, yCenter: 0.62 },
      { z: hL, wBottom: hW * 0.82, wMid: hW * 0.85, wShoulder: hW * 0.80, wTop: hW * 0.66, yBottom: 0.21, yMid: 0.40, yShoulder: 0.55, yCenter: 0.56 },
    ];
  }

  // Default: 'gtr' — Nissan GT-R R35 NISMO
  return [
    { z: -hL, wBottom: hW * 0.85, wMid: hW * 0.93, wShoulder: hW * 0.89, wTop: hW * 0.73, yBottom: 0.22, yMid: 0.58, yShoulder: 0.92, yCenter: 0.95 },
    { z: -hL + 0.34, wBottom: hW * 0.92, wMid: hW * 0.98, wShoulder: hW * 0.95, wTop: hW * 0.78, yBottom: 0.17, yMid: 0.60, yShoulder: 0.94, yCenter: 0.97 },
    { z: -hWB, wBottom: hW * 0.95, wMid: hW * 1.00, wShoulder: hW * 0.97, wTop: hW * 0.80, yBottom: 0.16, yMid: 0.61, yShoulder: 0.94, yCenter: 0.97 },
    { z: -0.15, wBottom: hW * 0.91, wMid: hW * 0.95, wShoulder: hW * 0.91, wTop: hW * 0.76, yBottom: 0.16, yMid: 0.57, yShoulder: 0.90, yCenter: 0.92 },
    { z: 0.65, wBottom: hW * 0.91, wMid: hW * 0.95, wShoulder: hW * 0.91, wTop: hW * 0.76, yBottom: 0.16, yMid: 0.57, yShoulder: 0.89, yCenter: 0.91 },
    { z: hWB, wBottom: hW * 0.94, wMid: hW * 1.00, wShoulder: hW * 0.95, wTop: hW * 0.76, yBottom: 0.16, yMid: 0.56, yShoulder: 0.86, yCenter: 0.87 },
    { z: hL - 0.50, wBottom: hW * 0.91, wMid: hW * 0.95, wShoulder: hW * 0.88, wTop: hW * 0.70, yBottom: 0.16, yMid: 0.50, yShoulder: 0.76, yCenter: 0.77 },
    { z: hL - 0.14, wBottom: hW * 0.84, wMid: hW * 0.88, wShoulder: hW * 0.80, wTop: hW * 0.62, yBottom: 0.17, yMid: 0.44, yShoulder: 0.66, yCenter: 0.67 },
    { z: hL, wBottom: hW * 0.74, wMid: hW * 0.78, wShoulder: hW * 0.70, wTop: hW * 0.54, yBottom: 0.19, yMid: 0.39, yShoulder: 0.56, yCenter: 0.57 },
  ];
}

interface CabinConfig {
  zBack: number;
  zRoofBack: number;
  zRoofFront: number;
  zFront: number;
  baseY: number;
  roofY: number;
  baseHalfW: number;
  roofHalfW: number;
}

function buildCabinConfig(spec: CarSpec): CabinConfig {
  const hL = spec.length * 0.5;
  const hW = spec.width * 0.5;
  switch (spec.bodyStyle) {
    case 'hypercar':
      return {
        zBack: -hL + 1.02,
        zRoofBack: -0.42,
        zRoofFront: 0.44,
        zFront: 1.38,
        baseY: 0.78,
        roofY: spec.height + 0.02,
        baseHalfW: hW * 0.75,
        roofHalfW: hW * 0.55,
      };
    case 'gt3':
      return {
        zBack: -hL + 0.52,
        zRoofBack: -0.56,
        zRoofFront: 0.36,
        zFront: 1.08,
        baseY: 0.84,
        roofY: spec.height,
        baseHalfW: hW * 0.76,
        roofHalfW: hW * 0.57,
      };
    case 'rx7':
      return {
        zBack: -hL + 0.54,
        zRoofBack: -0.60,
        zRoofFront: 0.22,
        zFront: 0.94,
        baseY: 0.80,
        roofY: spec.height + 0.01,
        baseHalfW: hW * 0.75,
        roofHalfW: hW * 0.56,
      };
    case 'ae86':
      return {
        zBack: -hL + 0.22,
        zRoofBack: -0.82,
        zRoofFront: 0.36,
        zFront: 0.98,
        baseY: 0.84,
        roofY: spec.height,
        baseHalfW: hW * 0.83,
        roofHalfW: hW * 0.68,
      };
    case 'gtr':
    default:
      return {
        zBack: -hL + 0.64,
        zRoofBack: -0.64,
        zRoofFront: 0.34,
        zFront: 1.06,
        baseY: 0.89,
        roofY: spec.height,
        baseHalfW: hW * 0.78,
        roofHalfW: hW * 0.60,
      };
  }
}

// ---------------------------------------------------------------------------
// Detailed Wheel, Glowing Ceramic Brake & Tire-Contact AO Assembly
// ---------------------------------------------------------------------------

function buildDetailedWheel(
  spec: CarSpec,
  id: 'fl' | 'fr' | 'rl' | 'rr',
  isLeft: boolean,
  hubHalfTrack: number,
  tireWidth: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  caliperMat: THREE.Material,
  rotorTex: THREE.Texture,
  shadowTex: THREE.Texture,
  disposables: Disposables
): WheelRig {
  const r = spec.wheelRadius;
  const isFront = id === 'fl' || id === 'fr';
  const halfWB = spec.wheelbase * 0.5;

  const baseX = isLeft ? hubHalfTrack : -hubHalfTrack;
  const baseY = r;
  const baseZ = isFront ? halfWB : -halfWB;
  const outwardSign = isLeft ? 1 : -1;

  const steerPivot = new THREE.Group();
  steerPivot.position.set(baseX, baseY, baseZ);

  const spinGroup = new THREE.Group();
  steerPivot.add(spinGroup);

  // Sculpted low-profile rubber tire via LatheGeometry
  const rimR = r * 0.70;
  const hw = tireWidth * 0.5;
  const tireProfile = [
    new THREE.Vector2(rimR, -hw * 0.88),
    new THREE.Vector2(r * 0.95, -hw),
    new THREE.Vector2(r, -hw * 0.82),
    new THREE.Vector2(r, hw * 0.82),
    new THREE.Vector2(r * 0.95, hw),
    new THREE.Vector2(rimR, hw * 0.88),
    new THREE.Vector2(rimR * 0.93, hw * 0.80),
    new THREE.Vector2(rimR * 0.93, -hw * 0.80),
    new THREE.Vector2(rimR, -hw * 0.88),
  ];
  const tireGeo = new THREE.LatheGeometry(tireProfile, 26);
  tireGeo.rotateZ(Math.PI / 2);
  disposables.geometries.push(tireGeo);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spinGroup.add(tireMesh);

  // Deep-dish Alloy Rim Barrel
  const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, tireWidth * 0.84, 24, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  disposables.geometries.push(barrelGeo);
  const barrelMesh = new THREE.Mesh(barrelGeo, rimMat);
  spinGroup.add(barrelMesh);

  // Polished outer rim lip ring
  const lipMat = new THREE.MeshStandardMaterial({
    color: spec.bodyStyle === 'ae86' || spec.bodyStyle === 'rx7' ? 0xeef3fa : 0xb4bfd0,
    metalness: 0.94,
    roughness: 0.14,
  });
  disposables.materials.push(lipMat);
  const lipGeo = new THREE.TorusGeometry(rimR * 0.985, 0.015, 8, 26);
  lipGeo.rotateY(Math.PI / 2);
  disposables.geometries.push(lipGeo);
  const lipMesh = new THREE.Mesh(lipGeo, lipMat);
  lipMesh.position.x = outwardSign * (hw * 0.88);
  spinGroup.add(lipMesh);

  // Style-specific Forged Alloy Spokes
  const spokeCount =
    spec.bodyStyle === 'rx7'
      ? 5
      : spec.bodyStyle === 'gtr'
        ? 6
        : spec.bodyStyle === 'ae86'
          ? 8
          : spec.bodyStyle === 'hypercar'
            ? 5
            : 10;

  const spokeX = outwardSign * (hw * 0.62);
  const isYSpoke = spec.bodyStyle === 'hypercar' || spec.bodyStyle === 'gtr';

  const spokeGeo = new THREE.BoxGeometry(
    0.028,
    rimR * 0.86,
    spec.bodyStyle === 'rx7' || spec.bodyStyle === 'ae86' ? 0.044 : 0.025
  );
  disposables.geometries.push(spokeGeo);

  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    if (isYSpoke) {
      for (const spread of [-0.14, 0.14]) {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        const sa = a + spread;
        spoke.position.set(
          spokeX,
          Math.cos(sa) * rimR * 0.46,
          Math.sin(sa) * rimR * 0.46
        );
        spoke.rotation.x = -sa;
        spinGroup.add(spoke);
      }
    } else {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.position.set(
        spokeX,
        Math.cos(a) * rimR * 0.46,
        Math.sin(a) * rimR * 0.46
      );
      spoke.rotation.x = -a;
      spinGroup.add(spoke);
    }
  }

  // Center Hub Cap / Center-Lock Motorsport Nut
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.24, rimR * 0.28, 0.064, 14);
  hubGeo.rotateZ(Math.PI / 2);
  disposables.geometries.push(hubGeo);
  const hubMesh = new THREE.Mesh(hubGeo, spec.bodyStyle === 'gt3' ? caliperMat : lipMat);
  hubMesh.position.x = outwardSign * (hw * 0.70);
  spinGroup.add(hubMesh);

  // Gleaming Cross-Drilled Carbon-Ceramic Brake Disc Rotor (shines in Garage & glows blazing cherry-orange on braking!)
  const rotorMat = new THREE.MeshStandardMaterial({
    map: rotorTex,
    color: 0xc2cbd8,
    metalness: 0.88,
    roughness: 0.22,
    emissive: new THREE.Color(0xff2800),
    emissiveIntensity: 0.0,
  });
  disposables.materials.push(rotorMat);

  const rotorR = rimR * 0.80;
  const rotorGeo = new THREE.CylinderGeometry(rotorR, rotorR, 0.034, 22);
  rotorGeo.rotateZ(Math.PI / 2);
  disposables.geometries.push(rotorGeo);
  const rotorMesh = new THREE.Mesh(rotorGeo, rotorMat);
  rotorMesh.position.x = outwardSign * (hw * 0.28);
  spinGroup.add(rotorMesh);

  // Fixed Painted Performance Brake Caliper (Brembo / PCCB, never spins!)
  const caliperGeo = new THREE.BoxGeometry(0.072, rotorR * 0.82, rotorR * 0.46);
  disposables.geometries.push(caliperGeo);
  const caliperMesh = new THREE.Mesh(caliperGeo, caliperMat);
  caliperMesh.position.set(
    outwardSign * (hw * 0.36),
    rotorR * 0.26,
    isFront ? -rotorR * 0.66 : rotorR * 0.66
  );
  steerPivot.add(caliperMesh);

  // Subtle Per-Wheel Tire-Contact AO Disc (grounds each tire solidly onto tarmac!)
  const aoGeo = new THREE.PlaneGeometry(tireWidth * 2.15, r * 2.1);
  aoGeo.rotateX(-Math.PI / 2);
  disposables.geometries.push(aoGeo);
  const contactAoMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  disposables.materials.push(contactAoMat);
  const aoDisc = new THREE.Mesh(aoGeo, contactAoMat);
  aoDisc.position.set(0, -r + 0.026, 0);
  steerPivot.add(aoDisc);

  return {
    id,
    isFront,
    baseX,
    baseY,
    baseZ,
    steerPivot,
    spinGroup,
    rotorMat,
    contactAoMat,
  };
}

// ---------------------------------------------------------------------------
// Exhaust Tip & Dual-Layer Plasma / Backfire Flame Factory
// ---------------------------------------------------------------------------

function createExhaustTipWithFlame(
  parent: THREE.Object3D,
  pos: THREE.Vector3,
  radius: number,
  isHex: boolean,
  titaniumMat: THREE.Material,
  darkMat: THREE.Material,
  disposables: Disposables,
  exhaustTipsOut: THREE.Object3D[],
  flamesOut: ExhaustFlameRig[],
  phaseOffset: number
): void {
  const tipGroup = new THREE.Group();
  tipGroup.position.copy(pos);

  const radialSegs = isHex ? 6 : 14;
  const pipeGeo = new THREE.CylinderGeometry(radius, radius * 1.06, 0.22, radialSegs, 1, true);
  pipeGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(pipeGeo);
  const pipe = new THREE.Mesh(pipeGeo, titaniumMat);
  pipe.position.z = 0.07;
  tipGroup.add(pipe);

  const boreGeo = new THREE.CircleGeometry(radius * 0.88, radialSegs);
  boreGeo.rotateY(Math.PI);
  disposables.geometries.push(boreGeo);
  const bore = new THREE.Mesh(boreGeo, darkMat);
  bore.position.z = -0.02;
  tipGroup.add(bore);

  const outerGeo = new THREE.ConeGeometry(radius * 1.25, 0.85, 10, 1, true);
  outerGeo.rotateX(-Math.PI / 2);
  outerGeo.translate(0, 0, -0.44);
  disposables.geometries.push(outerGeo);

  const innerGeo = new THREE.ConeGeometry(radius * 0.65, 0.56, 8, 1, true);
  innerGeo.rotateX(-Math.PI / 2);
  innerGeo.translate(0, 0, -0.29);
  disposables.geometries.push(innerGeo);

  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xff5a00,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0x80e8ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.materials.push(outerMat, innerMat);

  const outer = new THREE.Mesh(outerGeo, outerMat);
  const inner = new THREE.Mesh(innerGeo, innerMat);
  outer.visible = false;
  inner.visible = false;
  tipGroup.add(outer, inner);

  parent.add(tipGroup);
  exhaustTipsOut.push(tipGroup);
  flamesOut.push({ outer, inner, outerMat, innerMat, phaseOffset });
}

// ---------------------------------------------------------------------------
// Primary Public Car Builder
// ---------------------------------------------------------------------------

export function buildCarRig(
  spec: CarSpec,
  tuning: TuningConfig,
  isPlayer = false
): CarMeshRig {
  const disposables: Disposables = {
    geometries: [],
    materials: [],
    textures: [],
  };

  const root = new THREE.Group();
  root.name = `Car_${spec.id}`;
  root.rotation.order = 'YXZ';

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'CarBodyGroup';
  root.add(bodyGroup);

  const hL = spec.length * 0.5;
  const hW = spec.width * 0.5;
  const hWB = spec.wheelbase * 0.5;
  const style: BodyStyle = spec.bodyStyle;

  // Flush motorsport wheel stance calculations (guaranteed 100% outside inner body well!)
  const frontTireW = style === 'ae86' ? 0.215 : 0.255;
  const rearTireW = style === 'ae86' ? 0.235 : 0.295;
  const frontHubHalfTrack = Math.max(spec.trackWidth * 0.5, hW - frontTireW * 0.46);
  const rearHubHalfTrack = Math.max(spec.trackWidth * 0.5, hW - rearTireW * 0.46);
  const frontInnerClearX = Math.max(0.42, frontHubHalfTrack - frontTireW * 0.5 - 0.065);
  const rearInnerClearX = Math.max(0.42, rearHubHalfTrack - rearTireW * 0.5 - 0.065);

  // Procedural textures
  const carbonTex = createCarbonFiberTextures(disposables);
  const shadowTex = createContactShadowTexture(disposables);
  const underglowTex = createUnderglowTexture(disposables);
  const roadBeamTex = createRoadGlowBeamTexture(disposables);
  const rotorTex = createBrakeRotorTexture(disposables);
  const dashTex = createCockpitDashTexture(spec, disposables);
  const plateTex = createJapaneseLicensePlateTexture(style, disposables);

  // Core AAA Materials
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(tuning.paintColor),
    metalness: 0.74,
    roughness: 0.19,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    sheenColor: new THREE.Color(tuning.secondaryColor),
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(tuning.secondaryColor),
    metalness: 0.48,
    roughness: 0.24,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
  });

  // Rich dark satin-gloss woven 2x2 twill carbon fiber (never tan cardboard!)
  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: carbonTex.map,
    bumpMap: carbonTex.bumpMap,
    bumpScale: 0.008,
    color: 0x3b4250,
    metalness: 0.18,
    roughness: 0.34,
    clearcoat: 0.82,
    clearcoatRoughness: 0.16,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0e1117,
    roughness: 0.72,
    metalness: 0.14,
  });

  // Matte Alcantara cockpit material (zero glare in Cockpit Cam!)
  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x11141a,
    roughness: 0.94,
    metalness: 0.04,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd4e2,
    roughness: 0.20,
    metalness: 0.92,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x9ab2d8,
    roughness: 0.18,
    metalness: 0.96,
    emissive: new THREE.Color(0x142646),
    emissiveIntensity: 0.32,
  });

  // FrontSide physical tinted glass (gleaming reflections outside, crystal clear inside Cockpit Cam!)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a1424,
    metalness: 0.12,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.50,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x13151a,
    roughness: 0.88,
    metalness: 0.05,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tuning.wheelColor),
    metalness: 0.84,
    roughness: 0.20,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(
      style === 'gt3'
        ? '#F2C511'
        : style === 'hypercar'
          ? '#FF5200'
          : style === 'rx7'
            ? '#E01E38'
            : '#E8142E'
    ),
    metalness: 0.45,
    roughness: 0.24,
  });

  // Refined jewel-like headlights (crisp bloom without messy white-out!)
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xeef5ff,
    emissive: new THREE.Color(style === 'ae86' ? 0xffdf9e : 0xeef6ff),
    emissiveIntensity: 1.6,
    roughness: 0.12,
  });

  const fogLightMat = new THREE.MeshStandardMaterial({
    color: 0xffd84a,
    emissive: new THREE.Color(0xffb400),
    emissiveIntensity: 1.8,
    roughness: 0.16,
  });

  // Deep saturated PURE RUBY-CRIMSON LED taillights (toneMapped: false preserves jewel ruby without ACES orange shift!)
  const tailLightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.35, 0.02, 0.06),
    toneMapped: false,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0x28303a,
    emissive: new THREE.Color(0xf4f8ff),
    emissiveIntensity: 0.0,
    roughness: 0.18,
  });

  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    emissiveMap: plateTex,
    emissive: new THREE.Color(0xfff4e0),
    emissiveIntensity: 0.16,
    roughness: 0.36,
    metalness: 0.18,
  });

  const roadBeamMat = new THREE.MeshBasicMaterial({
    map: roadBeamTex,
    color: style === 'ae86' ? 0xffe4a8 : 0xdff0ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.88,
  });

  const underglowMat = new THREE.MeshBasicMaterial({
    map: underglowTex,
    color: new THREE.Color(tuning.underglowColor),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.68,
  });

  disposables.materials.push(
    paintMat,
    accentMat,
    carbonMat,
    darkTrimMat,
    interiorMat,
    metalMat,
    titaniumMat,
    glassMat,
    tireMat,
    rimMat,
    caliperMat,
    headLightMat,
    fogLightMat,
    tailLightMat,
    reverseLightMat,
    plateMat,
    roadBeamMat,
    shadowMat,
    underglowMat
  );

  // -------------------------------------------------------------------------
  // 1. Sculpted Main Hull WITH True Wheel-Arch Cutouts (Zero Wheel Clipping!)
  // -------------------------------------------------------------------------
  const baseHullStations = buildBaseHullStations(spec);
  const hullStations = carveWheelArchCutouts(
    baseHullStations,
    spec,
    frontInnerClearX,
    rearInnerClearX
  );
  const hullGeo = createLoftedBodyGeometry(hullStations, disposables);
  const hullMesh = new THREE.Mesh(hullGeo, paintMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // Sculpted Painted Fender Eyebrow Arches + Open-Ended Dark Recessed Wheelhouse Liners
  const archInnerR = spec.wheelRadius + 0.042;
  const archOuterR = spec.wheelRadius + (style === 'rx7' ? 0.145 : 0.118);
  const eyebrowGeo = createFenderEyebrowGeometry(archInnerR, archOuterR, 0.095, disposables);

  // OPEN-ENDED (`openEnded = true`) dark arch liner curved cleanly OVER the tire (NEVER solid disc!)
  const archLinerFrontGeo = new THREE.CylinderGeometry(
    archInnerR + 0.012,
    archInnerR + 0.012,
    frontTireW + 0.08,
    18,
    1,
    true,
    0,
    Math.PI
  );
  archLinerFrontGeo.rotateZ(Math.PI / 2);
  archLinerFrontGeo.rotateX(-Math.PI / 2);

  const archLinerRearGeo = new THREE.CylinderGeometry(
    archInnerR + 0.012,
    archInnerR + 0.012,
    rearTireW + 0.08,
    18,
    1,
    true,
    0,
    Math.PI
  );
  archLinerRearGeo.rotateZ(Math.PI / 2);
  archLinerRearGeo.rotateX(-Math.PI / 2);

  // Inner wheel-well suspension backing disc strictly BEHIND the inner tire wall!
  const backingGeo = new THREE.CircleGeometry(archInnerR, 18);
  backingGeo.rotateY(Math.PI / 2);
  disposables.geometries.push(archLinerFrontGeo, archLinerRearGeo, backingGeo);

  const linerMat = new THREE.MeshStandardMaterial({
    color: 0x090b0f,
    roughness: 0.92,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  disposables.materials.push(linerMat);

  const wheelArchConfigs: Array<{ z: number; isFront: boolean; isLeft: boolean }> = [
    { z: hWB, isFront: true, isLeft: true },
    { z: hWB, isFront: true, isLeft: false },
    { z: -hWB, isFront: false, isLeft: true },
    { z: -hWB, isFront: false, isLeft: false },
  ];

  for (const cfg of wheelArchConfigs) {
    const sign = cfg.isLeft ? 1 : -1;
    const hubX = cfg.isFront ? frontHubHalfTrack : rearHubHalfTrack;
    const innerX = cfg.isFront ? frontInnerClearX : rearInnerClearX;

    // Open-ended dark upper arch liner arching cleanly over tire tread
    const liner = new THREE.Mesh(
      cfg.isFront ? archLinerFrontGeo : archLinerRearGeo,
      linerMat
    );
    liner.position.set(sign * (hubX - 0.03), spec.wheelRadius, cfg.z);
    bodyGroup.add(liner);

    // Dark wheelhouse inner backing wall strictly inboard of the tire
    const backing = new THREE.Mesh(backingGeo, linerMat);
    backing.position.set(sign * (innerX + 0.02), spec.wheelRadius, cfg.z);
    bodyGroup.add(backing);

    // Sculpted Fender Eyebrow Flare sitting cleanly OUTSIDE & ABOVE the tire
    const eyebrow = new THREE.Mesh(
      eyebrowGeo,
      style === 'ae86' ? darkTrimMat : paintMat
    );
    eyebrow.position.set(sign * (hW * 0.96), spec.wheelRadius, cfg.z);
    eyebrow.castShadow = true;
    bodyGroup.add(eyebrow);
  }

  // Sculpted Underbody Floor Pan + Carbon Front Splitter + Side Skirts + Multi-Strake Rear Diffuser
  const floorGeo = new THREE.BoxGeometry(spec.width * 0.72, 0.06, spec.length * 0.88);
  disposables.geometries.push(floorGeo);
  const floorMesh = new THREE.Mesh(floorGeo, darkTrimMat);
  floorMesh.position.set(0, 0.16, 0);
  bodyGroup.add(floorMesh);

  const splitterMat = style === 'ae86' ? darkTrimMat : carbonMat;
  const splitterGeo = new THREE.BoxGeometry(spec.width * 0.95, 0.042, 0.36);
  disposables.geometries.push(splitterGeo);
  const splitter = new THREE.Mesh(splitterGeo, splitterMat);
  splitter.position.set(0, 0.162, hL - 0.08);
  bodyGroup.add(splitter);

  // Side Aero Skirts spanning cleanly BETWEEN the front and rear wheel arches
  const skirtSpan = Math.max(0.8, spec.wheelbase - spec.wheelRadius * 2.55);
  const skirtGeo = new THREE.BoxGeometry(0.11, 0.055, skirtSpan);
  disposables.geometries.push(skirtGeo);
  for (const sign of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, splitterMat);
    skirt.position.set(sign * (hW * 0.93), 0.165, 0);
    bodyGroup.add(skirt);
  }

  // Sculpted Deep Rear Diffuser + Vertical Aero Strakes
  const diffBaseGeo = new THREE.BoxGeometry(spec.width * 0.82, 0.21, 0.28);
  disposables.geometries.push(diffBaseGeo);
  const diffBase = new THREE.Mesh(diffBaseGeo, style === 'ae86' ? darkTrimMat : carbonMat);
  diffBase.position.set(0, 0.24, -hL + 0.11);
  bodyGroup.add(diffBase);

  const finCount = style === 'hypercar' || style === 'gt3' ? 6 : 4;
  const finGeo = new THREE.BoxGeometry(0.024, 0.18, 0.30);
  disposables.geometries.push(finGeo);
  for (let i = 0; i < finCount; i++) {
    const u = finCount > 1 ? i / (finCount - 1) - 0.5 : 0;
    const fin = new THREE.Mesh(finGeo, style === 'ae86' ? darkTrimMat : carbonMat);
    fin.position.set(u * spec.width * 0.68, 0.23, -hL + 0.07);
    bodyGroup.add(fin);
  }

  // Recessed Door Handles on Both Doors
  const handleGeo = new THREE.BoxGeometry(0.028, 0.032, 0.14);
  disposables.geometries.push(handleGeo);
  for (const sign of [-1, 1]) {
    const handle = new THREE.Mesh(handleGeo, darkTrimMat);
    handle.position.set(sign * (hW * 0.94), 0.72, -0.18);
    bodyGroup.add(handle);
  }

  // -------------------------------------------------------------------------
  // 2. Seamless Sculpted Curved Greenhouse, Anchored Side Mirrors & AAA Cockpit
  // -------------------------------------------------------------------------
  const cab = buildCabinConfig(spec);
  const roofMat = style === 'gt3' || style === 'hypercar' ? carbonMat : paintMat;
  buildSculptedGreenhouse(
    bodyGroup,
    spec,
    cab,
    paintMat,
    roofMat,
    darkTrimMat,
    glassMat,
    disposables
  );

  // Sleek Physically-Anchored Aerodynamic Teardrop Side Mirrors (Zero Floating Bricks!)
  const mirrorBaseGeo = new THREE.BoxGeometry(0.075, 0.032, 0.085);
  const mirrorStalkGeo = new THREE.BoxGeometry(0.095, 0.024, 0.044);
  const mirrorCapGeo = new THREE.SphereGeometry(0.056, 12, 8);
  mirrorCapGeo.scale(1.18, 0.62, 0.85);
  const mirrorLensGeo = new THREE.PlaneGeometry(0.095, 0.048);
  mirrorLensGeo.rotateY(Math.PI);
  disposables.geometries.push(mirrorBaseGeo, mirrorStalkGeo, mirrorCapGeo, mirrorLensGeo);

  for (const sign of [-1, 1]) {
    const mirrorGroup = new THREE.Group();
    // Anchored DIRECTLY into the door shoulder beltline!
    mirrorGroup.position.set(sign * (cab.baseHalfW * 0.97), cab.baseY - 0.005, cab.zFront - 0.16);

    const base = new THREE.Mesh(mirrorBaseGeo, darkTrimMat);
    base.position.set(-sign * 0.015, 0, 0);

    const stalk = new THREE.Mesh(mirrorStalkGeo, darkTrimMat);
    stalk.position.set(sign * 0.042, 0.024, -0.01);
    stalk.rotation.z = sign * 0.42;

    const cap = new THREE.Mesh(
      mirrorCapGeo,
      style === 'gtr' ? accentMat : style === 'hypercar' || style === 'gt3' ? carbonMat : paintMat
    );
    cap.position.set(sign * 0.105, 0.048, -0.015);

    const lens = new THREE.Mesh(mirrorLensGeo, metalMat);
    lens.position.set(sign * 0.105, 0.048, -0.064);

    mirrorGroup.add(base, stalk, cap, lens);
    bodyGroup.add(mirrorGroup);
  }

  // --- AAA 3D Interior Cockpit (Glare-Free Alcantara, Unobstructed Digital Cluster, Paddles!) ---
  const isRHD = style === 'gtr' || style === 'rx7' || style === 'ae86';
  const driverX = isRHD ? -cab.baseHalfW * 0.42 : cab.baseHalfW * 0.42;
  const dashZ = cab.zFront - 0.24;
  const dashY = cab.baseY - 0.02;

  // Full-width sculpted matte-Alcantara dashboard deck + centered arched instrument binnacle cowl
  const dashTopGeo = new THREE.BoxGeometry(cab.baseHalfW * 1.76, 0.16, 0.46);
  // Symmetric upper semicircular arch: theta in [-PI/2, +PI/2] -> rotateX(-PI/2) puts arch cleanly on +Y!
  const cowlHoodGeo = new THREE.CylinderGeometry(
    0.20,
    0.21,
    0.24,
    18,
    1,
    true,
    -Math.PI / 2,
    Math.PI
  );
  cowlHoodGeo.rotateX(-Math.PI / 2);
  disposables.geometries.push(dashTopGeo, cowlHoodGeo);

  const dashMesh = new THREE.Mesh(dashTopGeo, interiorMat);
  dashMesh.position.set(0, dashY - 0.05, dashZ);
  bodyGroup.add(dashMesh);

  // Centered anti-glare motorsport instrument binnacle behind clusterMesh (zero screen occlusion!)
  const binnacleGeo = new THREE.BoxGeometry(0.38, 0.105, 0.22);
  disposables.geometries.push(binnacleGeo);
  const binnacle = new THREE.Mesh(binnacleGeo, interiorMat);
  binnacle.position.set(driverX, dashY + 0.048, dashZ - 0.04);
  const cowlArch = new THREE.Mesh(cowlHoodGeo, interiorMat);
  cowlArch.scale.set(1.0, 0.28, 1.0);
  cowlArch.position.set(driverX, dashY + 0.095, dashZ - 0.05);
  bodyGroup.add(binnacle, cowlArch);

  // Illuminated High-Res Digital Gauge Cluster (Positioned cleanly visible THROUGH/ABOVE the steering wheel!)
  const clusterMat = new THREE.MeshStandardMaterial({
    map: dashTex,
    emissiveMap: dashTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.15,
    roughness: 0.24,
  });
  disposables.materials.push(clusterMat);
  const clusterGeo = new THREE.PlaneGeometry(0.32, 0.10);
  clusterGeo.rotateY(Math.PI);
  disposables.geometries.push(clusterGeo);
  const clusterMesh = new THREE.Mesh(clusterGeo, clusterMat);
  clusterMesh.position.set(driverX, dashY + 0.056, dashZ - 0.175);
  bodyGroup.add(clusterMesh);

  // Progressive 7-LED RPM Shift-Light Bar crowning the binnacle (clearly visible above steering wheel!)
  const shiftLedMats: THREE.MeshStandardMaterial[] = [];
  const ledGeo = new THREE.BoxGeometry(0.026, 0.012, 0.012);
  disposables.geometries.push(ledGeo);
  for (let i = 0; i < 7; i++) {
    const ledColor = i < 3 ? 0x00ff88 : i < 5 ? 0xffbb00 : 0xff1634;
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x161a20,
      emissive: new THREE.Color(ledColor),
      emissiveIntensity: 0.06,
      roughness: 0.2,
    });
    disposables.materials.push(ledMat);
    shiftLedMats.push(ledMat);
    const led = new THREE.Mesh(ledGeo, ledMat);
    led.position.set(driverX + (3 - i) * 0.034, dashY + 0.122, dashZ - 0.165);
    bodyGroup.add(led);
  }

  // Sculpted Motorsport 3D Steering Wheel + Column + Twin Aluminum Shift Paddles!
  const steeringWheelPivot = new THREE.Group();
  // Placed ergonomically lower than the cluster center so upper arc frames the digital dash cleanly!
  steeringWheelPivot.position.set(driverX, dashY - 0.035, dashZ - 0.34);
  steeringWheelPivot.rotation.x = -0.22;

  const wheelRimGeo = new THREE.TorusGeometry(0.155, 0.017, 10, 28);
  const tdcGeo = new THREE.BoxGeometry(0.022, 0.042, 0.040);
  const swSpokeHGeo = new THREE.BoxGeometry(0.285, 0.024, 0.016);
  const swSpokeVGeo = new THREE.BoxGeometry(0.028, 0.145, 0.016);
  const swHubGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.044, 14);
  swHubGeo.rotateX(Math.PI / 2);
  const paddleGeo = new THREE.BoxGeometry(0.036, 0.095, 0.010);
  disposables.geometries.push(
    wheelRimGeo,
    tdcGeo,
    swSpokeHGeo,
    swSpokeVGeo,
    swHubGeo,
    paddleGeo
  );

  const wheelRim = new THREE.Mesh(wheelRimGeo, interiorMat);
  const tdcMarker = new THREE.Mesh(tdcGeo, accentMat);
  tdcMarker.position.set(0, 0.155, 0);
  const swH = new THREE.Mesh(swSpokeHGeo, metalMat);
  const swV = new THREE.Mesh(swSpokeVGeo, metalMat);
  swV.position.y = -0.075;
  const swHub = new THREE.Mesh(swHubGeo, darkTrimMat);
  const paddleL = new THREE.Mesh(paddleGeo, accentMat);
  paddleL.position.set(0.092, 0.032, 0.026);
  const paddleR = new THREE.Mesh(paddleGeo, accentMat);
  paddleR.position.set(-0.092, 0.032, 0.026);

  steeringWheelPivot.add(wheelRim, tdcMarker, swH, swV, swHub, paddleL, paddleR);
  bodyGroup.add(steeringWheelPivot);

  // Steering Column Shroud
  const colGeo = new THREE.CylinderGeometry(0.042, 0.052, 0.24, 10);
  colGeo.rotateX(Math.PI / 2);
  disposables.geometries.push(colGeo);
  const colMesh = new THREE.Mesh(colGeo, interiorMat);
  colMesh.position.set(driverX, dashY - 0.035, dashZ - 0.22);
  bodyGroup.add(colMesh);

  // Center Interior Rearview Mirror mounted to windshield header
  const intMirrorGeo = new THREE.BoxGeometry(0.18, 0.048, 0.028);
  disposables.geometries.push(intMirrorGeo);
  const intMirror = new THREE.Mesh(intMirrorGeo, darkTrimMat);
  intMirror.position.set(0, cab.roofY - 0.105, cab.zRoofFront - 0.02);
  bodyGroup.add(intMirror);

  // Twin Bolstered Racing Bucket Seats + Rear Rollcage X-Bracing
  const seatBackGeo = new THREE.BoxGeometry(0.36, 0.48, 0.09);
  const seatBaseGeo = new THREE.BoxGeometry(0.38, 0.09, 0.42);
  disposables.geometries.push(seatBackGeo, seatBaseGeo);
  for (const sx of [-cab.baseHalfW * 0.42, cab.baseHalfW * 0.42]) {
    const seatBack = new THREE.Mesh(seatBackGeo, interiorMat);
    seatBack.position.set(sx, cab.baseY - 0.04, cab.zRoofBack + 0.12);
    seatBack.rotation.x = -0.22;
    const seatBase = new THREE.Mesh(seatBaseGeo, interiorMat);
    seatBase.position.set(sx, cab.baseY - 0.26, cab.zRoofBack + 0.34);
    bodyGroup.add(seatBack, seatBase);
  }

  // Motorsport Rollcage X-Bars (visible through rear glass!)
  const cageMat = style === 'gt3' || style === 'gtr' ? accentMat : metalMat;
  const cageBarGeo = new THREE.CylinderGeometry(0.019, 0.019, 1.0, 8);
  disposables.geometries.push(cageBarGeo);
  const addCageBar = (p0: THREE.Vector3, p1: THREE.Vector3): void => {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const mesh = new THREE.Mesh(cageBarGeo, cageMat);
    mesh.position.copy(p0).addScaledVector(dir, 0.5);
    mesh.scale.set(1, dir.length(), 1);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    bodyGroup.add(mesh);
  };
  const cageZ = cab.zRoofBack + 0.02;
  addCageBar(
    new THREE.Vector3(-cab.roofHalfW * 0.80, cab.roofY - 0.09, cageZ),
    new THREE.Vector3(cab.roofHalfW * 0.80, cab.baseY - 0.16, cageZ)
  );
  addCageBar(
    new THREE.Vector3(cab.roofHalfW * 0.80, cab.roofY - 0.09, cageZ),
    new THREE.Vector3(-cab.roofHalfW * 0.80, cab.baseY - 0.16, cageZ)
  );

  // -------------------------------------------------------------------------
  // 3. Authentic Japanese Rear License Plate (Hero Rear 3/4 Detail!)
  // -------------------------------------------------------------------------
  const plateY = style === 'hypercar' ? 0.48 : style === 'ae86' ? 0.44 : 0.46;
  const plateBezelGeo = new THREE.BoxGeometry(0.36, 0.19, 0.032);
  const plateFaceGeo = new THREE.PlaneGeometry(0.33, 0.165);
  plateFaceGeo.rotateY(Math.PI); // Facing rearward (-Z)!
  disposables.geometries.push(plateBezelGeo, plateFaceGeo);

  const plateBezel = new THREE.Mesh(plateBezelGeo, darkTrimMat);
  plateBezel.position.set(0, plateY, -hL - 0.004);
  const plateFace = new THREE.Mesh(plateFaceGeo, plateMat);
  plateFace.position.set(0, plateY, -hL - 0.022);
  bodyGroup.add(plateBezel, plateFace);

  // -------------------------------------------------------------------------
  // 4. Bespoke Style Details: Lighting, Wings, Grilles, Exhausts & Aero!
  // -------------------------------------------------------------------------
  const exhaustTips: THREE.Object3D[] = [];
  const exhaustFlames: ExhaustFlameRig[] = [];
  let activeWingAssembly: THREE.Group | null = null;
  let activeWingBladePivot: THREE.Group | null = null;
  let activeWingBaseY = 0;
  let activeWingMaxLift = 0;
  const popupHeadlightPivots: THREE.Group[] = [];

  if (style === 'gtr') {
    // === NISSAN GT-R R35 NISMO ===
    const grilleGeo = new THREE.BoxGeometry(spec.width * 0.54, 0.28, 0.08);
    disposables.geometries.push(grilleGeo);
    const grille = new THREE.Mesh(grilleGeo, darkTrimMat);
    grille.position.set(0, 0.41, hL - 0.03);
    bodyGroup.add(grille);

    // Signature NISMO Crimson Front Lip & Side Skirt Pinstripe Accents
    const lipAccentGeo = new THREE.BoxGeometry(spec.width * 0.96, 0.026, 0.07);
    const skirtAccentGeo = new THREE.BoxGeometry(0.028, 0.024, skirtSpan);
    disposables.geometries.push(lipAccentGeo, skirtAccentGeo);
    const lipAccent = new THREE.Mesh(lipAccentGeo, accentMat);
    lipAccent.position.set(0, 0.18, hL + 0.07);
    bodyGroup.add(lipAccent);
    for (const sign of [-1, 1]) {
      const sa = new THREE.Mesh(skirtAccentGeo, accentMat);
      sa.position.set(sign * (hW * 0.985), 0.175, 0);
      bodyGroup.add(sa);
    }

    // Dual sculpted Carbon Hood NACA Vents
    const ventGeo = new THREE.BoxGeometry(0.22, 0.024, 0.38);
    disposables.geometries.push(ventGeo);
    for (const sign of [-1, 1]) {
      const vent = new THREE.Mesh(ventGeo, carbonMat);
      vent.position.set(sign * 0.36, 0.82, hL - 0.92);
      vent.rotation.x = 0.14;
      bodyGroup.add(vent);
    }

    // Jewel-like Recessed Smoked LED Headlights + Crisp Lightning DRL Blade
    const hlBucketGeo = new THREE.BoxGeometry(0.32, 0.11, 0.38);
    const hlBladeGeo = new THREE.BoxGeometry(0.26, 0.026, 0.30);
    const hlProjGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.05, 12);
    hlProjGeo.rotateX(Math.PI / 2);
    disposables.geometries.push(hlBucketGeo, hlBladeGeo, hlProjGeo);
    for (const sign of [-1, 1]) {
      const bucket = new THREE.Mesh(hlBucketGeo, darkTrimMat);
      bucket.position.set(sign * (hW * 0.67), 0.62, hL - 0.32);
      bucket.rotation.set(0.22, sign * 0.24, -sign * 0.12);
      const blade = new THREE.Mesh(hlBladeGeo, headLightMat);
      blade.position.set(sign * (hW * 0.68), 0.65, hL - 0.29);
      blade.rotation.set(0.22, sign * 0.24, -sign * 0.12);
      const proj = new THREE.Mesh(hlProjGeo, headLightMat);
      proj.position.set(sign * (hW * 0.63), 0.62, hL - 0.18);
      bodyGroup.add(bucket, blade, proj);
    }

    // ICONIC QUAD CIRCULAR RUBY-CRIMSON AFTERBURNER LED TAILLIGHTS in Deep Smoked Housing!
    const tailPanelGeo = new THREE.BoxGeometry(spec.width * 0.84, 0.25, 0.06);
    disposables.geometries.push(tailPanelGeo);
    const tailPanel = new THREE.Mesh(tailPanelGeo, darkTrimMat);
    tailPanel.position.set(0, 0.74, -hL + 0.01);
    bodyGroup.add(tailPanel);

    const outerBezelGeo = new THREE.TorusGeometry(0.098, 0.012, 8, 24);
    const innerBezelGeo = new THREE.TorusGeometry(0.076, 0.010, 8, 22);
    const outerRingGeo = new THREE.TorusGeometry(0.082, 0.022, 10, 24);
    const innerRingGeo = new THREE.TorusGeometry(0.062, 0.018, 10, 22);
    const coreDotGeo = new THREE.CircleGeometry(0.034, 16);
    coreDotGeo.rotateY(Math.PI);
    disposables.geometries.push(
      outerBezelGeo,
      innerBezelGeo,
      outerRingGeo,
      innerRingGeo,
      coreDotGeo
    );

    for (const sign of [-1, 1]) {
      const ob = new THREE.Mesh(outerBezelGeo, metalMat);
      ob.position.set(sign * 0.64, 0.75, -hL - 0.012);
      const ib = new THREE.Mesh(innerBezelGeo, metalMat);
      ib.position.set(sign * 0.44, 0.75, -hL - 0.012);
      const outerRing = new THREE.Mesh(outerRingGeo, tailLightMat);
      outerRing.position.set(sign * 0.64, 0.75, -hL - 0.018);
      const innerRing = new THREE.Mesh(innerRingGeo, tailLightMat);
      innerRing.position.set(sign * 0.44, 0.75, -hL - 0.018);
      const coreOuter = new THREE.Mesh(coreDotGeo, tailLightMat);
      coreOuter.position.set(sign * 0.64, 0.75, -hL - 0.016);
      bodyGroup.add(ob, ib, outerRing, innerRing, coreOuter);
    }

    const revGeo = new THREE.BoxGeometry(0.14, 0.036, 0.03);
    disposables.geometries.push(revGeo);
    for (const sign of [-1, 1]) {
      const rev = new THREE.Mesh(revGeo, reverseLightMat);
      rev.position.set(sign * 0.24, 0.74, -hL - 0.012);
      bodyGroup.add(rev);
    }

    // Crisp Dark Carbon NISMO Rear GT Wing with Crimson Endplate Edges
    const wingBladeGeo = new THREE.BoxGeometry(spec.width * 0.94, 0.042, 0.28);
    const wingStrutGeo = new THREE.BoxGeometry(0.038, 0.24, 0.22);
    const endplateGeo = new THREE.BoxGeometry(0.026, 0.16, 0.34);
    disposables.geometries.push(wingBladeGeo, wingStrutGeo, endplateGeo);

    const blade = new THREE.Mesh(wingBladeGeo, carbonMat);
    blade.position.set(0, 1.15, -hL + 0.16);
    blade.rotation.x = 0.08;
    blade.castShadow = true;
    bodyGroup.add(blade);
    for (const sign of [-1, 1]) {
      const strut = new THREE.Mesh(wingStrutGeo, carbonMat);
      strut.position.set(sign * 0.46, 1.03, -hL + 0.18);
      const ep = new THREE.Mesh(endplateGeo, accentMat);
      ep.position.set(sign * (spec.width * 0.475), 1.14, -hL + 0.16);
      bodyGroup.add(strut, ep);
    }

    // Quad Burnt-Titanium Exhausts
    const exCoords = [0.56, 0.41, -0.41, -0.56];
    exCoords.forEach((ex, i) => {
      createExhaustTipWithFlame(
        bodyGroup,
        new THREE.Vector3(ex, 0.25, -hL - 0.02),
        0.056,
        false,
        titaniumMat,
        darkTrimMat,
        disposables,
        exhaustTips,
        exhaustFlames,
        i * 1.7
      );
    });
  } else if (style === 'rx7') {
    // === MAZDA RX-7 FD3S RE AMEMIYA ===
    const mouthGeo = new THREE.BoxGeometry(spec.width * 0.56, 0.22, 0.12);
    const fmicGeo = new THREE.BoxGeometry(spec.width * 0.48, 0.17, 0.08);
    disposables.geometries.push(mouthGeo, fmicGeo);
    const mouth = new THREE.Mesh(mouthGeo, darkTrimMat);
    mouth.position.set(0, 0.31, hL - 0.05);
    const fmic = new THREE.Mesh(fmicGeo, metalMat);
    fmic.position.set(0, 0.31, hL - 0.09);
    bodyGroup.add(mouth, fmic);

    const canardGeo = new THREE.BoxGeometry(0.14, 0.024, 0.22);
    disposables.geometries.push(canardGeo);
    for (const sign of [-1, 1]) {
      const canard = new THREE.Mesh(canardGeo, carbonMat);
      canard.position.set(sign * (hW * 0.88), 0.34, hL - 0.22);
      canard.rotation.set(0.24, sign * 0.32, sign * 0.18);
      bodyGroup.add(canard);
    }

    const hoodVentGeo = new THREE.BoxGeometry(0.76, 0.028, 0.72);
    disposables.geometries.push(hoodVentGeo);
    const hoodVent = new THREE.Mesh(hoodVentGeo, carbonMat);
    hoodVent.position.set(0, 0.73, hL - 0.96);
    hoodVent.rotation.x = 0.17;
    bodyGroup.add(hoodVent);

    const hlHousingGeo = new THREE.BoxGeometry(0.32, 0.09, 0.34);
    const projGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.05, 12);
    projGeo.rotateX(Math.PI / 2);
    disposables.geometries.push(hlHousingGeo, projGeo);
    for (const sign of [-1, 1]) {
      const housing = new THREE.Mesh(hlHousingGeo, darkTrimMat);
      housing.position.set(sign * (hW * 0.62), 0.58, hL - 0.36);
      housing.rotation.x = 0.26;
      const p1 = new THREE.Mesh(projGeo, headLightMat);
      p1.position.set(sign * (hW * 0.56), 0.59, hL - 0.24);
      const p2 = new THREE.Mesh(projGeo, headLightMat);
      p2.position.set(sign * (hW * 0.68), 0.59, hL - 0.26);
      bodyGroup.add(housing, p1, p2);
    }

    // Wrap-Around Smoked FD3S Taillight Bar with 6 Ruby-Crimson LED Capsule Rings
    const barGeo = new THREE.BoxGeometry(spec.width * 0.84, 0.18, 0.06);
    const capLampGeo = new THREE.TorusGeometry(0.050, 0.015, 8, 18);
    disposables.geometries.push(barGeo, capLampGeo);
    const bar = new THREE.Mesh(barGeo, darkTrimMat);
    bar.position.set(0, 0.68, -hL + 0.01);
    bodyGroup.add(bar);

    const lampXs = [-0.62, -0.47, -0.32, 0.32, 0.47, 0.62];
    for (const lx of lampXs) {
      const lamp = new THREE.Mesh(capLampGeo, tailLightMat);
      lamp.position.set(lx, 0.68, -hL - 0.016);
      bodyGroup.add(lamp);
    }

    const revGeo = new THREE.BoxGeometry(0.24, 0.032, 0.03);
    disposables.geometries.push(revGeo);
    const rev = new THREE.Mesh(revGeo, reverseLightMat);
    rev.position.set(0, 0.68, -hL - 0.014);
    bodyGroup.add(rev);

    // Big Chassis-Mounted Time-Attack Carbon GT Wing
    const wingGeo = new THREE.BoxGeometry(spec.width * 1.04, 0.038, 0.32);
    const strutGeo = new THREE.BoxGeometry(0.035, 0.34, 0.22);
    const epGeo = new THREE.BoxGeometry(0.024, 0.22, 0.40);
    disposables.geometries.push(wingGeo, strutGeo, epGeo);
    const wing = new THREE.Mesh(wingGeo, carbonMat);
    wing.position.set(0, 1.14, -hL + 0.06);
    wing.rotation.x = 0.10;
    wing.castShadow = true;
    bodyGroup.add(wing);
    for (const sign of [-1, 1]) {
      const strut = new THREE.Mesh(strutGeo, darkTrimMat);
      strut.position.set(sign * 0.42, 0.96, -hL + 0.10);
      const ep = new THREE.Mesh(epGeo, carbonMat);
      ep.position.set(sign * (spec.width * 0.52), 1.13, -hL + 0.06);
      bodyGroup.add(strut, ep);
    }

    createExhaustTipWithFlame(
      bodyGroup,
      new THREE.Vector3(-0.48, 0.24, -hL - 0.04),
      0.072,
      false,
      titaniumMat,
      darkTrimMat,
      disposables,
      exhaustTips,
      exhaustFlames,
      0.0
    );
    createExhaustTipWithFlame(
      bodyGroup,
      new THREE.Vector3(0.48, 0.24, -hL - 0.04),
      0.072,
      false,
      titaniumMat,
      darkTrimMat,
      disposables,
      exhaustTips,
      exhaustFlames,
      2.3
    );
  } else if (style === 'hypercar') {
    // === LAMBORGHINI REVUELTO APEX V12 ===
    const scoopGeo = createBeveledProfile(
      [
        [-0.75, 0.22],
        [-0.75, 0.80],
        [-0.18, 0.72],
        [0.24, 0.28],
      ],
      0.14,
      0.018,
      disposables
    );
    for (const sign of [-1, 1]) {
      const scoop = new THREE.Mesh(scoopGeo, carbonMat);
      scoop.position.set(sign * (hW * 0.90), 0, 0);
      bodyGroup.add(scoop);
    }

    // Crisp Y-Shaped LED DRL Headlights tucked inside dark triangular stealth cavities
    const yCavityGeo = new THREE.BoxGeometry(0.32, 0.14, 0.14);
    const yBarGeo = new THREE.BoxGeometry(0.22, 0.026, 0.036);
    disposables.geometries.push(yCavityGeo, yBarGeo);
    for (const sign of [-1, 1]) {
      const yGroup = new THREE.Group();
      yGroup.position.set(sign * (hW * 0.64), 0.44, hL - 0.22);
      yGroup.rotation.set(0.26, sign * 0.34, 0);

      const cav = new THREE.Mesh(yCavityGeo, darkTrimMat);
      cav.position.z = -0.05;
      const stem = new THREE.Mesh(yBarGeo, headLightMat);
      stem.position.set(-sign * 0.06, 0, 0);
      const forkUp = new THREE.Mesh(yBarGeo, headLightMat);
      forkUp.scale.set(0.72, 1, 1);
      forkUp.position.set(sign * 0.07, 0.048, -0.01);
      forkUp.rotation.z = sign * 0.56;
      const forkDown = new THREE.Mesh(yBarGeo, headLightMat);
      forkDown.scale.set(0.72, 1, 1);
      forkDown.position.set(sign * 0.07, -0.048, -0.01);
      forkDown.rotation.z = -sign * 0.56;
      yGroup.add(cav, stem, forkUp, forkDown);
      bodyGroup.add(yGroup);
    }

    // Exposed Open Louvered Rear V12 Engine Bay + Glowing Red-Anodized Intake Plenums
    const bayGeo = new THREE.BoxGeometry(spec.width * 0.48, 0.12, 1.15);
    disposables.geometries.push(bayGeo);
    const bay = new THREE.Mesh(bayGeo, darkTrimMat);
    bay.position.set(0, 0.85, -hL + 0.96);
    bodyGroup.add(bay);

    const engineGlowMat = new THREE.MeshStandardMaterial({
      color: 0xcc1808,
      emissive: new THREE.Color(0xff2800),
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    disposables.materials.push(engineGlowMat);

    const plenumGeo = new THREE.BoxGeometry(0.13, 0.075, 0.90);
    disposables.geometries.push(plenumGeo);
    for (const sign of [-1, 1]) {
      const plenum = new THREE.Mesh(plenumGeo, engineGlowMat);
      plenum.position.set(sign * 0.17, 0.91, -hL + 0.98);
      bodyGroup.add(plenum);

      const buttressGeo = createBeveledProfile(
        [
          [-hL + 0.24, 0.84],
          [-0.42, spec.height - 0.02],
          [-0.32, 0.86],
        ],
        0.13,
        0.02,
        disposables
      );
      const buttress = new THREE.Mesh(buttressGeo, carbonMat);
      buttress.position.x = sign * (cab.roofHalfW * 0.96);
      bodyGroup.add(buttress);
    }

    // Deep Smoked Rear Mesh Grille + Ruby-Crimson Y-Shaped LED Taillights
    const rearGrilleGeo = new THREE.BoxGeometry(spec.width * 0.84, 0.24, 0.05);
    const yTailGeo = new THREE.BoxGeometry(0.24, 0.032, 0.042);
    disposables.geometries.push(rearGrilleGeo, yTailGeo);
    const rearGrille = new THREE.Mesh(rearGrilleGeo, darkTrimMat);
    rearGrille.position.set(0, 0.72, -hL + 0.01);
    bodyGroup.add(rearGrille);

    for (const sign of [-1, 1]) {
      const yt = new THREE.Group();
      yt.position.set(sign * (hW * 0.66), 0.72, -hL - 0.016);
      const stem = new THREE.Mesh(yTailGeo, tailLightMat);
      stem.position.set(-sign * 0.05, 0, 0);
      const fUp = new THREE.Mesh(yTailGeo, tailLightMat);
      fUp.scale.set(0.75, 1, 1);
      fUp.position.set(sign * 0.09, 0.052, 0);
      fUp.rotation.z = sign * 0.56;
      const fDown = new THREE.Mesh(yTailGeo, tailLightMat);
      fDown.scale.set(0.75, 1, 1);
      fDown.position.set(sign * 0.09, -0.052, 0);
      fDown.rotation.z = -sign * 0.56;
      yt.add(stem, fUp, fDown);
      bodyGroup.add(yt);
    }

    const revGeo = new THREE.BoxGeometry(0.22, 0.028, 0.03);
    disposables.geometries.push(revGeo);
    const rev = new THREE.Mesh(revGeo, reverseLightMat);
    rev.position.set(0, 0.60, -hL - 0.012);
    bodyGroup.add(rev);

    // High-Mounted Dual Hexagonal Center Exhausts
    createExhaustTipWithFlame(
      bodyGroup,
      new THREE.Vector3(0.145, 0.72, -hL - 0.02),
      0.082,
      true,
      titaniumMat,
      darkTrimMat,
      disposables,
      exhaustTips,
      exhaustFlames,
      0.0
    );
    createExhaustTipWithFlame(
      bodyGroup,
      new THREE.Vector3(-0.145, 0.72, -hL - 0.02),
      0.082,
      true,
      titaniumMat,
      darkTrimMat,
      disposables,
      exhaustTips,
      exhaustFlames,
      1.9
    );

    // Motorized Active Rear Aero Wing / Airbrake
    activeWingBaseY = 0.87;
    activeWingMaxLift = 0.24;
    activeWingAssembly = new THREE.Group();
    activeWingAssembly.position.set(0, activeWingBaseY, -hL + 0.22);

    const actuatorGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.30, 8);
    disposables.geometries.push(actuatorGeo);
    for (const sign of [-1, 1]) {
      const act = new THREE.Mesh(actuatorGeo, metalMat);
      act.position.set(sign * 0.38, -0.11, 0);
      activeWingAssembly.add(act);
    }

    activeWingBladePivot = new THREE.Group();
    activeWingBladePivot.position.set(0, 0.04, 0);
    const hyperWingGeo = new THREE.BoxGeometry(spec.width * 0.84, 0.040, 0.32);
    const hyperTipGeo = new THREE.BoxGeometry(0.03, 0.10, 0.34);
    disposables.geometries.push(hyperWingGeo, hyperTipGeo);
    const hyperWing = new THREE.Mesh(hyperWingGeo, carbonMat);
    hyperWing.castShadow = true;
    activeWingBladePivot.add(hyperWing);
    for (const sign of [-1, 1]) {
      const tip = new THREE.Mesh(hyperTipGeo, accentMat);
      tip.position.set(sign * (spec.width * 0.42), 0.01, 0);
      activeWingBladePivot.add(tip);
    }
    activeWingAssembly.add(activeWingBladePivot);
    bodyGroup.add(activeWingAssembly);
  } else if (style === 'gt3') {
    // === PORSCHE 911 GT3 RS WEISSACH ===
    const hlRingGeo = new THREE.TorusGeometry(0.12, 0.018, 10, 22);
    const hlBucketGeo = new THREE.CircleGeometry(0.118, 18);
    const hlDotGeo = new THREE.CircleGeometry(0.022, 10);
    disposables.geometries.push(hlRingGeo, hlBucketGeo, hlDotGeo);
    for (const sign of [-1, 1]) {
      const hlGroup = new THREE.Group();
      hlGroup.position.set(sign * (hW * 0.66), 0.67, hL - 0.42);
      hlGroup.rotation.set(-0.62, sign * 0.16, 0);
      const bucket = new THREE.Mesh(hlBucketGeo, darkTrimMat);
      const ring = new THREE.Mesh(hlRingGeo, headLightMat);
      ring.position.z = 0.008;
      hlGroup.add(bucket, ring);
      // Iconic Porsche 4-point LED DRL signature!
      for (const [dx, dy] of [[-0.042, 0.042], [0.042, 0.042], [-0.042, -0.042], [0.042, -0.042]]) {
        const dot = new THREE.Mesh(hlDotGeo, headLightMat);
        dot.position.set(dx, dy, 0.012);
        hlGroup.add(dot);
      }
      bodyGroup.add(hlGroup);
    }

    // Front Fender Top Motorsport Shark-Gill Louvers + Weissach Carbon Hood Vents
    const louverGeo = new THREE.BoxGeometry(0.16, 0.02, 0.04);
    const hoodDuctGeo = new THREE.BoxGeometry(0.32, 0.028, 0.48);
    disposables.geometries.push(louverGeo, hoodDuctGeo);
    for (const sign of [-1, 1]) {
      for (let g = 0; g < 4; g++) {
        const gill = new THREE.Mesh(louverGeo, darkTrimMat);
        gill.position.set(sign * (hW * 0.78), 0.78 - g * 0.015, hWB + 0.18 - g * 0.085);
        gill.rotation.x = 0.2;
        bodyGroup.add(gill);
      }
      const duct = new THREE.Mesh(hoodDuctGeo, carbonMat);
      duct.position.set(sign * 0.24, 0.71, hL - 0.86);
      duct.rotation.x = 0.22;
      bodyGroup.add(duct);
    }

    // Full-Width 992 Ruby-Crimson LED Taillight Lightbar!
    const lightbarHousingGeo = new THREE.BoxGeometry(spec.width * 0.88, 0.11, 0.06);
    const lightbarCoreGeo = new THREE.BoxGeometry(spec.width * 0.85, 0.036, 0.04);
    disposables.geometries.push(lightbarHousingGeo, lightbarCoreGeo);
    const lbHousing = new THREE.Mesh(lightbarHousingGeo, darkTrimMat);
    lbHousing.position.set(0, 0.76, -hL + 0.01);
    const lbCore = new THREE.Mesh(lightbarCoreGeo, tailLightMat);
    lbCore.position.set(0, 0.76, -hL - 0.018);
    bodyGroup.add(lbHousing, lbCore);

    const revGeo = new THREE.BoxGeometry(0.22, 0.026, 0.03);
    disposables.geometries.push(revGeo);
    const rev = new THREE.Mesh(revGeo, reverseLightMat);
    rev.position.set(0, 0.69, -hL - 0.010);
    bodyGroup.add(rev);

    createExhaustTipWithFlame(
      bodyGroup,
      new THREE.Vector3(0.095, 0.24, -hL - 0.02),
      0.062,
      false,
      titaniumMat,
      darkTrimMat,
      disposables,
      exhaustTips,
      exhaustFlames,
      0.0
    );
    createExhaustTipWithFlame(
      bodyGroup,
      new THREE.Vector3(-0.095, 0.24, -hL - 0.02),
      0.062,
      false,
      titaniumMat,
      darkTrimMat,
      disposables,
      exhaustTips,
      exhaustFlames,
      1.6
    );

    // Towering Swan-Neck DRS Carbon Wing
    const swanNeckGeo = createBeveledProfile(
      [
        [-hL + 0.42, 0.86],
        [-hL + 0.24, 1.44],
        [-hL - 0.04, 1.44],
        [-hL - 0.04, 1.37],
        [-hL + 0.14, 1.37],
        [-hL + 0.30, 0.86],
      ],
      0.036,
      0.005,
      disposables
    );
    for (const sign of [-1, 1]) {
      const neck = new THREE.Mesh(swanNeckGeo, carbonMat);
      neck.position.x = sign * 0.44;
      neck.castShadow = true;
      bodyGroup.add(neck);
    }

    const mainPlaneGeo = new THREE.BoxGeometry(spec.width * 1.02, 0.038, 0.24);
    const epGeo = new THREE.BoxGeometry(0.028, 0.24, 0.44);
    disposables.geometries.push(mainPlaneGeo, epGeo);
    const mainPlane = new THREE.Mesh(mainPlaneGeo, carbonMat);
    mainPlane.position.set(0, 1.32, -hL + 0.06);
    mainPlane.rotation.x = 0.06;
    mainPlane.castShadow = true;
    bodyGroup.add(mainPlane);

    for (const sign of [-1, 1]) {
      const ep = new THREE.Mesh(epGeo, paintMat);
      ep.position.set(sign * (spec.width * 0.51), 1.34, -hL + 0.02);
      bodyGroup.add(ep);
    }

    activeWingBaseY = 1.38;
    activeWingMaxLift = 0.0;
    activeWingAssembly = new THREE.Group();
    activeWingAssembly.position.set(0, activeWingBaseY, -hL - 0.06);
    activeWingBladePivot = new THREE.Group();
    const drsFlapGeo = new THREE.BoxGeometry(spec.width * 1.0, 0.032, 0.16);
    disposables.geometries.push(drsFlapGeo);
    const drsFlap = new THREE.Mesh(drsFlapGeo, carbonMat);
    drsFlap.castShadow = true;
    activeWingBladePivot.add(drsFlap);
    activeWingAssembly.add(activeWingBladePivot);
    bodyGroup.add(activeWingAssembly);
  } else {
    // === TOYOTA AE86 SPRINTER TRUENO FUJIWARA ===
    // Authentic Two-Tone Panda Lower Black Cladding ONLY between wheels + Wraparound Black 80s Bumpers!
    const doorCladGeo = new THREE.BoxGeometry(spec.width * 0.99, 0.24, skirtSpan + 0.08);
    const frontBumperGeo = new THREE.BoxGeometry(spec.width * 0.96, 0.20, 0.26);
    const rearBumperGeo = new THREE.BoxGeometry(spec.width * 0.96, 0.20, 0.26);
    disposables.geometries.push(doorCladGeo, frontBumperGeo, rearBumperGeo);

    const doorClad = new THREE.Mesh(doorCladGeo, darkTrimMat);
    doorClad.position.set(0, 0.30, 0);
    const frontBumper = new THREE.Mesh(frontBumperGeo, darkTrimMat);
    frontBumper.position.set(0, 0.37, hL - 0.06);
    const rearBumper = new THREE.Mesh(rearBumperGeo, darkTrimMat);
    rearBumper.position.set(0, 0.38, -hL + 0.07);
    bodyGroup.add(doorClad, frontBumper, rearBumper);

    // Crisp Proud Fujiwara Tofu Shop Calligraphy Decal cleanly outside Right Door (-X)!
    const decalTex = createAE86DoorDecalTexture(disposables);
    const decalMat = new THREE.MeshBasicMaterial({
      map: decalTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    disposables.materials.push(decalMat);
    const decalGeo = new THREE.PlaneGeometry(1.22, 0.30);
    disposables.geometries.push(decalGeo);
    const decalRight = new THREE.Mesh(decalGeo, decalMat);
    decalRight.rotation.order = 'YXZ';
    decalRight.rotation.y = -Math.PI / 2;
    decalRight.rotation.x = -0.075; // Matches exact door sheetmetal tumblehome angle!
    decalRight.position.set(-(hW * 0.962), 0.62, -0.02);
    bodyGroup.add(decalRight);

    // Classic Black Beltline Trim Molding on BOTH Doors!
    const beltTrimGeo = new THREE.BoxGeometry(0.022, 0.036, skirtSpan + 0.06);
    disposables.geometries.push(beltTrimGeo);
    for (const sign of [-1, 1]) {
      const trim = new THREE.Mesh(beltTrimGeo, darkTrimMat);
      trim.position.set(sign * (hW * 0.97), 0.49, 0);
      bodyGroup.add(trim);
    }

    // Retro Yellow Rectangular Fog Lamps
    const fogGeo = new THREE.BoxGeometry(0.18, 0.078, 0.06);
    disposables.geometries.push(fogGeo);
    for (const sign of [-1, 1]) {
      const fog = new THREE.Mesh(fogGeo, fogLightMat);
      fog.position.set(sign * 0.34, 0.35, hL + 0.065);
      bodyGroup.add(fog);
    }

    // Motorized Pop-Up Headlights!
    const podLidGeo = new THREE.BoxGeometry(0.30, 0.048, 0.26);
    const podBoxGeo = new THREE.BoxGeometry(0.28, 0.135, 0.22);
    const lampFaceGeo = new THREE.PlaneGeometry(0.24, 0.105);
    disposables.geometries.push(podLidGeo, podBoxGeo, lampFaceGeo);

    for (const sign of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sign * (hW * 0.62), 0.65, hL - 0.34);

      const lid = new THREE.Mesh(podLidGeo, paintMat);
      lid.position.set(0, 0.02, 0.13);
      const box = new THREE.Mesh(podBoxGeo, darkTrimMat);
      box.position.set(0, -0.048, 0.12);
      const lens = new THREE.Mesh(lampFaceGeo, headLightMat);
      lens.position.set(0, -0.044, 0.234);

      pivot.add(lid, box, lens);
      bodyGroup.add(pivot);
      popupHeadlightPivots.push(pivot);
    }

    // Classic 80s Rectangular Ruby-Crimson Trueno Tail Lamps + Black Center Garnish
    const garnishGeo = new THREE.BoxGeometry(spec.width * 0.88, 0.20, 0.05);
    const tailRectGeo = new THREE.BoxGeometry(0.42, 0.14, 0.04);
    const revRectGeo = new THREE.BoxGeometry(0.14, 0.07, 0.045);
    disposables.geometries.push(garnishGeo, tailRectGeo, revRectGeo);

    const garnish = new THREE.Mesh(garnishGeo, darkTrimMat);
    garnish.position.set(0, 0.66, -hL + 0.01);
    bodyGroup.add(garnish);

    for (const sign of [-1, 1]) {
      const tl = new THREE.Mesh(tailRectGeo, tailLightMat);
      tl.position.set(sign * 0.48, 0.66, -hL - 0.016);
      const rl = new THREE.Mesh(revRectGeo, reverseLightMat);
      rl.position.set(sign * 0.18, 0.66, -hL - 0.018);
      bodyGroup.add(tl, rl);
    }

    const duckGeo = new THREE.BoxGeometry(spec.width * 0.88, 0.058, 0.14);
    disposables.geometries.push(duckGeo);
    const duck = new THREE.Mesh(duckGeo, darkTrimMat);
    duck.position.set(0, 0.89, -hL + 0.12);
    duck.rotation.x = 0.26;
    bodyGroup.add(duck);

    createExhaustTipWithFlame(
      bodyGroup,
      new THREE.Vector3(0.48, 0.24, -hL - 0.03),
      0.054,
      false,
      titaniumMat,
      darkTrimMat,
      disposables,
      exhaustTips,
      exhaustFlames,
      0.0
    );
  }

  // -------------------------------------------------------------------------
  // 5. Real Player SpotLight + Soft Road-Hugging Ground Glow (ZERO Hard Cone Triangles!)
  // -------------------------------------------------------------------------
  let headSpotLight: THREE.SpotLight | null = null;
  let roadGlowMesh: THREE.Mesh | null = null;

  if (isPlayer) {
    headSpotLight = new THREE.SpotLight(
      style === 'ae86' ? 0xffe4b0 : 0xedf6ff,
      0.0,
      105,
      0.66,
      0.72,
      1.3
    );
    headSpotLight.position.set(0, 0.68, hL - 0.10);
    headSpotLight.castShadow = false;
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, -0.55, hL + 28);
    bodyGroup.add(headSpotLight, spotTarget);
    headSpotLight.target = spotTarget;

    // Subtle soft road-hugging headlight reflection carpet (hidden in Hood/Bumper/Cockpit cams!)
    const glowGeo = new THREE.PlaneGeometry(spec.width * 2.4, 13.0);
    glowGeo.rotateX(-Math.PI / 2);
    disposables.geometries.push(glowGeo);
    roadGlowMesh = new THREE.Mesh(glowGeo, roadBeamMat);
    roadGlowMesh.position.set(0, 0.055, hL + 7.2);
    roadGlowMesh.visible = false;
    root.add(roadGlowMesh);
  }

  // -------------------------------------------------------------------------
  // 6. Four Detailed Flush-Stance Wheels + Glowing Ceramic Brakes + Tire AO
  // -------------------------------------------------------------------------
  const wheelRigs: WheelRig[] = [
    buildDetailedWheel(
      spec, 'fl', true, frontHubHalfTrack, frontTireW,
      tireMat, rimMat, caliperMat, rotorTex, shadowTex, disposables
    ),
    buildDetailedWheel(
      spec, 'fr', false, frontHubHalfTrack, frontTireW,
      tireMat, rimMat, caliperMat, rotorTex, shadowTex, disposables
    ),
    buildDetailedWheel(
      spec, 'rl', true, rearHubHalfTrack, rearTireW,
      tireMat, rimMat, caliperMat, rotorTex, shadowTex, disposables
    ),
    buildDetailedWheel(
      spec, 'rr', false, rearHubHalfTrack, rearTireW,
      tireMat, rimMat, caliperMat, rotorTex, shadowTex, disposables
    ),
  ];
  for (const wr of wheelRigs) {
    root.add(wr.steerPivot);
  }

  // -------------------------------------------------------------------------
  // 7. Ground Contact Shadow Blob + Neon Underglow Pool
  // -------------------------------------------------------------------------
  const shadowGeo = new THREE.PlaneGeometry(spec.width * 1.34, spec.length * 1.18);
  shadowGeo.rotateX(-Math.PI / 2);
  disposables.geometries.push(shadowGeo);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.032, 0);
  root.add(contactShadow);

  const underglowGeo = new THREE.PlaneGeometry(spec.width * 1.72, spec.length * 1.34);
  underglowGeo.rotateX(-Math.PI / 2);
  disposables.geometries.push(underglowGeo);
  const underglowPool = new THREE.Mesh(underglowGeo, underglowMat);
  underglowPool.position.set(0, 0.048, 0);
  root.add(underglowPool);

  // -------------------------------------------------------------------------
  // 8. Camera Anchors (Cockpit, Hood, Bumper) + VFX Metadata Hints
  // -------------------------------------------------------------------------
  const cockpitCameraAnchor = new THREE.Object3D();
  cockpitCameraAnchor.name = 'CockpitCameraAnchor';
  // Eye position cleanly clears headliner so Mt. Fuji summit & full digital cluster + wheel are framed!
  cockpitCameraAnchor.position.set(
    driverX,
    cab.baseY + (cab.roofY - cab.baseY) * 0.45,
    cab.zRoofBack + 0.44
  );
  bodyGroup.add(cockpitCameraAnchor);

  const hoodCameraAnchor = new THREE.Object3D();
  hoodCameraAnchor.name = 'HoodCameraAnchor';
  hoodCameraAnchor.position.set(0, cab.baseY + 0.22, cab.zFront - 0.06);
  bodyGroup.add(hoodCameraAnchor);

  const bumperCameraAnchor = new THREE.Object3D();
  bumperCameraAnchor.name = 'BumperCameraAnchor';
  bumperCameraAnchor.position.set(0, 0.44, hL + 0.14);
  bodyGroup.add(bumperCameraAnchor);

  const tailLeftAnchor = new THREE.Object3D();
  tailLeftAnchor.position.set(hW * 0.64, 0.72, -hL - 0.02);
  const tailRightAnchor = new THREE.Object3D();
  tailRightAnchor.position.set(-hW * 0.64, 0.72, -hL - 0.02);
  const wakeAnchor = new THREE.Object3D();
  wakeAnchor.position.set(0, Math.max(1.02, spec.height * 0.86), -hL + 0.05);
  bodyGroup.add(tailLeftAnchor, tailRightAnchor, wakeAnchor);

  root.userData.vfxAnchors = {
    tailLeft: tailLeftAnchor,
    tailRight: tailRightAnchor,
    wake: wakeAnchor,
    length: spec.length,
    width: spec.width,
    height: spec.height,
  };

  // -------------------------------------------------------------------------
  // Mutable Tuning & Animation State
  // -------------------------------------------------------------------------
  let currentRideHeightOffset = 0;
  let underglowEnabled = true;
  let popupOpenBlend = 0;
  let nightLightBlend = 0;
  let smoothSteerVisual = 0;
  const rotorColorLow = new THREE.Color(0xc81200);
  const rotorColorHigh = new THREE.Color(0xff7210);

  function applyTuning(nextTuning: TuningConfig): void {
    const primary = new THREE.Color(nextTuning.paintColor);
    const secondary = new THREE.Color(nextTuning.secondaryColor);

    paintMat.color.copy(primary);
    paintMat.sheenColor.copy(secondary);

    switch (nextTuning.finish) {
      case 'pearlescent':
        paintMat.map = null;
        paintMat.bumpMap = null;
        paintMat.metalness = 0.50;
        paintMat.roughness = 0.20;
        paintMat.clearcoat = 1.0;
        paintMat.clearcoatRoughness = 0.04;
        paintMat.iridescence = 0.64;
        paintMat.iridescenceIOR = 1.44;
        paintMat.iridescenceThicknessRange = [180, 480];
        paintMat.sheen = 0.42;
        paintMat.sheenRoughness = 0.34;
        break;
      case 'chameleon':
        paintMat.map = null;
        paintMat.bumpMap = null;
        paintMat.metalness = 0.86;
        paintMat.roughness = 0.14;
        paintMat.clearcoat = 1.0;
        paintMat.clearcoatRoughness = 0.03;
        paintMat.iridescence = 1.0;
        paintMat.iridescenceIOR = 1.68;
        paintMat.iridescenceThicknessRange = [220, 760];
        paintMat.sheen = 0.72;
        paintMat.sheenRoughness = 0.25;
        break;
      case 'matte_carbon':
        paintMat.map = carbonTex.map;
        paintMat.bumpMap = carbonTex.bumpMap;
        paintMat.bumpScale = 0.008;
        paintMat.metalness = 0.22;
        paintMat.roughness = 0.54;
        paintMat.clearcoat = 0.24;
        paintMat.clearcoatRoughness = 0.36;
        paintMat.iridescence = 0.0;
        paintMat.sheen = 0.0;
        break;
      case 'chrome':
        paintMat.map = null;
        paintMat.bumpMap = null;
        paintMat.metalness = 1.0;
        paintMat.roughness = 0.05;
        paintMat.clearcoat = 1.0;
        paintMat.clearcoatRoughness = 0.02;
        paintMat.iridescence = 0.14;
        paintMat.iridescenceIOR = 1.3;
        paintMat.sheen = 0.0;
        break;
      case 'metallic':
      default:
        paintMat.map = null;
        paintMat.bumpMap = null;
        paintMat.metalness = 0.74;
        paintMat.roughness = 0.19;
        paintMat.clearcoat = 1.0;
        paintMat.clearcoatRoughness = 0.05;
        paintMat.iridescence = 0.0;
        paintMat.sheen = 0.0;
        break;
    }
    paintMat.needsUpdate = true;

    accentMat.color.copy(secondary);
    rimMat.color.set(nextTuning.wheelColor);

    underglowEnabled = nextTuning.underglowEnabled;
    underglowMat.color.set(nextTuning.underglowColor);
    underglowPool.visible = underglowEnabled;

    currentRideHeightOffset = Math.max(-0.08, Math.min(0.08, nextTuning.rideHeightOffset));
    bodyGroup.position.y = currentRideHeightOffset;
  }

  applyTuning(tuning);

  function updateFromState(
    state: VehicleState,
    dt: number,
    elapsedTime: number,
    isNightOrRain: boolean,
    cameraMode?: CameraMode
  ): void {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);

    // 1. Root World Pose
    root.position.set(state.position.x, state.position.y, state.position.z);
    root.rotation.set(state.pitch, state.heading, state.roll, 'YXZ');

    // 2. Suspension Travel, Wheel Spin/Steer, Ceramic Brake Glow & Tire Contact AO
    const groundedFade = state.airborne
      ? Math.max(0.06, 1.0 - state.airTime * 1.15)
      : 1.0;

    let avgCompression = 0;
    for (let i = 0; i < 4; i++) {
      const ws = state.wheels[i];
      const wr = wheelRigs[i];
      avgCompression += ws.compression;

      const travelOffset = (ws.compression - 0.42) * 0.13;
      wr.steerPivot.position.y = wr.baseY + travelOffset;

      if (wr.isFront) {
        wr.steerPivot.rotation.y = ws.steerAngle;
      }
      wr.spinGroup.rotation.x = ws.spinAngle;
      wr.contactAoMat.opacity = 0.72 * (ws.grounded ? 1.0 : groundedFade * 0.4);

      const glow = ws.brakeGlow;
      if (glow > 0.01) {
        wr.rotorMat.emissive.copy(rotorColorLow).lerp(rotorColorHigh, Math.min(1, glow * 1.15));
        wr.rotorMat.emissiveIntensity = glow * glow * 5.6 + glow * 1.3;
      } else {
        wr.rotorMat.emissiveIntensity = 0;
      }
    }
    avgCompression *= 0.25;

    const heave = (0.42 - avgCompression) * 0.09;
    const revVib =
      state.speedKmh < 12
        ? Math.sin(elapsedTime * 52) * 0.0016 * (0.5 + state.throttle)
        : 0;
    bodyGroup.position.y = currentRideHeightOffset + heave + revVib;

    // 3. Working 3D Cockpit Steering Wheel & Progressive 7-LED Shift Bar
    smoothSteerVisual += (state.steer - smoothSteerVisual) * Math.min(1, safeDt * 14);
    steeringWheelPivot.rotation.z = smoothSteerVisual * 1.38;

    const rpmFrac = state.rpm / Math.max(1000, spec.redlineRpm);
    const flashOn = Math.sin(elapsedTime * 36) > 0;
    for (let i = 0; i < shiftLedMats.length; i++) {
      const thresh = 0.62 + (i / (shiftLedMats.length - 1)) * 0.34;
      if (rpmFrac >= 0.96) {
        shiftLedMats[i].emissiveIntensity = flashOn ? 4.0 : 0.08;
      } else if (rpmFrac >= thresh) {
        shiftLedMats[i].emissiveIntensity = 2.6;
      } else {
        shiftLedMats[i].emissiveIntensity = 0.05;
      }
    }

    // 4. Motorized Active Aero Wing (Revuelto airbrake + lift, GT3 RS swan-neck DRS)
    if (activeWingAssembly && activeWingBladePivot) {
      activeWingAssembly.position.y =
        activeWingBaseY + state.activeWingHeight * activeWingMaxLift;
      activeWingBladePivot.rotation.x = state.activeWingAngle;
    }

    // 5. AE86 Pop-Up Headlights
    const targetNight = isNightOrRain ? 1 : 0;
    nightLightBlend += (targetNight - nightLightBlend) * Math.min(1, safeDt * 5.0);

    if (popupHeadlightPivots.length > 0) {
      popupOpenBlend += (targetNight - popupOpenBlend) * Math.min(1, safeDt * 6.5);
      const popAngle = -popupOpenBlend * 0.64;
      for (let i = 0; i < popupHeadlightPivots.length; i++) {
        popupHeadlightPivots[i].rotation.x = popAngle;
      }
    }

    // 6. Refined Jewel Headlights, Ruby-Crimson LED Taillights, Plate Glow & SpotLight
    headLightMat.emissiveIntensity = 1.45 + nightLightBlend * 1.85;
    fogLightMat.emissiveIntensity = 1.15 + nightLightBlend * 2.1;
    plateMat.emissiveIntensity = 0.14 + nightLightBlend * 0.42;

    if (headSpotLight) {
      headSpotLight.intensity = nightLightBlend * 58.0;
    }
    if (roadGlowMesh) {
      const effectiveMode =
        cameraMode ?? (root.userData.cameraMode as CameraMode | undefined);
      const isMountedCam =
        Boolean(root.userData.hideHeadlightCones) ||
        effectiveMode === 'hood' ||
        effectiveMode === 'bumper' ||
        effectiveMode === 'cockpit';
      const glowOp = isMountedCam ? 0 : nightLightBlend * 0.14;
      roadBeamMat.opacity = glowOp;
      roadGlowMesh.visible = glowOp > 0.01;
    }

    const brakeActive = state.brake > 0.08 || state.handbrake > 0.2;
    const tailScale = (1.18 + nightLightBlend * 0.42) * (brakeActive ? 1.85 : 1.0);
    tailLightMat.color.setRGB(
      1.0 * tailScale,
      0.018 * tailScale,
      0.052 * tailScale
    );
    reverseLightMat.emissiveIntensity = state.gear === -1 ? 3.8 : 0.0;

    // 7. Ground Contact Shadow & Neon Underglow
    shadowMat.opacity = 0.88 * groundedFade;

    if (underglowEnabled) {
      underglowPool.visible = true;
      const pulse = 0.92 + Math.sin(elapsedTime * 4.5) * 0.08;
      underglowMat.opacity = (0.40 + nightLightBlend * 0.42) * groundedFade * pulse;
    } else {
      underglowPool.visible = false;
    }

    // 8. Animated Exhaust Backfire Pops & Electric Blue Nitrous Plasma Jets
    const boostAmt = state.boost;
    const backfireAmt = Math.min(1, state.backfireTimer * 4.5);
    const hasFlame = boostAmt > 0.05 || backfireAmt > 0.02;

    for (let i = 0; i < exhaustFlames.length; i++) {
      const f = exhaustFlames[i];
      if (!hasFlame) {
        f.outer.visible = false;
        f.inner.visible = false;
        continue;
      }

      f.outer.visible = true;
      f.inner.visible = true;

      const flicker =
        0.72 +
        0.28 *
          Math.sin(elapsedTime * 88 + f.phaseOffset) *
          Math.cos(elapsedTime * 137 - f.phaseOffset);

      if (boostAmt > 0.05) {
        const lenScale = (0.9 + boostAmt * 0.95) * (0.85 + flicker * 0.3);
        const radScale = 0.85 + boostAmt * 0.35;
        f.outerMat.color.setHex(0x00b4ff);
        f.innerMat.color.setHex(0xe8fbff);
        f.outerMat.opacity = Math.min(0.92, (0.55 + boostAmt * 0.4) * flicker);
        f.innerMat.opacity = Math.min(1.0, (0.75 + boostAmt * 0.3) * flicker);
        f.outer.scale.set(radScale, radScale, lenScale);
        f.inner.scale.set(radScale * 0.85, radScale * 0.85, lenScale * 0.9);
      } else {
        const popScale = (0.45 + backfireAmt * 0.9) * flicker;
        f.outerMat.color.setHex(0xff5a00);
        f.innerMat.color.setHex(0x90e0ff);
        f.outerMat.opacity = Math.min(0.95, backfireAmt * 1.15 * flicker);
        f.innerMat.opacity = Math.min(0.9, backfireAmt * 0.9 * flicker);
        f.outer.scale.set(0.9, 0.9, popScale);
        f.inner.scale.set(0.7, 0.7, popScale * 0.75);
      }
    }
  }

  function dispose(): void {
    for (const g of disposables.geometries) g.dispose();
    for (const m of disposables.materials) m.dispose();
    for (const t of disposables.textures) t.dispose();
    disposables.geometries.length = 0;
    disposables.materials.length = 0;
    disposables.textures.length = 0;
  }

  return {
    root,
    bodyGroup,
    cockpitCameraAnchor,
    hoodCameraAnchor,
    bumperCameraAnchor,
    exhaustTips,
    applyTuning,
    updateFromState,
    dispose,
  };
}

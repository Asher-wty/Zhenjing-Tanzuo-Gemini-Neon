import * as THREE from 'three';
import { getTerrainHeight } from '../../core/worldConfig';
import { createPlazaStoneTexture } from '../../core/textures';
import type { UpdateState } from '../../core/types';
import type { ModernSubmoduleHandle } from './guomaoCBD';

/**
 * Helper to append a crisp 3D rectangular steel beam along an array of 3D points
 * into a single merged position/index buffer (zero draw call bloat, full 3D lighting!).
 */
function appendBeamAlongCurve(
  positions: number[],
  indices: number[],
  pts: THREE.Vector3[],
  halfW: number,
  halfH: number,
  closed = false
): void {
  if (pts.length < 2) return;
  const vertStart = positions.length / 3;
  const upRef = new THREE.Vector3(0, 1, 0);
  const altRef = new THREE.Vector3(1, 0, 0);
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[i === 0 ? (closed ? pts.length - 1 : 0) : i - 1];
    const next = pts[i === pts.length - 1 ? (closed ? 0 : pts.length - 1) : i + 1];
    tangent.subVectors(next, prev);
    if (tangent.lengthSq() < 1e-8) tangent.set(1, 0, 0);
    tangent.normalize();

    const ref = Math.abs(tangent.dot(upRef)) > 0.92 ? altRef : upRef;
    right.crossVectors(tangent, ref).normalize();
    normal.crossVectors(right, tangent).normalize();

    const p = pts[i];
    positions.push(
      p.x - right.x * halfW - normal.x * halfH,
      p.y - right.y * halfW - normal.y * halfH,
      p.z - right.z * halfW - normal.z * halfH,
      p.x + right.x * halfW - normal.x * halfH,
      p.y + right.y * halfW - normal.y * halfH,
      p.z + right.z * halfW - normal.z * halfH,
      p.x + right.x * halfW + normal.x * halfH,
      p.y + right.y * halfW + normal.y * halfH,
      p.z + right.z * halfW + normal.z * halfH,
      p.x - right.x * halfW + normal.x * halfH,
      p.y - right.y * halfW + normal.y * halfH,
      p.z - right.z * halfW + normal.z * halfH
    );
  }

  const segCount = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = vertStart + i * 4;
    const b = vertStart + ((i + 1) % pts.length) * 4;
    indices.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0);
    indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    indices.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2);
    indices.push(a + 3, a + 0, b + 0, a + 3, b + 0, b + 3);
  }
}

/**
 * Parametric Bird's Nest saddle surface point:
 * u in [0, 2*PI): azimuth around elliptical stadium (0 = East +X, PI/2 = South +Z)
 * v in [0, 1]: 0 = ground rim, 0.68 = outer shoulder/crest, 1.0 = inner elliptical roof oculus edge
 */
function birdsNestSurfacePoint(u: number, v: number, radialExtra = 0): THREE.Vector3 {
  const outerRx = 31.5;
  const outerRz = 40.5;
  const innerRx = 18.0;
  const innerRz = 26.5;

  const saddleH = 22.8 + 5.6 * Math.cos(2 * u);

  let rx: number;
  let rz: number;
  let y: number;

  if (v <= 0.68) {
    const t = v / 0.68;
    const swell = 1.0 + 0.095 * Math.sin(t * Math.PI);
    rx = outerRx * swell + radialExtra;
    rz = outerRz * swell + radialExtra;
    y = t * saddleH;
  } else {
    const t = (v - 0.68) / 0.32;
    const smoothT = t * t * (3 - 2 * t);
    rx = outerRx + (innerRx - outerRx) * smoothT + radialExtra * (1 - t * 0.5);
    rz = outerRz + (innerRz - outerRz) * smoothT + radialExtra * (1 - t * 0.5);
    y = saddleH + Math.sin(t * Math.PI * 0.85) * 1.4 - t * 1.6;
  }

  return new THREE.Vector3(Math.cos(u) * rx, y, Math.sin(u) * rz);
}

/** Builds the Bird's Nest interwoven parametric curved steel lattice as ONE high-detail BufferGeometry */
function createBirdsNestLatticeGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  const primaryCount = 24;
  const steps = 22;
  for (let i = 0; i < primaryCount; i++) {
    const baseU = (i / primaryCount) * Math.PI * 2;
    const ptsCW: THREE.Vector3[] = [];
    const ptsCCW: THREE.Vector3[] = [];
    for (let s = 0; s <= steps; s++) {
      const v = s / steps;
      const twist = v * 1.18 + 0.18 * Math.sin(v * Math.PI);
      ptsCW.push(birdsNestSurfacePoint(baseU + twist, v, 0.35));
      ptsCCW.push(birdsNestSurfacePoint(baseU - twist * 0.92, v, 0.1));
    }
    appendBeamAlongCurve(positions, indices, ptsCW, 0.48, 0.54, false);
    appendBeamAlongCurve(positions, indices, ptsCCW, 0.40, 0.48, false);
  }

  const secCount = 28;
  for (let i = 0; i < secCount; i++) {
    const baseU = ((i + 0.37) / secCount) * Math.PI * 2;
    const dir = i % 2 === 0 ? 1 : -1;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 14; s++) {
      const v = 0.05 + (s / 14) * 0.85;
      const u = baseU + dir * (v * 0.62 + 0.2 * Math.sin(v * 3.14 + i));
      pts.push(birdsNestSurfacePoint(u, v, 0.25));
    }
    appendBeamAlongCurve(positions, indices, pts, 0.25, 0.30, false);
  }

  for (const ring of [
    { v: 0.03, hw: 0.55, hh: 0.45 },
    { v: 0.36, hw: 0.32, hh: 0.32 },
    { v: 0.68, hw: 0.58, hh: 0.50 },
    { v: 0.99, hw: 0.66, hh: 0.52 },
  ]) {
    const pts: THREE.Vector3[] = [];
    const segs = 72;
    for (let s = 0; s < segs; s++) {
      const u = (s / segs) * Math.PI * 2;
      pts.push(birdsNestSurfacePoint(u, ring.v, 0.3));
    }
    appendBeamAlongCurve(positions, indices, pts, ring.hw, ring.hh, true);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds ONLY the outer vertical crimson stadium bowl wall (v in [0.02, 0.65]),
 * leaving the curving upper canopy and wide elliptical oculus completely OPEN so the
 * interior terraced bowl, pitch, and stadium lights are dramatically visible from above!
 */
function createBirdsNestInnerWallGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const uSegs = 64;
  const vSegs = 12;

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = 0.02 + (iv / vSegs) * 0.63;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = (iu / uSegs) * Math.PI * 2;
      const p = birdsNestSurfacePoint(u, v, -1.75);
      positions.push(p.x, p.y, p.z);
    }
  }

  const stride = uSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const v00 = iv * stride + iu;
      const v10 = v00 + 1;
      const v01 = (iv + 1) * stride + iu;
      const v11 = v01 + 1;
      indices.push(v00, v01, v10, v10, v01, v11);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Translucent smoked-white PTFE acoustic roof canopy rim (v in [0.68, 0.99]) leaving center oculus wide open! */
function createBirdsNestCanopyRimGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const uSegs = 64;
  const vSegs = 6;

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = 0.68 + (iv / vSegs) * 0.31;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = (iu / uSegs) * Math.PI * 2;
      const p = birdsNestSurfacePoint(u, v, -0.45);
      positions.push(p.x, p.y - 0.35, p.z);
    }
  }

  const stride = uSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const v00 = iv * stride + iu;
      const v10 = v00 + 1;
      const v01 = (iv + 1) * stride + iu;
      const v11 = v01 + 1;
      indices.push(v00, v01, v10, v10, v01, v11);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Builds National Speed Skating Oval ("冰丝带") 22 sharp undulating curved glass ribbons */
function createIceRibbonsGeometry(rx: number, rz: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ribbonCount = 22;
  const segs = 80;
  let vertCursor = 0;

  for (let r = 0; r < ribbonCount; r++) {
    const frac = r / (ribbonCount - 1);
    const baseY = 1.9 + frac * (height - 2.6);
    const phase = r * 0.42;
    const ribbonHalfH = 0.165; // Crisp razor-sharp spacing between all 22 ribbons!
    const radialOffset = 0.8 + 0.32 * Math.sin(r * 0.7);

    for (let s = 0; s <= segs; s++) {
      const uFrac = s / segs;
      const u = uFrac * Math.PI * 2;
      const saddle = 1.9 * Math.cos(2 * u) * frac;
      const wave = 0.8 * Math.sin(u * 3.0 + phase) + 0.32 * Math.cos(u * 5.0 - phase);
      const y = baseY + saddle + wave;
      const taper = 1.0 + 0.04 * Math.sin(frac * Math.PI);
      const cx = Math.cos(u) * (rx * taper + radialOffset);
      const cz = Math.sin(u) * (rz * taper + radialOffset);

      positions.push(cx, y - ribbonHalfH, cz);
      positions.push(cx, y + ribbonHalfH, cz);
      uvs.push(uFrac, frac);
      uvs.push(uFrac, frac + 0.03);
    }

    for (let s = 0; s < segs; s++) {
      const a = vertCursor + s * 2;
      const b = a + 2;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
    vertCursor += (segs + 1) * 2;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export function buildOlympicPark(): ModernSubmoduleHandle {
  const group = new THREE.Group();
  group.name = 'OlympicPark';

  const nightMaterials: Array<{ mat: THREE.MeshStandardMaterial; maxIntensity: number; baseIntensity?: number }> = [];
  const beacons: Array<{ mat: THREE.MeshStandardMaterial; phase: number }> = [];
  const snowMaterials: Array<{ mat: THREE.MeshStandardMaterial; baseColor: THREE.Color; factor: number }> = [];
  const apronMaterials: THREE.MeshStandardMaterial[] = [];

  const plazaTex = createPlazaStoneTexture();
  const matPlaza = new THREE.MeshStandardMaterial({
    color: 0xd4cdc2,
    map: plazaTex.map,
    bumpMap: plazaTex.bumpMap,
    bumpScale: 0.16,
    roughness: 0.84,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  apronMaterials.push(matPlaza);
  snowMaterials.push({ mat: matPlaza, baseColor: new THREE.Color(0xd4cdc2), factor: 0.72 });

  // Brushed metallic silver-grey Bird's Nest steel ribs (moderate metalness + warm subtle night rim glow so ribs NEVER turn black!)
  const matNestSteel = new THREE.MeshStandardMaterial({
    color: 0x9aa4b4,
    emissive: 0x45352d,
    emissiveIntensity: 0.02,
    metalness: 0.38,
    roughness: 0.42,
  });
  nightMaterials.push({ mat: matNestSteel, maxIntensity: 0.42, baseIntensity: 0.02 });

  // Olympic Tower / Linglong brushed architectural white steel with gentle vertical night uplight!
  const matWhiteSteel = new THREE.MeshStandardMaterial({
    color: 0xedf2f8,
    emissive: 0x3b5882,
    emissiveIntensity: 0.02,
    metalness: 0.28,
    roughness: 0.34,
  });
  nightMaterials.push({ mat: matWhiteSteel, maxIntensity: 0.36, baseIntensity: 0.02 });

  const matDarkGlass = new THREE.MeshStandardMaterial({
    color: 0x162638,
    metalness: 0.38,
    roughness: 0.22,
    emissive: 0x183c60,
    emissiveIntensity: 0.03,
  });
  nightMaterials.push({ mat: matDarkGlass, maxIntensity: 0.32, baseIntensity: 0.02 });

  // =========================================================================
  // 1. 鸟巢 (BIRD'S NEST NATIONAL STADIUM) at (68, 0, -825)
  // =========================================================================
  const nestGroup = new THREE.Group();
  const nestX = 68;
  const nestZ = -825;
  nestGroup.position.set(nestX, getTerrainHeight(nestX, nestZ), nestZ);

  const nestPlinth = new THREE.Mesh(new THREE.CylinderGeometry(45, 47, 2.2, 48), matPlaza);
  nestPlinth.scale.set(0.84, 1, 1.04);
  nestPlinth.position.y = 0.8;
  nestPlinth.receiveShadow = true;
  nestGroup.add(nestPlinth);

  // Interwoven Parametric Curved Brushed-Silver Steel Lattice
  const latticeMesh = new THREE.Mesh(createBirdsNestLatticeGeometry(), matNestSteel);
  latticeMesh.position.y = 1.6;
  latticeMesh.castShadow = true;
  latticeMesh.receiveShadow = true;
  nestGroup.add(latticeMesh);

  // Inner Vertical Imperial Crimson-Gold Perimeter Core (open overhead into the stadium bowl!)
  const innerBowlMat = new THREE.MeshStandardMaterial({
    color: 0x8c1616,
    emissive: 0xd42214,
    emissiveIntensity: 0.04,
    roughness: 0.62,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  nightMaterials.push({ mat: innerBowlMat, maxIntensity: 0.92, baseIntensity: 0.03 });
  const innerBowlMesh = new THREE.Mesh(createBirdsNestInnerWallGeometry(), innerBowlMat);
  innerBowlMesh.position.y = 1.6;
  nestGroup.add(innerBowlMesh);

  // Translucent grey-silver acoustic PTFE roof membrane ring (v in [0.68, 0.99], open center oculus!)
  const canopyRimMat = new THREE.MeshStandardMaterial({
    color: 0xc2cbd6,
    emissive: 0x6b281c,
    emissiveIntensity: 0.02,
    roughness: 0.55,
    metalness: 0.1,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  nightMaterials.push({ mat: canopyRimMat, maxIntensity: 0.35, baseIntensity: 0.02 });
  const canopyRimMesh = new THREE.Mesh(createBirdsNestCanopyRimGeometry(), canopyRimMat);
  canopyRimMesh.position.y = 1.6;
  nestGroup.add(canopyRimMesh);

  // Recessed Dark-Crimson Stepped Stadium Seating Bowl (clearly visible through the open oculus!)
  const seatingMat = new THREE.MeshStandardMaterial({
    color: 0x5c1818,
    emissive: 0x661612,
    emissiveIntensity: 0.02,
    roughness: 0.84,
  });
  nightMaterials.push({ mat: seatingMat, maxIntensity: 0.38, baseIntensity: 0.02 });

  const tierRimGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xffaa38,
    emissiveIntensity: 0.04,
    roughness: 0.3,
  });
  nightMaterials.push({ mat: tierRimGlowMat, maxIntensity: 0.95, baseIntensity: 0.03 });

  for (let tier = 0; tier < 3; tier++) {
    const rOuter = 20.5 + tier * 3.8;
    const rInner = 16.8 + tier * 3.8;
    const tierGeom = new THREE.RingGeometry(rInner, rOuter, 44);
    tierGeom.rotateX(-Math.PI / 2);
    const tierMesh = new THREE.Mesh(tierGeom, seatingMat);
    tierMesh.scale.set(0.92, 1, 1.30);
    tierMesh.position.y = 4.2 + tier * 3.8;
    nestGroup.add(tierMesh);

    // Subtle warm golden stadium fascia ring accent along each seating balcony
    const fascia = new THREE.Mesh(new THREE.TorusGeometry(rInner + 0.15, 0.22, 6, 44), tierRimGlowMat);
    fascia.rotation.x = Math.PI / 2;
    fascia.scale.set(0.92, 1.30, 1);
    fascia.position.y = 4.4 + tier * 3.8;
    nestGroup.add(fascia);
  }

  // Dark bowl shadow floor + Terracotta running track + Floodlit Emerald Football Pitch!
  const bowlFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 28, 0.5, 40),
    new THREE.MeshStandardMaterial({ color: 0x261c1c, roughness: 0.9 })
  );
  bowlFloor.scale.set(0.95, 1, 1.32);
  bowlFloor.position.y = 1.9;
  nestGroup.add(bowlFloor);

  const trackGeom = new THREE.CircleGeometry(17.2, 40);
  trackGeom.rotateX(-Math.PI / 2);
  const trackMesh = new THREE.Mesh(
    trackGeom,
    new THREE.MeshStandardMaterial({ color: 0xa6422c, emissive: 0x3b150d, emissiveIntensity: 0.02, roughness: 0.84 })
  );
  trackMesh.scale.set(0.86, 1, 1.30);
  trackMesh.position.y = 2.28;
  nestGroup.add(trackMesh);

  const pitchMat = new THREE.MeshStandardMaterial({
    color: 0x2c823a,
    emissive: 0x1d682a,
    emissiveIntensity: 0.02,
    roughness: 0.82,
  });
  nightMaterials.push({ mat: pitchMat, maxIntensity: 0.68, baseIntensity: 0.02 });
  const pitchMesh = new THREE.Mesh(new THREE.PlaneGeometry(17, 27), pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.y = 2.42;
  nestGroup.add(pitchMesh);

  group.add(nestGroup);

  // =========================================================================
  // 2. 水立方 (WATER CUBE — Deep Saturated 3D Voronoi Soap-Bubble ETFE Shader!) at (-68, 0, -825)
  // =========================================================================
  const cubeGroup = new THREE.Group();
  const cubeX = -68;
  const cubeZ = -825;
  cubeGroup.position.set(cubeX, getTerrainHeight(cubeX, cubeZ), cubeZ);

  const cubePlinth = new THREE.Mesh(new THREE.BoxGeometry(56, 1.2, 56), matPlaza);
  cubePlinth.position.y = 0.25;
  cubePlinth.receiveShadow = true;
  cubeGroup.add(cubePlinth);

  const cubeMoatMat = new THREE.MeshStandardMaterial({
    color: 0x0d2842,
    metalness: 0.45,
    roughness: 0.16,
    emissive: 0x0a4272,
    emissiveIntensity: 0.04,
  });
  nightMaterials.push({ mat: cubeMoatMat, maxIntensity: 0.65, baseIntensity: 0.03 });
  const cubeMoat = new THREE.Mesh(new THREE.BoxGeometry(51, 0.5, 51), cubeMoatMat);
  cubeMoat.position.y = 0.85;
  cubeGroup.add(cubeMoat);

  const waterCubeUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
    uSnow: { value: 0 },
  };
  const waterCubeMat = new THREE.ShaderMaterial({
    uniforms: waterCubeUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vNormalDir;
      void main() {
        vLocalPos = position;
        vNormalDir = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightFactor;
      uniform float uSnow;
      varying vec3 vLocalPos;
      varying vec3 vNormalDir;

      vec3 hash33(vec3 p) {
        p = vec3(
          dot(p, vec3(127.1, 311.7, 74.7)),
          dot(p, vec3(269.5, 183.3, 246.1)),
          dot(p, vec3(113.5, 271.9, 124.6))
        );
        return fract(sin(p) * 43758.5453123);
      }

      vec3 voronoi3D(vec3 x) {
        vec3 n = floor(x);
        vec3 f = fract(x);
        float f1 = 8.0;
        float f2 = 8.0;
        vec3 bestCell = vec3(0.0);

        for (int k = -1; k <= 1; k++) {
          for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
              vec3 g = vec3(float(i), float(j), float(k));
              vec3 o = hash33(n + g);
              vec3 r = g + o - f;
              float d = dot(r, r);
              if (d < f1) {
                f2 = f1;
                f1 = d;
                bestCell = n + g;
              } else if (d < f2) {
                f2 = d;
              }
            }
          }
        }
        float d1 = sqrt(f1);
        float d2 = sqrt(f2);
        float cellRand = hash33(bestCell).x;
        return vec3(d1, d2 - d1, cellRand);
      }

      void main() {
        vec3 cellCoord = vLocalPos * 0.24;
        vec3 vor = voronoi3D(cellCoord);
        float dCenter = vor.x;
        float dEdge = vor.y;
        float cellId = vor.z;

        float frameMask = 1.0 - smoothstep(0.045, 0.105, dEdge);
        float pillowDome = smoothstep(0.95, 0.05, dCenter);

        // Daytime crisp translucent sky-blue ETFE cushions
        vec3 dayCushion = mix(vec3(0.32, 0.64, 0.88), vec3(0.58, 0.84, 0.98), pillowDome * 0.72 + cellId * 0.28);
        vec3 dayFrame = vec3(0.84, 0.92, 0.98);
        vec3 sunDir = normalize(vec3(0.55, 0.78, 0.32));
        float ndl = 0.58 + 0.42 * max(dot(normalize(vNormalDir), sunDir), 0.0);
        vec3 dayColor = mix(dayCushion, dayFrame, frameMask * 0.78) * ndl;

        float isRoof = smoothstep(0.7, 0.95, vNormalDir.y);
        dayColor = mix(dayColor, vec3(0.92, 0.96, 1.0), uSnow * isRoof * 0.45);

        // Nighttime RICH SATURATED Cobalt / Glacial Cyan / Jewel Violet ETFE glow (ZERO white washout!)
        float phase = uTime * 0.42 + cellId * 4.5 + vLocalPos.x * 0.048 + vLocalPos.z * 0.036;
        float blend1 = 0.5 + 0.5 * sin(phase);
        float blend2 = 0.5 + 0.5 * sin(phase * 0.65 + 2.1);

        vec3 colCobalt = vec3(0.05, 0.26, 0.92);
        vec3 colCyan = vec3(0.02, 0.68, 0.95);
        vec3 colViolet = vec3(0.48, 0.12, 0.85);

        vec3 nightGlow = mix(colCobalt, colCyan, blend1);
        nightGlow = mix(nightGlow, colViolet, blend2 * 0.48);

        // Keep roof slightly dimmer than side walls for architectural depth
        float faceShade = mix(1.0, 0.76, isRoof);
        float cellPulse = (0.64 + 0.36 * pillowDome + 0.14 * sin(uTime * 1.1 + cellId * 12.0)) * faceShade;
        vec3 nightColor = mix(nightGlow * cellPulse, vec3(0.02, 0.07, 0.18), frameMask * 0.88);

        vec3 finalCol = mix(dayColor, nightColor, uNightFactor);
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });

  const waterCubeMesh = new THREE.Mesh(new THREE.BoxGeometry(46, 15.5, 46, 12, 6, 12), waterCubeMat);
  waterCubeMesh.position.y = 1.1 + 15.5 * 0.5;
  waterCubeMesh.castShadow = true;
  waterCubeMesh.receiveShadow = true;
  cubeGroup.add(waterCubeMesh);

  group.add(cubeGroup);

  // =========================================================================
  // 3. 北京奥林匹克塔 (OLYMPIC TOWER — "生命之树", 5 Illuminated Staggered Towers!) at (0, 0, -932)
  // =========================================================================
  const oTowerGroup = new THREE.Group();
  const otX = 0;
  const otZ = -932;
  oTowerGroup.position.set(otX, getTerrainHeight(otX, otZ), otZ);

  const otBase1 = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 18.0, 2.2, 36), matPlaza);
  otBase1.position.y = 1.0;
  otBase1.receiveShadow = true;
  oTowerGroup.add(otBase1);

  const otAtrium = new THREE.Mesh(new THREE.CylinderGeometry(13.0, 14.2, 4.2, 32), matDarkGlass);
  otAtrium.position.y = 4.0;
  oTowerGroup.add(otAtrium);

  const otDeckGlowMat = new THREE.MeshStandardMaterial({
    color: 0x9ce2ff,
    emissive: 0x26a8f5,
    emissiveIntensity: 0.06,
    roughness: 0.24,
    metalness: 0.3,
  });
  nightMaterials.push({ mat: otDeckGlowMat, maxIntensity: 1.05, baseIntensity: 0.04 });

  const otGoldGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffdc88,
    emissive: 0xffaa28,
    emissiveIntensity: 0.08,
    roughness: 0.22,
    metalness: 0.35,
  });
  nightMaterials.push({ mat: otGoldGlowMat, maxIntensity: 1.15, baseIntensity: 0.05 });

  // Vertical slender glowing shaft accent ribs so all 5 shafts read gracefully at night!
  const otShaftRibMat = new THREE.MeshStandardMaterial({
    color: 0xd8ecff,
    emissive: 0x6cb8ff,
    emissiveIntensity: 0.04,
    roughness: 0.25,
  });
  nightMaterials.push({ mat: otShaftRibMat, maxIntensity: 0.78, baseIntensity: 0.03 });

  const petalSpecs = [
    { x: 0, z: 0, h: 102, stemR: 2.1, deckR: 9.2 },
    { x: 5.8, z: 3.4, h: 88, stemR: 1.55, deckR: 6.4 },
    { x: -5.8, z: 3.6, h: 80, stemR: 1.5, deckR: 6.1 },
    { x: 4.8, z: -5.2, h: 73, stemR: 1.45, deckR: 5.7 },
    { x: -5.0, z: -4.8, h: 66, stemR: 1.4, deckR: 5.4 },
  ];

  petalSpecs.forEach((p, idx) => {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(p.stemR * 0.85, p.stemR * 1.15, p.h, 16), matWhiteSteel);
    mast.position.set(p.x, p.h * 0.5 + 3, p.z);
    mast.castShadow = true;
    oTowerGroup.add(mast);

    // 2 opposite slender vertical uplight strips hugging each slender tower shaft
    for (let k = 0; k < 2; k++) {
      const a = k * Math.PI + idx * 0.6;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.32, p.h * 0.92, 0.32), otShaftRibMat);
      strip.position.set(p.x + Math.cos(a) * (p.stemR * 1.02), p.h * 0.48 + 3, p.z + Math.sin(a) * (p.stemR * 1.02));
      oTowerGroup.add(strip);
    }

    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(p.deckR * 0.96, p.stemR * 0.92, 4.2, 24), matWhiteSteel);
    funnel.position.set(p.x, p.h + 1.2, p.z);
    oTowerGroup.add(funnel);

    const glassPod = new THREE.Mesh(
      new THREE.CylinderGeometry(p.deckR * 0.92, p.deckR * 0.88, 2.8, 24),
      idx === 0 ? otGoldGlowMat : otDeckGlowMat
    );
    glassPod.position.set(p.x, p.h + 4.4, p.z);
    oTowerGroup.add(glassPod);

    const roofCap = new THREE.Mesh(new THREE.CylinderGeometry(p.deckR, p.deckR * 0.96, 1.1, 24), matWhiteSteel);
    roofCap.position.set(p.x, p.h + 6.3, p.z);
    oTowerGroup.add(roofCap);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(p.deckR + 0.15, 0.3, 8, 32),
      idx === 0 ? otGoldGlowMat : otDeckGlowMat
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(p.x, p.h + 6.2, p.z);
    oTowerGroup.add(ring);
  });

  // Rotating Iconic 5-Ring Olympic Emblem + Beacon atop Central Tower (marked dynamic so merger preserves rotation!)
  const olympicRingsGroup = new THREE.Group();
  olympicRingsGroup.userData.dynamic = true;
  olympicRingsGroup.position.set(0, 113.5, 0);
  const ringColors = [0x0081c8, 0xfcb131, 0xeeeeee, 0x00a651, 0xee334e];
  const ringOffsets: Array<[number, number]> = [
    [-3.6, 0.9], [0, 0.9], [3.6, 0.9],
    [-1.8, -0.9], [1.8, -0.9],
  ];
  ringOffsets.forEach(([rx, ry], idx) => {
    const rMat = new THREE.MeshStandardMaterial({
      color: ringColors[idx],
      emissive: ringColors[idx],
      emissiveIntensity: 0.12,
      metalness: 0.3,
      roughness: 0.25,
    });
    nightMaterials.push({ mat: rMat, maxIntensity: 1.45, baseIntensity: 0.1 });
    const rMesh = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.28, 10, 24), rMat);
    rMesh.position.set(rx, ry, 0);
    olympicRingsGroup.add(rMesh);
  });
  const ringMast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.8, 6.5, 10), matWhiteSteel);
  ringMast.position.y = -3.8;
  olympicRingsGroup.add(ringMast);

  const otBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xff2424,
    emissive: 0xff1c1c,
    emissiveIntensity: 0.3,
  });
  const otBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 10), otBeaconMat);
  otBeacon.position.y = 3.4;
  olympicRingsGroup.add(otBeacon);
  beacons.push({ mat: otBeaconMat, phase: 0.6 });
  oTowerGroup.add(olympicRingsGroup);

  group.add(oTowerGroup);

  // =========================================================================
  // 4. 国家速滑馆 "冰丝带" (NATIONAL SPEED SKATING OVAL — 22 Razor-Sharp Ice Ribbons!)
  // =========================================================================
  const iceGroup = new THREE.Group();
  const iceX = -88;
  const iceZ = -906;
  iceGroup.position.set(iceX, getTerrainHeight(iceX, iceZ), iceZ);

  const icePlinth = new THREE.Mesh(new THREE.CylinderGeometry(36, 38, 1.4, 40), matPlaza);
  icePlinth.scale.set(0.84, 1, 1.06);
  icePlinth.position.y = 0.3;
  icePlinth.receiveShadow = true;
  iceGroup.add(icePlinth);

  const iceBowl = new THREE.Mesh(new THREE.CylinderGeometry(24.5, 25.5, 15.5, 44, 1, false), matDarkGlass);
  iceBowl.scale.set(1.0, 1, 1.32);
  iceBowl.position.y = 8.4;
  iceBowl.castShadow = true;
  iceBowl.receiveShadow = true;
  iceGroup.add(iceBowl);

  // Recessed cool-slate roof cap so top doesn't blur into white cloud
  const iceRoofMat = new THREE.MeshStandardMaterial({
    color: 0x9ab4cc,
    emissive: 0x16446b,
    emissiveIntensity: 0.02,
    roughness: 0.45,
    metalness: 0.2,
  });
  nightMaterials.push({ mat: iceRoofMat, maxIntensity: 0.28, baseIntensity: 0.02 });
  snowMaterials.push({ mat: iceRoofMat, baseColor: new THREE.Color(0x9ab4cc), factor: 0.72 });
  const iceRoof = new THREE.Mesh(new THREE.CylinderGeometry(24.6, 24.8, 1.4, 44), iceRoofMat);
  iceRoof.scale.set(1.0, 1, 1.32);
  iceRoof.position.y = 16.3;
  iceGroup.add(iceRoof);

  // 22 Razor-Sharp Undulating Cyan-Ice Glass Ribbons (controlled luminance so every ribbon reads crisply!)
  const iceRibbonUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
  };
  const iceRibbonShaderMat = new THREE.ShaderMaterial({
    uniforms: iceRibbonUniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightFactor;
      varying vec2 vUv;

      void main() {
        float stream1 = 0.5 + 0.5 * sin(vUv.x * 25.1327 - uTime * 2.1 + vUv.y * 14.0);
        float stream2 = 0.5 + 0.5 * sin(vUv.x * 12.566 + uTime * 1.35 - vUv.y * 20.0);
        float streak = smoothstep(0.52, 1.0, stream1) * 0.65 + smoothstep(0.68, 1.0, stream2) * 0.45;

        vec3 daySilver = vec3(0.84, 0.92, 0.98);
        vec3 colDeepAzure = vec3(0.08, 0.38, 0.78);
        vec3 colCyan = vec3(0.14, 0.76, 0.96);
        vec3 colFrost = vec3(0.68, 0.95, 1.0);

        vec3 nightCol = mix(colDeepAzure, colCyan, stream1);
        nightCol = mix(nightCol, colFrost, streak * 0.55);
        // Stay cleanly below white bloom clipping so all 22 individual ribbons stay razor sharp!
        nightCol *= (0.68 + streak * 0.46);

        vec3 finalCol = mix(daySilver, nightCol, uNightFactor);
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
  const iceRibbons = new THREE.Mesh(createIceRibbonsGeometry(25.2, 33.2, 16.5), iceRibbonShaderMat);
  iceRibbons.position.y = 0.8;
  iceGroup.add(iceRibbons);

  group.add(iceGroup);

  // =========================================================================
  // 5. 玲珑塔 (LINGLONG TOWER — Sleek Smoked-Glass + Refined Gold/Ice-Blue Edge Strips!)
  // =========================================================================
  const llGroup = new THREE.Group();
  const llX = 68;
  const llZ = -906;
  llGroup.position.set(llX, getTerrainHeight(llX, llZ), llZ);

  const llSpine = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 62, 16), matWhiteSteel);
  llSpine.position.y = 31;
  llSpine.castShadow = true;
  llGroup.add(llSpine);

  // Sleek dark architectural glass for all 7 stacked triangular pods (NO toy rainbow blocks!)
  const llGlassMat = new THREE.MeshStandardMaterial({
    color: 0x263f58,
    emissive: 0x245685,
    emissiveIntensity: 0.04,
    metalness: 0.36,
    roughness: 0.2,
  });
  nightMaterials.push({ mat: llGlassMat, maxIntensity: 0.46, baseIntensity: 0.03 });

  const llGoldEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xffd274,
    emissive: 0xffaa36,
    emissiveIntensity: 0.06,
    roughness: 0.22,
  });
  const llCyanEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x70dcff,
    emissive: 0x2cb8ff,
    emissiveIntensity: 0.06,
    roughness: 0.22,
  });
  const llEdgeMats = [llGoldEdgeMat, llCyanEdgeMat];

  for (let tier = 0; tier < 7; tier++) {
    const ty = 7.5 + tier * 7.2;
    const rad = 9.2 - tier * 0.25;

    const pod = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.96, 4.6, 3), llGlassMat);
    pod.position.y = ty;
    pod.rotation.y = Math.PI / 6;
    pod.castShadow = true;
    llGroup.add(pod);

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.12, rad * 1.12, 0.72, 3), matWhiteSteel);
    deck.position.y = ty + 2.55;
    deck.rotation.y = Math.PI / 6;
    llGroup.add(deck);

    // Refined thin glowing triangular cornice edge ribbon (alternating imperial gold & ice-blue!)
    const edgeRing = new THREE.Mesh(
      new THREE.TorusGeometry(rad * 1.12, 0.24, 6, 3),
      llEdgeMats[tier % 2]
    );
    edgeRing.rotation.x = Math.PI / 2;
    edgeRing.rotation.z = Math.PI / 3;
    edgeRing.position.y = ty + 2.55;
    llGroup.add(edgeRing);
  }

  const llSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.65, 14, 8), matWhiteSteel);
  llSpire.position.y = 66;
  llGroup.add(llSpire);
  const llBeaconMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff2020, emissiveIntensity: 0.3 });
  const llBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), llBeaconMat);
  llBeacon.position.y = 73.2;
  llGroup.add(llBeacon);
  beacons.push({ mat: llBeaconMat, phase: 2.1 });

  group.add(llGroup);

  // =========================================================================
  // 6. OLYMPIC CELEBRATION PLAZA & CEREMONIAL WATER PROMENADE
  // =========================================================================
  const plazaGroup = new THREE.Group();

  for (const side of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(20, 0.5, 142), matPlaza);
    strip.position.set(side * 24, 0.08, -844);
    strip.receiveShadow = true;
    plazaGroup.add(strip);

    const pool = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.25, 118), cubeMoatMat);
    pool.position.set(side * 24, 0.36, -844);
    plazaGroup.add(pool);
  }

  const colPositions: Array<[number, number]> = [];
  for (let z = -905; z <= -780; z += 18) {
    colPositions.push([-16, z], [16, z], [-33, z], [33, z]);
  }
  const totemShaftGeom = new THREE.CylinderGeometry(0.32, 0.45, 7.5, 8);
  const totemShaftInst = new THREE.InstancedMesh(totemShaftGeom, matWhiteSteel, colPositions.length);
  const totemGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd27d,
    emissive: 0xff9b28,
    emissiveIntensity: 0.08,
    roughness: 0.25,
  });
  nightMaterials.push({ mat: totemGlowMat, maxIntensity: 1.35, baseIntensity: 0.05 });
  const totemHeadGeom = new THREE.CylinderGeometry(0.65, 0.42, 2.2, 8);
  const totemHeadInst = new THREE.InstancedMesh(totemHeadGeom, totemGlowMat, colPositions.length);

  const dummy = new THREE.Object3D();
  colPositions.forEach(([px, pz], idx) => {
    const gy = getTerrainHeight(px, pz);
    dummy.position.set(px, gy + 3.9, pz);
    dummy.updateMatrix();
    totemShaftInst.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(px, gy + 8.6, pz);
    dummy.updateMatrix();
    totemHeadInst.setMatrixAt(idx, dummy.matrix);
  });
  totemShaftInst.instanceMatrix.needsUpdate = true;
  totemHeadInst.instanceMatrix.needsUpdate = true;
  plazaGroup.add(totemShaftInst, totemHeadInst);

  group.add(plazaGroup);

  const snowWhite = new THREE.Color(0xedf4fb);

  return {
    group,
    update(state: UpdateState) {
      const nf = state.nightFactor;
      const t = state.elapsed;
      const nightCurve = nf * nf * (3 - 2 * nf);

      waterCubeUniforms.uTime.value = t;
      waterCubeUniforms.uNightFactor.value = nightCurve;
      iceRibbonUniforms.uTime.value = t;
      iceRibbonUniforms.uNightFactor.value = nightCurve;

      olympicRingsGroup.rotation.y = t * 0.28;

      for (let i = 0; i < nightMaterials.length; i++) {
        const item = nightMaterials[i];
        const base = item.baseIntensity ?? 0.02;
        item.mat.emissiveIntensity = base + (item.maxIntensity - base) * nightCurve;
      }

      // Gentle breathing pulse on Linglong Tower's refined gold & ice-blue cornice rims
      const pulseA = 0.72 + 0.28 * Math.sin(t * 1.1);
      const pulseB = 0.72 + 0.28 * Math.sin(t * 1.1 + Math.PI);
      llGoldEdgeMat.emissiveIntensity = 0.04 + nightCurve * 1.15 * pulseA;
      llCyanEdgeMat.emissiveIntensity = 0.04 + nightCurve * 1.15 * pulseB;

      for (let i = 0; i < beacons.length; i++) {
        const b = beacons[i];
        const blink = Math.sin(t * 3.0 + b.phase) > 0.3 ? 1.0 : 0.1;
        b.mat.emissiveIntensity = (0.3 + nf * 2.2) * blink;
      }
    },
    setSnow(amount: number) {
      const a = Math.max(0, Math.min(1, amount));
      waterCubeUniforms.uSnow.value = a;
      for (const sm of snowMaterials) {
        sm.mat.color.copy(sm.baseColor).lerp(snowWhite, a * sm.factor);
      }
    },
    setSubwayXray(on: boolean) {
      for (const m of apronMaterials) {
        m.transparent = on;
        m.opacity = on ? 0.35 : 1.0;
        m.needsUpdate = true;
      }
    },
    dispose() {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    },
  };
}

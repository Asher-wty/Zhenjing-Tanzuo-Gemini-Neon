import * as THREE from 'three';
import type { AtmospherePalette, SimulationState } from '../../types';

const SHIP_COUNT = 90;
const TRAIL_SEGMENTS = 16;
const TRAIL_SAMPLES_PER_SHIP = TRAIL_SEGMENTS + 1;
const CURVE_LUT_SIZE = 256;

interface CorridorLUT {
  positions: Float32Array;
  tangents: Float32Array;
  bankAngles: Float32Array;
  length: number;
}

interface ShipAgent {
  corridorIndex: number;
  basePhase: number;
  speed: number; // fraction of closed loop per second
  lateralOffset: number;
  verticalOffset: number;
  scale: number;
  trailSpan: number; // parametric span behind ship
  colorMix: number; // 0 = golden pilgrim, 1 = ion-blue escort
  flickerSeed: number;
}

const ENGINE_VERTEX_SHADER = /* glsl */ `
attribute float aColorMix;
attribute float aPhase;

varying float vColorMix;
varying float vPhase;
varying vec3 vLocalPos;

void main() {
  vColorMix = aColorMix;
  vPhase = aPhase;
  vLocalPos = position;

  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const ENGINE_FRAGMENT_SHADER = /* glsl */ `
varying float vColorMix;
varying float vPhase;
varying vec3 vLocalPos;

uniform float uTime;
uniform float uSolarPower;
uniform float uPulseWave;
uniform vec3 uColorHot;
uniform vec3 uColorGold;
uniform vec3 uColorIon;

void main() {
  float pulse = 0.86 + 0.14 * sin(uTime * 11.0 + vPhase * 37.0);
  vec3 tint = mix(uColorGold, uColorIon, vColorMix);
  vec3 col = mix(uColorHot, tint, 0.35);
  float intensity = (1.35 + uSolarPower * 0.45 + uPulseWave * 0.85) * pulse;
  gl_FragColor = vec4(col * intensity, 1.0);
}
`;

const TRAIL_VERTEX_SHADER = /* glsl */ `
attribute vec3 aTangent;
attribute float aSide;
attribute float aProgress;
attribute float aColorMix;
attribute float aIntensity;

varying float vSide;
varying float vProgress;
varying float vColorMix;
varying float vIntensity;

uniform float uTrailWidth;
uniform float uSolarPower;
uniform float uPulseWave;

void main() {
  vSide = aSide;
  vProgress = aProgress;
  vColorMix = aColorMix;
  vIntensity = aIntensity;

  // Camera-facing spline billboard extrusion so trails remain crisp from every camera angle
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vec3 worldTangent = normalize(mat3(modelMatrix) * aTangent);
  vec3 toCam = normalize(cameraPosition - worldPos.xyz);

  vec3 crossVec = cross(worldTangent, toCam);
  float crossLen = length(crossVec);
  vec3 sideDir = crossLen > 0.001 ? (crossVec / crossLen) : vec3(0.0, 1.0, 0.0);

  // Taper smoothly from sharp engine pin to delicate trailing ribbon
  float widthBoost = 1.0 + uPulseWave * 0.45 + uSolarPower * 0.18;
  float taper = mix(1.0, 0.22, pow(aProgress, 0.85));
  float halfWidth = uTrailWidth * taper * widthBoost;

  worldPos.xyz += sideDir * (aSide * halfWidth);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const TRAIL_FRAGMENT_SHADER = /* glsl */ `
varying float vSide;
varying float vProgress;
varying float vColorMix;
varying float vIntensity;

uniform float uTime;
uniform float uSolarPower;
uniform float uPulseWave;
uniform vec3 uColorHot;
uniform vec3 uColorGold;
uniform vec3 uColorIon;

void main() {
  // Soft Gaussian cross-section across ribbon width
  float across = abs(vSide);
  float coreProfile = exp(-across * across * 14.0);
  float glowProfile = exp(-across * across * 3.4);

  // Graceful longitudinal dissipation behind the spacecraft
  float tailFade = pow(clamp(1.0 - vProgress, 0.0, 1.0), 2.15);
  float headBlend = smoothstep(0.0, 0.04, vProgress);

  // Subtle traveling ion shimmer along wake
  float shimmer = 0.88 + 0.12 * sin(vProgress * 18.0 - uTime * 9.0 + vColorMix * 12.0);

  vec3 wakeTint = mix(uColorGold, uColorIon, vColorMix);
  vec3 hotCore = mix(uColorHot, wakeTint, smoothstep(0.0, 0.32, vProgress));
  vec3 col = mix(wakeTint, hotCore, coreProfile);

  float energy = (0.72 + uSolarPower * 0.38 + uPulseWave * 0.72) * vIntensity * shimmer;
  float alpha = (coreProfile * 0.75 + glowProfile * 0.42) * tailFade * (0.65 + 0.35 * headBlend);
  alpha = clamp(alpha * energy, 0.0, 1.0);

  if (alpha < 0.004) discard;

  gl_FragColor = vec4(col * alpha * 1.15, alpha);
}
`;

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Sculpted miniature swept-delta pilgrim spacecraft (~0.48 units long, oriented along +Z).
 * Built with sharp non-indexed facets so specular starlight glints crisply on the hull!
 */
function createSpacecraftGeometry(): THREE.BufferGeometry {
  const vertices: number[] = [];

  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    vertices.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  // Key fuselage & swept-delta wing control points (+Z is nose forward, -Z is engine tail)
  const nose: [number, number, number] = [0.0, -0.005, 0.28];
  const spineTop: [number, number, number] = [0.0, 0.062, 0.01];
  const tailTop: [number, number, number] = [0.0, 0.036, -0.21];
  const bellyMid: [number, number, number] = [0.0, -0.034, 0.02];
  const tailBottom: [number, number, number] = [0.0, -0.022, -0.20];

  const wingTipL: [number, number, number] = [-0.24, -0.016, -0.17];
  const wingTipR: [number, number, number] = [0.24, -0.016, -0.17];
  const wingMidL: [number, number, number] = [-0.11, 0.014, 0.03];
  const wingMidR: [number, number, number] = [0.11, 0.014, 0.03];
  const wingAftL: [number, number, number] = [-0.075, 0.005, -0.21];
  const wingAftR: [number, number, number] = [0.075, 0.005, -0.21];

  // Upper delta carapace (strict outward-pointing CCW winding)
  pushTri(nose, spineTop, wingMidL);
  pushTri(nose, wingMidR, spineTop);
  pushTri(spineTop, wingAftL, wingMidL);
  pushTri(spineTop, wingMidR, wingAftR);
  pushTri(spineTop, tailTop, wingAftL);
  pushTri(spineTop, wingAftR, tailTop);

  // Outer swept wing blades (upper, outward +Y)
  pushTri(wingMidL, wingAftL, wingTipL);
  pushTri(wingMidR, wingTipR, wingAftR);

  // Lower keel & wing undersides (outward -Y)
  pushTri(nose, wingMidL, bellyMid);
  pushTri(nose, bellyMid, wingMidR);
  pushTri(bellyMid, wingMidL, wingAftL);
  pushTri(bellyMid, wingAftR, wingMidR);
  pushTri(bellyMid, wingAftL, tailBottom);
  pushTri(bellyMid, tailBottom, wingAftR);
  pushTri(wingMidL, wingTipL, wingAftL);
  pushTri(wingMidR, wingAftR, wingTipR);

  // Recessed aft engine bulkhead (outward -Z)
  pushTri(tailTop, tailBottom, wingAftL);
  pushTri(tailTop, wingAftR, tailBottom);

  // Sleek dorsal stabilizer fin (twin angled facets, outward -X / +X / -Z)
  const finPeak: [number, number, number] = [0.0, 0.115, -0.19];
  const finBaseL: [number, number, number] = [-0.014, 0.036, -0.19];
  const finBaseR: [number, number, number] = [0.014, 0.036, -0.19];
  pushTri(spineTop, finPeak, finBaseL);
  pushTri(spineTop, finBaseR, finPeak);
  pushTri(finPeak, tailTop, finBaseL);
  pushTri(finPeak, finBaseR, tailTop);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds 6 curated closed 3D orbital traffic corridors strictly maintaining safe architectural clearance
 * (all corridors remain safely outside r > 17.5 from star core, weaving over viaducts, outside the dais,
 * beneath/around outer astrolabe rings, and between levitating monoliths).
 */
function createCorridorLUTs(): CorridorLUT[] {
  const curves: THREE.CatmullRomCurve3[] = [];

  // Corridor 0: Grand Equatorial Pilgrimage Highway (r = 30..36, y = -4.5..+3.0 — gliding cleanly above the 4 viaducts at y=-9.5)
  {
    const pts: THREE.Vector3[] = [];
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 32.5 + Math.sin(a * 2.0 + 0.5) * 3.5;
      const y = -1.2 + Math.sin(a * 3.0) * 3.2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    curves.push(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5));
  }

  // Corridor 1: High Cathedral Crown Orbit (r = 21..28, y = +12..+20 — soaring majestically over arches & rings)
  {
    const pts: THREE.Vector3[] = [];
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 24.5 + Math.cos(a * 2.0) * 3.4;
      const y = 15.8 + Math.sin(a + 0.8) * 3.8;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    curves.push(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5));
  }

  // Corridor 2: Lower Viaduct Approach Stream (r = 23..32, y = -14.8..-11.6 — gracefully under viaducts y=-9.5, outside dais r=18.5)
  {
    const pts: THREE.Vector3[] = [];
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = -(i / n) * Math.PI * 2; // counter-rotating stream
      const r = 27.5 + Math.sin(a * 4.0) * 3.8;
      const y = -13.2 + Math.cos(a * 2.0) * 1.4;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    curves.push(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5));
  }

  // Corridor 3: Outer Monolith Slalom Loop (r = 38..49, y = -2..+12 — weaving between levitating monoliths r=33..45)
  {
    const pts: THREE.Vector3[] = [];
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 43.0 + Math.sin(a * 3.0 + 0.4) * 5.6;
      const y = 4.8 + Math.cos(a * 2.0 - 0.7) * 6.5;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    curves.push(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5));
  }

  // Corridor 4: Diagonal Ascending Astrolabe Sweep (r = 28..35, y = -12..+16 — sweeping inclined ellipse)
  {
    const pts: THREE.Vector3[] = [];
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 31.5 + Math.cos(a * 2.0 + 1.1) * 3.2;
      const y = Math.sin(a - 0.4) * 13.5 + 1.5;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    curves.push(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5));
  }

  // Corridor 5: Counter-Orbiting High Sentinel Ring (r = 29..41, y = +5..+18 — counter-flow panoramic depth)
  {
    const pts: THREE.Vector3[] = [];
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = -(i / n) * Math.PI * 2 + 0.35;
      const r = 35.0 + Math.sin(a * 2.0 - 0.8) * 5.2;
      const y = 11.2 + Math.sin(a * 3.0 + 0.5) * 5.8;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    curves.push(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5));
  }

  // Bake each curve into an ultra-fast typed-array LUT for zero-GC updates
  const luts: CorridorLUT[] = [];
  const pPrev = new THREE.Vector3();
  const pCurr = new THREE.Vector3();
  const pNext = new THREE.Vector3();
  const tPrev = new THREE.Vector3();
  const tNext = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const lateral = new THREE.Vector3();

  for (const curve of curves) {
    const positions = new Float32Array(CURVE_LUT_SIZE * 3);
    const tangents = new Float32Array(CURVE_LUT_SIZE * 3);
    const bankAngles = new Float32Array(CURVE_LUT_SIZE);
    const length = curve.getLength();

    for (let i = 0; i < CURVE_LUT_SIZE; i++) {
      const u = i / CURVE_LUT_SIZE;
      const uPrev = (i - 1 + CURVE_LUT_SIZE) % CURVE_LUT_SIZE / CURVE_LUT_SIZE;
      const uNext = (i + 1) % CURVE_LUT_SIZE / CURVE_LUT_SIZE;

      curve.getPointAt(u, pCurr);
      curve.getPointAt(uPrev, pPrev);
      curve.getPointAt(uNext, pNext);

      tPrev.subVectors(pCurr, pPrev).normalize();
      tNext.subVectors(pNext, pCurr).normalize();

      const tan = tPrev.clone().add(tNext).normalize();
      positions[i * 3] = pCurr.x;
      positions[i * 3 + 1] = pCurr.y;
      positions[i * 3 + 2] = pCurr.z;

      tangents[i * 3] = tan.x;
      tangents[i * 3 + 1] = tan.y;
      tangents[i * 3 + 2] = tan.z;

      // Compute graceful aerodynamic banking angle from horizontal turn curvature
      lateral.crossVectors(worldUp, tan).normalize();
      const curvature = tNext.clone().sub(tPrev).dot(lateral);
      bankAngles[i] = THREE.MathUtils.clamp(curvature * 14.0, -0.58, 0.58);
    }

    luts.push({ positions, tangents, bankAngles, length });
  }

  return luts;
}

export class OrbitalFleet {
  readonly group: THREE.Group;

  private readonly corridors: CorridorLUT[];
  private readonly ships: ShipAgent[];

  private readonly hullGeometry: THREE.BufferGeometry;
  private readonly hullMaterial: THREE.MeshStandardMaterial;
  private readonly hullMesh: THREE.InstancedMesh;

  private readonly engineGeometry: THREE.BufferGeometry;
  private readonly engineMaterial: THREE.ShaderMaterial;
  private readonly engineMesh: THREE.InstancedMesh;

  private readonly trailGeometry: THREE.BufferGeometry;
  private readonly trailMaterial: THREE.ShaderMaterial;
  private readonly trailMesh: THREE.Mesh;
  private readonly trailPosArray: Float32Array;
  private readonly trailTanArray: Float32Array;
  private readonly trailPosAttr: THREE.BufferAttribute;
  private readonly trailTanAttr: THREE.BufferAttribute;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpTan = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpBasis = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpBankQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEnginePos = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  private readonly targetHot = new THREE.Color();
  private readonly targetGold = new THREE.Color();
  private readonly targetIon = new THREE.Color();
  private initializedPalette = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'OrbitalFleet';

    this.corridors = createCorridorLUTs();
    this.ships = this.createShipRoster();

    // 1) Sculpted swept-delta hulls (90 instances, 1 draw call)
    this.hullGeometry = createSpacecraftGeometry();
    this.hullMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#202838'),
      metalness: 0.84,
      roughness: 0.30,
    });
    this.hullMesh = new THREE.InstancedMesh(this.hullGeometry, this.hullMaterial, SHIP_COUNT);
    this.hullMesh.name = 'PilgrimFleetHulls';
    this.hullMesh.frustumCulled = false;
    this.hullMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.hullMesh);

    // 2) Pinpoint glowing engine thruster cores (90 instances, 1 draw call)
    this.engineGeometry = new THREE.OctahedronGeometry(0.068, 0);
    this.engineGeometry.scale(1.0, 0.72, 1.85);

    const engineColorMix = new Float32Array(SHIP_COUNT);
    const enginePhase = new Float32Array(SHIP_COUNT);
    for (let i = 0; i < SHIP_COUNT; i++) {
      engineColorMix[i] = this.ships[i].colorMix;
      enginePhase[i] = this.ships[i].flickerSeed;
    }
    this.engineGeometry.setAttribute('aColorMix', new THREE.InstancedBufferAttribute(engineColorMix, 1));
    this.engineGeometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(enginePhase, 1));

    this.engineMaterial = new THREE.ShaderMaterial({
      vertexShader: ENGINE_VERTEX_SHADER,
      fragmentShader: ENGINE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0.0 },
        uColorHot: { value: new THREE.Color('#FFF7E4') },
        uColorGold: { value: new THREE.Color('#D9A75B') },
        uColorIon: { value: new THREE.Color('#4B86C4') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.engineMesh = new THREE.InstancedMesh(this.engineGeometry, this.engineMaterial, SHIP_COUNT);
    this.engineMesh.name = 'PilgrimFleetEngines';
    this.engineMesh.frustumCulled = false;
    this.engineMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.engineMesh);

    // 3) Curved camera-facing glowing wake ribbons (all 90 trails in 1 single draw call!)
    const totalVerts = SHIP_COUNT * TRAIL_SAMPLES_PER_SHIP * 2;
    this.trailPosArray = new Float32Array(totalVerts * 3);
    this.trailTanArray = new Float32Array(totalVerts * 3);
    const sides = new Float32Array(totalVerts);
    const progresses = new Float32Array(totalVerts);
    const colorMixes = new Float32Array(totalVerts);
    const intensities = new Float32Array(totalVerts);
    const indices: number[] = [];

    for (let s = 0; s < SHIP_COUNT; s++) {
      const ship = this.ships[s];
      const baseVert = s * TRAIL_SAMPLES_PER_SHIP * 2;
      const intensity = 0.78 + (ship.scale - 0.85) * 0.45;

      for (let k = 0; k < TRAIL_SAMPLES_PER_SHIP; k++) {
        const progress = k / TRAIL_SEGMENTS;
        const vL = baseVert + k * 2;
        const vR = vL + 1;

        sides[vL] = -1.0;
        sides[vR] = 1.0;
        progresses[vL] = progress;
        progresses[vR] = progress;
        colorMixes[vL] = ship.colorMix;
        colorMixes[vR] = ship.colorMix;
        intensities[vL] = intensity;
        intensities[vR] = intensity;

        if (k < TRAIL_SEGMENTS) {
          const nL = vL + 2;
          const nR = vR + 2;
          indices.push(vL, vR, nL);
          indices.push(vR, nR, nL);
        }
      }
    }

    this.trailGeometry = new THREE.BufferGeometry();
    this.trailPosAttr = new THREE.BufferAttribute(this.trailPosArray, 3);
    this.trailPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.trailTanAttr = new THREE.BufferAttribute(this.trailTanArray, 3);
    this.trailTanAttr.setUsage(THREE.DynamicDrawUsage);

    this.trailGeometry.setAttribute('position', this.trailPosAttr);
    this.trailGeometry.setAttribute('aTangent', this.trailTanAttr);
    this.trailGeometry.setAttribute('aSide', new THREE.BufferAttribute(sides, 1));
    this.trailGeometry.setAttribute('aProgress', new THREE.BufferAttribute(progresses, 1));
    this.trailGeometry.setAttribute('aColorMix', new THREE.BufferAttribute(colorMixes, 1));
    this.trailGeometry.setAttribute('aIntensity', new THREE.BufferAttribute(intensities, 1));
    this.trailGeometry.setIndex(indices);

    this.trailMaterial = new THREE.ShaderMaterial({
      vertexShader: TRAIL_VERTEX_SHADER,
      fragmentShader: TRAIL_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uTrailWidth: { value: 0.145 },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0.0 },
        uColorHot: { value: new THREE.Color('#FFF7E4') },
        uColorGold: { value: new THREE.Color('#D9A75B') },
        uColorIon: { value: new THREE.Color('#4B86C4') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.trailMesh = new THREE.Mesh(this.trailGeometry, this.trailMaterial);
    this.trailMesh.name = 'PilgrimFleetTrails';
    this.trailMesh.frustumCulled = false;
    this.trailMesh.renderOrder = 7;
    this.group.add(this.trailMesh);
  }

  private createShipRoster(): ShipAgent[] {
    const rng = seededRandom(42077);
    const ships: ShipAgent[] = [];

    // Distribute 90 ships in realistic convoy clusters across the 6 corridors
    const countsPerCorridor = [20, 14, 14, 16, 14, 12];
    let idx = 0;

    for (let c = 0; c < countsPerCorridor.length; c++) {
      const count = countsPerCorridor[c];
      const lut = this.corridors[c];
      // Target world speed around 3.2..5.0 units/s for majestic monumental scale
      const baseWorldSpeed = 3.5 + (c % 3) * 0.45;
      const baseParamSpeed = baseWorldSpeed / lut.length;

      for (let j = 0; j < count; j++) {
        // Cluster into loose 2-3 ship formations with natural spacing
        const clusterBase = Math.floor(j / 3) / Math.ceil(count / 3);
        const formationOffset = (j % 3) * 0.017 + (rng() - 0.5) * 0.012;
        const phase = (clusterBase + formationOffset + c * 0.137 + 1.0) % 1.0;

        // Lateral & vertical lane offsets (kept tight so lanes stay clean and collision-free)
        const lateralOffset = (rng() - 0.5) * 3.4;
        const verticalOffset = (rng() - 0.5) * 1.9;
        const speedJitter = 0.88 + rng() * 0.24;
        const scale = 0.82 + rng() * 0.48; // ~0.40..0.62 units long
        const trailLengthUnits = 4.6 + rng() * 4.4;

        // 65% warm golden pilgrims, 35% stratospheric ion-blue escorts
        const colorMix = rng() < 0.65 ? rng() * 0.22 : 0.78 + rng() * 0.22;

        ships.push({
          corridorIndex: c,
          basePhase: phase,
          speed: baseParamSpeed * speedJitter,
          lateralOffset,
          verticalOffset,
          scale,
          trailSpan: trailLengthUnits / lut.length,
          colorMix,
          flickerSeed: idx * 0.713 + rng(),
        });
        idx++;
      }
    }

    return ships;
  }

  private sampleCorridor(
    lut: CorridorLUT,
    uRaw: number,
    lateralOffset: number,
    verticalOffset: number,
    outPos: THREE.Vector3,
    outTan: THREE.Vector3,
  ): number {
    const u = ((uRaw % 1.0) + 1.0) % 1.0;
    const fIdx = u * CURVE_LUT_SIZE;
    const i0 = Math.floor(fIdx) % CURVE_LUT_SIZE;
    const i1 = (i0 + 1) % CURVE_LUT_SIZE;
    const frac = fIdx - Math.floor(fIdx);

    const p = lut.positions;
    const t = lut.tangents;
    const i03 = i0 * 3;
    const i13 = i1 * 3;

    outPos.set(
      p[i03] + (p[i13] - p[i03]) * frac,
      p[i03 + 1] + (p[i13 + 1] - p[i03 + 1]) * frac,
      p[i03 + 2] + (p[i13 + 2] - p[i03 + 2]) * frac,
    );

    outTan
      .set(
        t[i03] + (t[i13] - t[i03]) * frac,
        t[i03 + 1] + (t[i13 + 1] - t[i03 + 1]) * frac,
        t[i03 + 2] + (t[i13 + 2] - t[i03 + 2]) * frac,
      )
      .normalize();

    // Apply consistent lane offset perpendicular to forward tangent
    this.tmpRight.crossVectors(this.worldUp, outTan);
    if (this.tmpRight.lengthSq() < 1e-5) {
      this.tmpRight.set(1, 0, 0);
    } else {
      this.tmpRight.normalize();
    }
    this.tmpUp.crossVectors(outTan, this.tmpRight).normalize();

    outPos.addScaledVector(this.tmpRight, lateralOffset);
    outPos.addScaledVector(this.tmpUp, verticalOffset);

    return lut.bankAngles[i0] + (lut.bankAngles[i1] - lut.bankAngles[i0]) * frac;
  }

  update(dt: number, elapsed: number, state: SimulationState, palette: AtmospherePalette): void {
    // Use continuous orbital clock incorporating timelineTime when in director mode for deterministic captures
    const fleetTime = state.mode === 'director' ? state.timelineTime + 12.0 : elapsed;

    this.engineMaterial.uniforms.uTime.value = elapsed;
    this.engineMaterial.uniforms.uSolarPower.value = state.solarPower;
    this.engineMaterial.uniforms.uPulseWave.value = state.pulseWave;

    this.trailMaterial.uniforms.uTime.value = elapsed;
    this.trailMaterial.uniforms.uSolarPower.value = state.solarPower;
    this.trailMaterial.uniforms.uPulseWave.value = state.pulseWave;

    this.targetHot.set(palette.starCoreHot);
    this.targetGold.set(palette.accentGold);
    this.targetIon.set(palette.rimLight);

    if (!this.initializedPalette) {
      this.engineMaterial.uniforms.uColorHot.value.copy(this.targetHot);
      this.engineMaterial.uniforms.uColorGold.value.copy(this.targetGold);
      this.engineMaterial.uniforms.uColorIon.value.copy(this.targetIon);
      this.trailMaterial.uniforms.uColorHot.value.copy(this.targetHot);
      this.trailMaterial.uniforms.uColorGold.value.copy(this.targetGold);
      this.trailMaterial.uniforms.uColorIon.value.copy(this.targetIon);
      this.initializedPalette = true;
    } else {
      const alpha = Math.min(1.0, dt * 4.5);
      this.engineMaterial.uniforms.uColorHot.value.lerp(this.targetHot, alpha);
      this.engineMaterial.uniforms.uColorGold.value.lerp(this.targetGold, alpha);
      this.engineMaterial.uniforms.uColorIon.value.lerp(this.targetIon, alpha);
      this.trailMaterial.uniforms.uColorHot.value.lerp(this.targetHot, alpha);
      this.trailMaterial.uniforms.uColorGold.value.lerp(this.targetGold, alpha);
      this.trailMaterial.uniforms.uColorIon.value.lerp(this.targetIon, alpha);
    }

    const posArr = this.trailPosArray;
    const tanArr = this.trailTanArray;

    for (let s = 0; s < SHIP_COUNT; s++) {
      const ship = this.ships[s];
      const lut = this.corridors[ship.corridorIndex];
      const headU = ship.basePhase + fleetTime * ship.speed;

      // Subtle living lane sway so formation feels organically piloted
      const latSway = ship.lateralOffset + Math.sin(fleetTime * 0.45 + ship.flickerSeed * 4.0) * 0.35;
      const vertSway = ship.verticalOffset + Math.cos(fleetTime * 0.38 + ship.flickerSeed * 6.0) * 0.22;

      const bankAngle = this.sampleCorridor(lut, headU, latSway, vertSway, this.tmpPos, this.tmpTan);

      // Build orientation basis (+Z forward along tangent, banked smoothly into turns)
      this.tmpRight.crossVectors(this.worldUp, this.tmpTan);
      if (this.tmpRight.lengthSq() < 1e-5) {
        this.tmpRight.set(1, 0, 0);
      } else {
        this.tmpRight.normalize();
      }
      this.tmpUp.crossVectors(this.tmpTan, this.tmpRight).normalize();

      this.tmpBasis.makeBasis(this.tmpRight, this.tmpUp, this.tmpTan);
      this.tmpQuat.setFromRotationMatrix(this.tmpBasis);
      this.tmpBankQuat.setFromAxisAngle(this.tmpTan, bankAngle);
      this.tmpQuat.premultiply(this.tmpBankQuat);

      // Ship hull transform
      this.tmpScale.setScalar(ship.scale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.hullMesh.setMatrixAt(s, this.tmpMat);

      // Engine pinpoint positioned right at aft thruster nozzle (-0.23 * scale along forward tangent)
      this.tmpEnginePos.copy(this.tmpPos).addScaledVector(this.tmpTan, -0.23 * ship.scale);
      const engineFlare = ship.scale * (0.95 + state.pulseWave * 0.45);
      this.tmpScale.setScalar(engineFlare);
      this.tmpMat.compose(this.tmpEnginePos, this.tmpQuat, this.tmpScale);
      this.engineMesh.setMatrixAt(s, this.tmpMat);

      // Deterministic curved wake ribbon sampled cleanly behind the ship along its corridor spline
      const baseVert = s * TRAIL_SAMPLES_PER_SHIP * 2;
      const stepU = ship.trailSpan / TRAIL_SEGMENTS;

      for (let k = 0; k < TRAIL_SAMPLES_PER_SHIP; k++) {
        const sampleU = headU - k * stepU;
        if (k === 0) {
          // Anchor start of wake directly to engine thruster glow
          this.tmpPos.copy(this.tmpEnginePos);
        } else {
          this.sampleCorridor(lut, sampleU, latSway, vertSway, this.tmpPos, this.tmpTan);
        }

        const vL = (baseVert + k * 2) * 3;
        const vR = vL + 3;

        posArr[vL] = this.tmpPos.x;
        posArr[vL + 1] = this.tmpPos.y;
        posArr[vL + 2] = this.tmpPos.z;
        posArr[vR] = this.tmpPos.x;
        posArr[vR + 1] = this.tmpPos.y;
        posArr[vR + 2] = this.tmpPos.z;

        tanArr[vL] = this.tmpTan.x;
        tanArr[vL + 1] = this.tmpTan.y;
        tanArr[vL + 2] = this.tmpTan.z;
        tanArr[vR] = this.tmpTan.x;
        tanArr[vR + 1] = this.tmpTan.y;
        tanArr[vR + 2] = this.tmpTan.z;
      }
    }

    this.hullMesh.instanceMatrix.needsUpdate = true;
    this.engineMesh.instanceMatrix.needsUpdate = true;
    this.trailPosAttr.needsUpdate = true;
    this.trailTanAttr.needsUpdate = true;
  }

  dispose(): void {
    this.hullGeometry.dispose();
    this.hullMaterial.dispose();
    this.engineGeometry.dispose();
    this.engineMaterial.dispose();
    this.trailGeometry.dispose();
    this.trailMaterial.dispose();
  }
}

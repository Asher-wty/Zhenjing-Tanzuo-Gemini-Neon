import * as THREE from 'three';
import type {
  BiomeId,
  CheckpointDef,
  RoadData,
  RoadSample,
  WeatherPresetId,
} from '../types';
import {
  BONUS_BOARDS,
  DANGER_SIGNS,
  DRIFT_ZONES,
  MT_FUJI_POS,
  ROAD_LIST,
  ROADS,
  SPEED_TRAPS,
  WATER_LEVEL,
  getBiomeAt,
  getTerrainHeight,
  headingFromVector,
} from './worldMath';
import { SkyWeatherSystem } from './SkyWeatherSystem';
import {
  createOceanWaterMaterial,
  createRoadMaterial,
  createTerrainMaterial,
  type OceanMaterialBundle,
  type RoadMaterialBundle,
  type TerrainMaterialBundle,
} from './RoadShader';
import { EnvironmentProps } from './EnvironmentProps';

function biomeToCode(biome: BiomeId): number {
  switch (biome) {
    case 'festival':
      return 0;
    case 'wangan':
      return 1;
    case 'hakone':
      return 2;
    case 'kyoto':
      return 3;
  }
}

const FUJI_VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vHeightNorm;
varying float vRadialAngle;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vHeightNorm = clamp((position.y) / 960.0, 0.0, 1.0);
  vRadialAngle = atan(position.z, position.x);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FUJI_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uHorizonColor;
uniform vec3 uZenithColor;
uniform vec3 uFogColor;
uniform float uNightFactor;
uniform float uLightning;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vHeightNorm;
varying float vRadialAngle;

float fHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float fNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x),
    mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * fNoise(p);
    p = p * 2.05 + vec2(11.7, 6.3);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);

  // Authentic natural Mt. Fuji snowcap: smooth upper snowfield breaking into organic FBM fingers on mid-flanks
  float organicNoise = (fFbm(vWorldPos.xz * 0.0042) - 0.5) * 0.14;
  float subtleRidge = sin(vRadialAngle * 9.0 + fNoise(vWorldPos.xz * 0.003) * 2.5) * 0.032;
  float snowLine = 0.54 + organicNoise + subtleRidge * (1.0 - smoothstep(0.55, 0.82, vHeightNorm));
  float snowMask = smoothstep(snowLine - 0.055, snowLine + 0.065, vHeightNorm);

  // Volcanic blue-slate basalt cone transitioning smoothly into dark forested Hakone foothills
  vec3 foothillCol = vec3(0.11, 0.17, 0.15);
  vec3 basaltCol = vec3(0.16, 0.17, 0.24);
  vec3 baseRock = mix(foothillCol, basaltCol, smoothstep(0.08, 0.44, vHeightNorm));
  baseRock *= (0.86 + 0.26 * fFbm(vWorldPos.xz * 0.011));

  // Crisp silky alpine snow albedo
  vec3 snowCol = vec3(0.95, 0.96, 1.0);
  vec3 albedo = mix(baseRock, snowCol, snowMask);

  // Directional sun illumination + dramatic Sunset/Dawn Alpenglow ("Akafuji / Red Fuji"!)
  float ndotl = dot(N, L);
  float lit = smoothstep(-0.22, 0.68, ndotl);
  float sunLow = clamp(1.0 - L.y * 2.2, 0.0, 1.0) * (1.0 - uNightFactor * 0.72);

  vec3 ambient = mix(uZenithColor * 0.44 + vec3(0.08, 0.10, 0.18), uHorizonColor * 0.50, 0.48);
  vec3 directLight = uSunColor * (0.95 + 0.62 * snowMask) * lit * mix(1.42, 0.58, uNightFactor);

  // Warm rose-coral alpenglow kissing Fuji's snowy crown at sunset & dawn
  vec3 alpenglow = uSunColor * vec3(1.16, 0.72, 0.68) * snowMask * (0.35 + 0.65 * lit) * sunLow * 0.82;

  // Soft atmospheric rim backlighting when sun sits behind Mt. Fuji
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.4) * pow(max(dot(-V, L), 0.0), 2.2);
  vec3 rimGlow = uSunColor * rim * (0.42 + 0.58 * snowMask) * 0.78;

  vec3 col = albedo * (ambient + directLight) + alpenglow + rimGlow;

  // Cyber Typhoon lightning silhouette flash across Fuji's snow crown!
  col += mix(vec3(0.32, 0.62, 1.0), vec3(0.9, 1.15, 1.5), snowMask) * uLightning * 0.95;

  // Silky aerial perspective haze: softly melts Fuji's base into valley mist while keeping the snowy summit crisp!
  float dist = length(cameraPosition - vWorldPos);
  float baseHaze = smoothstep(800.0, 4800.0, dist) * mix(0.50, 0.22, snowMask);
  float valleyMist = exp(-max(vWorldPos.y, 0.0) * 0.0046) * 0.78;
  float hazeFactor = clamp(max(baseHaze, valleyMist * 0.82), 0.0, 0.80);
  vec3 hazeTint = mix(uFogColor, uHorizonColor, 0.58);
  col = mix(col, hazeTint, hazeFactor);

  gl_FragColor = vec4(col, 1.0);
}
`;

const RAMP_CHEVRON_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RAMP_CHEVRON_FRAG = /* glsl */ `
uniform float uTime;
uniform float uNeonIntensity;
varying vec2 vUv;

void main() {
  // Base dark carbon-grip ramp deck with animated neon cyan/magenta speed-boost chevrons scrolling forward!
  vec3 base = vec3(0.08, 0.10, 0.14);

  // Side neon guide rails
  float sideRail = step(0.90, abs(vUv.x - 0.5) * 2.0);

  // Scrolling V-chevrons pointing up the launch lip (vUv.y 0 -> 1)
  float centeredX = abs(vUv.x - 0.5) * 2.0;
  float scroll = fract(vUv.y * 5.0 - uTime * 2.2 - centeredX * 0.65);
  float chev = smoothstep(0.08, 0.18, scroll) * (1.0 - smoothstep(0.36, 0.48, scroll)) * (1.0 - smoothstep(0.75, 0.85, centeredX));

  // Intense launch lip glow at crest (vUv.y -> 1.0)
  float crestGlow = smoothstep(0.84, 0.98, vUv.y);

  vec3 cyan = vec3(0.05, 0.95, 1.45);
  vec3 magenta = vec3(1.45, 0.18, 0.75);
  vec3 gold = vec3(1.55, 0.92, 0.18);

  float nScale = max(0.65, uNeonIntensity);
  vec3 col = base;
  col += mix(cyan, magenta, vUv.y) * chev * 1.45 * nScale;
  col += magenta * sideRail * 1.6 * nScale;
  col += gold * crestGlow * 1.35 * nScale;

  gl_FragColor = vec4(col, 1.0);
}
`;

const CHECKPOINT_PILLAR_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CHECKPOINT_PILLAR_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uOpacity;
uniform float uPulse;

varying vec2 vUv;

void main() {
  // Rising holographic energy scanlines + soft top & bottom fade
  float scan = 0.65 + 0.35 * sin(vUv.y * 32.0 - uTime * 7.5);
  float vFade = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.25);
  float alpha = vFade * scan * uOpacity;
  vec3 col = uColor * (1.35 + uPulse * 0.95);
  gl_FragColor = vec4(col, alpha);
}
`;

interface BonusBoardVisual {
  id: string;
  root: THREE.Group;
  spinner: THREE.Group;
  baseY: number;
  phase: number;
  smashed: boolean;
}

interface ShardParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface CheckpointGateVisual {
  root: THREE.Group;
  leftPillar: THREE.Mesh;
  rightPillar: THREE.Mesh;
  archBeam: THREE.Mesh;
  groundStrip: THREE.Mesh;
  pillarMat: THREE.ShaderMaterial;
  archMat: THREE.MeshBasicMaterial;
}

export class WorldRenderer {
  readonly group: THREE.Group;
  readonly sky: SkyWeatherSystem;

  private readonly scene: THREE.Scene;
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly roadBundle: RoadMaterialBundle;
  private readonly oceanBundle: OceanMaterialBundle;
  private readonly terrainBundle: TerrainMaterialBundle;
  private readonly props: EnvironmentProps;

  private fujiMaterial: THREE.ShaderMaterial | null = null;
  private rampChevronMat: THREE.ShaderMaterial | null = null;
  private readonly stuntGlowMats: THREE.MeshStandardMaterial[] = [];

  // 20 Floating Rotating Bonus Boards + Smash Shatter Shard Pool
  private readonly bonusBoards = new Map<string, BonusBoardVisual>();
  private readonly shardPool: ShardParticle[] = [];

  // Dynamic Event Checkpoint Gate Visuals (Active + Next Preview)
  private readonly checkpointGates: CheckpointGateVisual[] = [];
  private activeCheckpoints: CheckpointDef[] = [];
  private activeCheckpointIndex = 0;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'HorizonWorldRoot';

    // 1. Dynamic Sky, Volumetric Clouds, Rain, Lighting & PMREM System
    this.sky = new SkyWeatherSystem(scene, renderer);

    // 2. Shared Custom Materials
    this.roadBundle = createRoadMaterial();
    this.oceanBundle = createOceanWaterMaterial();
    this.terrainBundle = createTerrainMaterial();
    this.track(this.roadBundle.material);
    this.track(this.oceanBundle.material);
    this.track(this.terrainBundle.material);

    // 3. Core World Geometry
    this.buildSeamlessTerrain();
    this.buildMountFuji();
    this.buildTokyoBayOcean();
    this.buildRoadNetworkBridgesAndGuardrails();
    this.buildDangerSignStuntRamps();
    this.buildSpeedTrapsAndDriftZones();
    this.buildBonusBoards();
    this.buildEventCheckpointPool();

    // 4. Instanced Living Japan Environment (Festival, Wangan, Hakone, Kyoto)
    this.props = new EnvironmentProps();
    this.group.add(this.props.group);

    this.scene.add(this.group);
    this.syncWeatherUniforms();
  }

  private track<T extends { dispose(): void }>(obj: T): T {
    this.disposables.push(obj);
    return obj;
  }

  // -------------------------------------------------------------------------
  // 1. HIGH-RESOLUTION SEAMLESS TERRAIN MESH (240x240 covering [-1850, 1850])
  // -------------------------------------------------------------------------
  private buildSeamlessTerrain(): void {
    const size = 3700; // [-1850, 1850]
    const segs = 240;
    const geo = this.track(new THREE.PlaneGeometry(size, size, segs, segs));
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const count = pos.count;
    const colors = new Float32Array(count * 3);

    // Physically calibrated lush Japanese sRGB albedos (prevents shadowed Kyoto/Hakone hillsides from crushing black!)
    const cFest = new THREE.Color('#548a48');
    const cFestMeadow = new THREE.Color('#6f9c54');
    const cHakoneGrass = new THREE.Color('#4c8045');
    const cHakoneAutumn = new THREE.Color('#c86434');
    const cKyotoMoss = new THREE.Color('#467e4b');
    const cKyotoCedar = new THREE.Color('#6e7c3e');
    const cWanganCoast = new THREE.Color('#586c57');
    const cAlpine = new THREE.Color('#6a7284');
    const cTmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const biome = getBiomeAt(x, z);
      if (biome === 'festival') {
        const meadowVar = 0.5 + 0.5 * Math.sin(x * 0.015 + z * 0.011);
        cTmp.copy(cFest).lerp(cFestMeadow, meadowVar * 0.45);
      } else if (biome === 'wangan') {
        cTmp.copy(cWanganCoast);
      } else if (biome === 'kyoto') {
        const mossVar = 0.5 + 0.5 * Math.sin(x * 0.012 + z * 0.014);
        cTmp.copy(cKyotoMoss).lerp(cKyotoCedar, mossVar * 0.42);
      } else {
        // Hakone: vibrant green lower slopes blending into warm crimson-amber autumn maples & volcanic alpine scree
        const autumnPatch = 0.5 + 0.5 * Math.sin(x * 0.011 - z * 0.013);
        cTmp.copy(cHakoneGrass).lerp(cHakoneAutumn, autumnPatch * 0.56);
        if (y > 68) {
          cTmp.lerp(cAlpine, THREE.MathUtils.clamp((y - 68) / 42, 0, 1));
        }
      }

      colors[i * 3 + 0] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(geo, this.terrainBundle.material);
    terrainMesh.name = 'JapanTerrain';
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = false;
    this.group.add(terrainMesh);
  }

  // -------------------------------------------------------------------------
  // 2. COLOSSAL ICONIC MOUNT FUJI AT MT_FUJI_POS (-200, 0, -2100)
  // -------------------------------------------------------------------------
  private buildMountFuji(): void {
    const radialSegs = 96;
    const heightRings = 52;
    const baseRadius = 1520;
    const summitRadius = 126; // Authentic broad flat volcanic caldera plateau!
    const peakHeight = 940;

    const vertCount = (heightRings + 1) * (radialSegs + 1);
    const positions = new Float32Array(vertCount * 3);
    const indices: number[] = [];

    let vIdx = 0;
    for (let r = 0; r <= heightRings; r++) {
      const v = r / heightRings; // 0 = base, 1 = summit caldera rim
      // Graceful authentic Japanese concave catenary sweep flaring wide at base and flattening cleanly at the caldera
      const radiusProfile = Math.pow(1 - v, 1.40);
      const baseR = THREE.MathUtils.lerp(summitRadius, baseRadius, radiusProfile);
      // Slight gentle dome shoulder tapering smoothly into the iconic flat caldera crest
      const baseY = peakHeight * (1 - Math.pow(1 - v, 1.18));

      // Fade radial erosion gullies completely to zero near the snowy summit so there are ZERO vertical stripes!
      const summitSmoothFade = 1 - THREE.MathUtils.smoothstep(v, 0.52, 0.90);
      const gullyAmp = Math.sin(v * Math.PI) * summitSmoothFade;

      for (let s = 0; s <= radialSegs; s++) {
        const theta = (s / radialSegs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        const gully =
          (Math.sin(theta * 9) * 16 + Math.cos(theta * 5 - 0.6) * 18 + Math.sin(theta * 17 + 1.2) * 6) *
          gullyAmp;
        // Authentic Mount Hoei flank shoulder bulge on eastern slope
        const hoeiBulge = Math.exp(-Math.pow((theta - 0.45) / 0.45, 2)) * Math.exp(-Math.pow((v - 0.44) / 0.16, 2)) * 72;
        // Subtle natural Kengamine caldera rim profile (flat iconic horizon line!)
        const rimUndulation = v > 0.90 ? Math.sin(theta * 3 + 0.5) * 7.5 * ((v - 0.90) / 0.10) : 0;

        const rad = baseR + gully + hoeiBulge;
        const x = cosT * rad;
        const z = sinT * rad;
        const y = baseY + rimUndulation;

        positions[vIdx * 3 + 0] = x;
        positions[vIdx * 3 + 1] = y;
        positions[vIdx * 3 + 2] = z;
        vIdx++;
      }
    }

    const rowStride = radialSegs + 1;
    for (let r = 0; r < heightRings; r++) {
      for (let s = 0; s < radialSegs; s++) {
        const a = r * rowStride + s;
        const b = a + 1;
        const c = (r + 1) * rowStride + s;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.fujiMaterial = this.track(
      new THREE.ShaderMaterial({
        vertexShader: FUJI_VERT,
        fragmentShader: FUJI_FRAG,
        fog: false,
        uniforms: {
          uSunDir: { value: this.sky.getSunDirection().clone() },
          uSunColor: { value: this.sky.getSunColor().clone() },
          uHorizonColor: { value: this.sky.getHorizonColor().clone() },
          uZenithColor: { value: this.sky.getZenithColor().clone() },
          uFogColor: { value: this.sky.getFogColor().clone() },
          uNightFactor: { value: this.sky.getNightFactor() },
          uLightning: { value: 0 },
        },
      })
    );

    const fujiMesh = new THREE.Mesh(geo, this.fujiMaterial);
    fujiMesh.name = 'MountFuji';
    fujiMesh.position.set(MT_FUJI_POS.x, -18, MT_FUJI_POS.z);
    fujiMesh.frustumCulled = false;
    this.group.add(fujiMesh);
  }

  // -------------------------------------------------------------------------
  // 3. ANIMATED TOKYO / SAGAMI BAY OCEAN SURFACE
  // -------------------------------------------------------------------------
  private buildTokyoBayOcean(): void {
    const geo = this.track(new THREE.PlaneGeometry(5400, 5400, 96, 96));
    geo.rotateX(-Math.PI / 2);

    const oceanMesh = new THREE.Mesh(geo, this.oceanBundle.material);
    oceanMesh.name = 'TokyoBayOcean';
    oceanMesh.position.set(600, WATER_LEVEL, 200);
    oceanMesh.receiveShadow = false;
    this.group.add(oceanMesh);
  }

  // -------------------------------------------------------------------------
  // 4. CONTINUOUS BANKED ROADS, WANGAN BRIDGE DECK & METALLIC W-BEAM GUARDRAILS
  // -------------------------------------------------------------------------
  private buildRoadNetworkBridgesAndGuardrails(): void {
    const roadGroup = new THREE.Group();
    roadGroup.name = 'RoadNetwork';
    this.group.add(roadGroup);

    const guardrailPostMatrices: THREE.Matrix4[] = [];
    const bridgePierMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const concreteMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#464d59', roughness: 0.78, metalness: 0.15 })
    );
    const guardrailMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#b4c0d0', roughness: 0.36, metalness: 0.78 })
    );
    const bridgeNeonMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#00f0ff',
        emissive: new THREE.Color('#00d8ff'),
        emissiveIntensity: 1.9,
        roughness: 0.25,
      })
    );
    this.stuntGlowMats.push(bridgeNeonMat);

    // Cross-section normalized stops (6 segments -> crisp kerbs & banking smoothness)
    const crossStops = [0.0, 0.055, 0.22, 0.5, 0.78, 0.945, 1.0];
    const cols = crossStops.length;

    for (const road of ROAD_LIST) {
      const samples = road.samples;
      const n = samples.length;
      const rows = road.closed ? n + 1 : n;

      // Precompute local curvature kerb factor for FIA apex kerbs on tight turns
      const kerbStrength = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const iPrev = road.closed ? (i - 3 + n) % n : Math.max(0, i - 3);
        const iNext = road.closed ? (i + 3) % n : Math.min(n - 1, i + 3);
        const a = samples[iPrev].tangent;
        const b = samples[iNext].tangent;
        const turn = Math.hypot(b.x - a.x, b.z - a.z);
        kerbStrength[i] = THREE.MathUtils.clamp((turn - 0.085) * 4.2, 0, 1);
      }

      const positions = new Float32Array(rows * cols * 3);
      const normals = new Float32Array(rows * cols * 3);
      const uvs = new Float32Array(rows * cols * 2);
      const roadMeta = new Float32Array(rows * cols * 4);
      const indices: number[] = [];

      for (let r = 0; r < rows; r++) {
        const sIdx = road.closed ? r % n : r;
        const s = samples[sIdx];
        const distAlong = r === n ? road.totalLength : s.distAlong;

        // Tiny junction height taper on open connector ends so overlapping junctions NEVER z-fight with main_loop!
        let junctionLift = 0.012;
        if (!road.closed) {
          const dEnd = Math.min(distAlong, road.totalLength - distAlong);
          junctionLift = THREE.MathUtils.lerp(-0.015, 0.01, THREE.MathUtils.smoothstep(dEnd, 0, 16));
        }

        const halfW = s.width * 0.5;
        const sinB = Math.sin(s.banking);
        const cosB = Math.cos(s.banking);

        // Road surface normal tilted with banking: rightTilted × tangent
        const rtx = s.right.x * cosB;
        const rty = sinB;
        const rtz = s.right.z * cosB;
        let nx = rty * s.tangent.z - rtz * s.tangent.y;
        let ny = rtz * s.tangent.x - rtx * s.tangent.z;
        let nz = rtx * s.tangent.y - rty * s.tangent.x;
        if (ny < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;

        const bCode = biomeToCode(s.biome);
        const kerbVal = kerbStrength[sIdx];
        const bridgeVal = s.isBridge ? 1.0 : 0.0;

        for (let c = 0; c < cols; c++) {
          const u = crossStops[c];
          const lat = (u - 0.5) * s.width;
          const clampedLat = Math.max(-halfW, Math.min(halfW, lat));
          const vx = s.pos.x + s.right.x * lat;
          const vz = s.pos.z + s.right.z * lat;
          // Exact banking height matching worldMath.ts queryWorldSurface!
          const vy = s.pos.y + clampedLat * sinB + junctionLift;

          const vi = r * cols + c;
          positions[vi * 3 + 0] = vx;
          positions[vi * 3 + 1] = vy;
          positions[vi * 3 + 2] = vz;

          normals[vi * 3 + 0] = nx;
          normals[vi * 3 + 1] = ny;
          normals[vi * 3 + 2] = nz;

          uvs[vi * 2 + 0] = u;
          uvs[vi * 2 + 1] = distAlong;

          roadMeta[vi * 4 + 0] = s.width;
          roadMeta[vi * 4 + 1] = bCode;
          roadMeta[vi * 4 + 2] = kerbVal;
          roadMeta[vi * 4 + 3] = bridgeVal;
        }
      }

      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const a = r * cols + c;
          const b = a + 1;
          const d = (r + 1) * cols + c;
          const e = d + 1;
          indices.push(a, b, d);
          indices.push(b, e, d);
        }
      }

      const geo = this.track(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setAttribute('aRoadMeta', new THREE.BufferAttribute(roadMeta, 4));
      geo.setIndex(indices);

      const roadMesh = new THREE.Mesh(geo, this.roadBundle.material);
      roadMesh.name = `Road_${road.id}`;
      roadMesh.receiveShadow = true;
      roadMesh.castShadow = false;
      roadGroup.add(roadMesh);

      // Build continuous Elevated Bridge Box-Girder Deck + Marine Piers + Glowing Edge LED Strip!
      this.buildBridgeDeckSegmentsForRoad(
        road,
        roadGroup,
        concreteMat,
        bridgeNeonMat,
        bridgePierMatrices,
        dummy
      );

      // Build Continuous Metallic W-Beam Guardrails along Hakone mountains & Wangan/Bridge runs
      this.buildGuardrailsForRoad(road, roadGroup, guardrailMat, guardrailPostMatrices, dummy);
    }

    // Instanced Marine Bridge Concrete Piers (1 draw call!)
    if (bridgePierMatrices.length > 0) {
      const pierGeo = this.track(new THREE.BoxGeometry(3.2, 1.0, 2.8));
      const pierInst = new THREE.InstancedMesh(pierGeo, concreteMat, bridgePierMatrices.length);
      pierInst.castShadow = true;
      pierInst.receiveShadow = true;
      for (let i = 0; i < bridgePierMatrices.length; i++) {
        pierInst.setMatrixAt(i, bridgePierMatrices[i]);
      }
      pierInst.instanceMatrix.needsUpdate = true;
      roadGroup.add(pierInst);
    }

    // Instanced Metallic Guardrail Posts (1 draw call!)
    if (guardrailPostMatrices.length > 0) {
      const postGeo = this.track(new THREE.BoxGeometry(0.14, 1.05, 0.14).translate(0, 0.45, 0));
      const postInst = new THREE.InstancedMesh(postGeo, guardrailMat, guardrailPostMatrices.length);
      postInst.castShadow = false;
      for (let i = 0; i < guardrailPostMatrices.length; i++) {
        postInst.setMatrixAt(i, guardrailPostMatrices[i]);
      }
      postInst.instanceMatrix.needsUpdate = true;
      roadGroup.add(postInst);
    }
  }

  private buildBridgeDeckSegmentsForRoad(
    road: RoadData,
    parent: THREE.Group,
    concreteMat: THREE.Material,
    neonMat: THREE.Material,
    pierMatrices: THREE.Matrix4[],
    dummy: THREE.Object3D
  ): void {
    const samples = road.samples;
    const bridgeRun: RoadSample[] = [];

    const flushBridgeRun = (run: RoadSample[]): void => {
      if (run.length < 3) return;
      // Cross-section profile of solid bridge girder + outer parapet curbs (in local [latFactor, yOff])
      const profile: Array<[number, number]> = [
        [-1.08, 1.15], // left parapet top outer
        [-1.02, 1.15], // left parapet top inner
        [-1.02, 0.0], // left deck edge
        [-1.08, -0.35], // left fascia upper
        [-0.92, -2.65], // box girder bottom left
        [0.92, -2.65], // box girder bottom right
        [1.08, -0.35], // right fascia upper
        [1.02, 0.0], // right deck edge
        [1.02, 1.15], // right parapet top inner
        [1.08, 1.15], // right parapet top outer
      ];
      const pCount = profile.length;
      const positions = new Float32Array(run.length * pCount * 3);
      const indices: number[] = [];

      // Also build continuous glowing under-fascia LED ribbon along both bridge sides!
      const ledPositions = new Float32Array(run.length * 4 * 3);
      const ledIndices: number[] = [];

      for (let i = 0; i < run.length; i++) {
        const s = run[i];
        const halfW = s.width * 0.5;
        const sinB = Math.sin(s.banking);

        for (let p = 0; p < pCount; p++) {
          const lat = profile[p][0] * halfW;
          const yOff = profile[p][1];
          const vi = i * pCount + p;
          positions[vi * 3 + 0] = s.pos.x + s.right.x * lat;
          positions[vi * 3 + 1] = s.pos.y + Math.max(-halfW, Math.min(halfW, lat)) * sinB + yOff;
          positions[vi * 3 + 2] = s.pos.z + s.right.z * lat;
        }

        // Left & right glowing cyan fascia strips
        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
          const sign = sideIdx === 0 ? -1 : 1;
          const lat = sign * (halfW * 1.09);
          const baseY = s.pos.y + sign * halfW * sinB;
          const li = i * 4 + sideIdx * 2;
          ledPositions[(li + 0) * 3 + 0] = s.pos.x + s.right.x * lat;
          ledPositions[(li + 0) * 3 + 1] = baseY - 0.42;
          ledPositions[(li + 0) * 3 + 2] = s.pos.z + s.right.z * lat;

          ledPositions[(li + 1) * 3 + 0] = s.pos.x + s.right.x * lat;
          ledPositions[(li + 1) * 3 + 1] = baseY - 0.88;
          ledPositions[(li + 1) * 3 + 2] = s.pos.z + s.right.z * lat;
        }

        // Twin concrete marine piers every 24 samples (~72m) descending smoothly into bay seabed
        if (i > 4 && i < run.length - 4 && i % 24 === 0) {
          const pierH = s.pos.y + 10.0;
          const hdg = headingFromVector(s.tangent.x, s.tangent.z);
          for (const side of [-1, 1]) {
            const pLat = side * (halfW * 0.72);
            dummy.position.set(
              s.pos.x + s.right.x * pLat,
              s.pos.y - 2.3 - pierH * 0.5,
              s.pos.z + s.right.z * pLat
            );
            dummy.rotation.set(0, hdg, 0);
            dummy.scale.set(1, pierH, 1);
            dummy.updateMatrix();
            pierMatrices.push(dummy.matrix.clone());
          }
        }
      }

      for (let i = 0; i < run.length - 1; i++) {
        for (let p = 0; p < pCount - 1; p++) {
          const a = i * pCount + p;
          const b = a + 1;
          const c = (i + 1) * pCount + p;
          const d = c + 1;
          indices.push(a, c, b);
          indices.push(b, c, d);
        }
        // Left & right LED strips
        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
          const a = i * 4 + sideIdx * 2;
          const b = a + 1;
          const c = (i + 1) * 4 + sideIdx * 2;
          const d = c + 1;
          if (sideIdx === 0) {
            ledIndices.push(a, c, b, b, c, d);
          } else {
            ledIndices.push(a, b, c, b, d, c);
          }
        }
      }

      const deckGeo = this.track(new THREE.BufferGeometry());
      deckGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      deckGeo.setIndex(indices);
      deckGeo.computeVertexNormals();
      const deckMesh = new THREE.Mesh(deckGeo, concreteMat);
      deckMesh.castShadow = true;
      deckMesh.receiveShadow = true;
      parent.add(deckMesh);

      const ledGeo = this.track(new THREE.BufferGeometry());
      ledGeo.setAttribute('position', new THREE.BufferAttribute(ledPositions, 3));
      ledGeo.setIndex(ledIndices);
      ledGeo.computeVertexNormals();
      const ledMesh = new THREE.Mesh(ledGeo, neonMat);
      parent.add(ledMesh);
    };

    for (let i = 0; i < samples.length; i++) {
      if (samples[i].isBridge) {
        bridgeRun.push(samples[i]);
      } else if (bridgeRun.length > 0) {
        flushBridgeRun(bridgeRun);
        bridgeRun.length = 0;
      }
    }
    if (bridgeRun.length > 0) flushBridgeRun(bridgeRun);
  }

  private buildGuardrailsForRoad(
    road: RoadData,
    parent: THREE.Group,
    railMat: THREE.Material,
    postMatrices: THREE.Matrix4[],
    dummy: THREE.Object3D
  ): void {
    const samples = road.samples;
    const isRailSample = (s: RoadSample, idx: number): boolean => {
      // Avoid blocking connector junctions at start/end of open roads
      if (!road.closed && (idx < 14 || idx > samples.length - 15)) return false;
      return s.biome === 'hakone' || s.isBridge;
    };

    for (const side of [-1, 1]) {
      let run: RoadSample[] = [];
      const flushRun = (seg: RoadSample[]): void => {
        if (seg.length < 3) return;
        const positions = new Float32Array(seg.length * 4 * 3);
        const indices: number[] = [];

        for (let i = 0; i < seg.length; i++) {
          const s = seg[i];
          const halfW = s.width * 0.5;
          const margin = s.isBridge ? 0.35 : 1.75;
          const lat = side * (halfW + margin);
          const baseY = s.pos.y + side * halfW * Math.sin(s.banking);
          const rx = s.pos.x + s.right.x * lat;
          const rz = s.pos.z + s.right.z * lat;

          // 4-point W-beam metal rail ribbon (front face + top cap + back face)
          const offIn = -side * 0.14;
          const pxIn = rx + s.right.x * offIn;
          const pzIn = rz + s.right.z * offIn;

          const baseVi = i * 4;
          // 0: bottom inner, 1: top inner, 2: top outer, 3: bottom outer
          positions[(baseVi + 0) * 3 + 0] = pxIn;
          positions[(baseVi + 0) * 3 + 1] = baseY + 0.52;
          positions[(baseVi + 0) * 3 + 2] = pzIn;

          positions[(baseVi + 1) * 3 + 0] = pxIn;
          positions[(baseVi + 1) * 3 + 1] = baseY + 0.96;
          positions[(baseVi + 1) * 3 + 2] = pzIn;

          positions[(baseVi + 2) * 3 + 0] = rx;
          positions[(baseVi + 2) * 3 + 1] = baseY + 0.96;
          positions[(baseVi + 2) * 3 + 2] = rz;

          positions[(baseVi + 3) * 3 + 0] = rx;
          positions[(baseVi + 3) * 3 + 1] = baseY + 0.52;
          positions[(baseVi + 3) * 3 + 2] = rz;

          if (i % 3 === 0) {
            dummy.position.set(rx, baseY, rz);
            dummy.rotation.set(0, headingFromVector(s.tangent.x, s.tangent.z), 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            postMatrices.push(dummy.matrix.clone());
          }
        }

        for (let i = 0; i < seg.length - 1; i++) {
          for (let k = 0; k < 3; k++) {
            const a = i * 4 + k;
            const b = a + 1;
            const c = (i + 1) * 4 + k;
            const d = c + 1;
            if (side > 0) {
              indices.push(a, c, b, b, c, d);
            } else {
              indices.push(a, b, c, b, d, c);
            }
          }
        }

        const geo = this.track(new THREE.BufferGeometry());
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, railMat);
        parent.add(mesh);
      };

      for (let i = 0; i < samples.length; i++) {
        if (isRailSample(samples[i], i)) {
          run.push(samples[i]);
        } else if (run.length > 0) {
          flushRun(run);
          run = [];
        }
      }
      if (run.length > 0) flushRun(run);
    }
  }

  // -------------------------------------------------------------------------
  // 5. 3 PARABOLIC GLOWING DANGER SIGN STUNT RAMPS
  // -------------------------------------------------------------------------
  private buildDangerSignStuntRamps(): void {
    const rampGroup = new THREE.Group();
    rampGroup.name = 'DangerSignRamps';
    this.group.add(rampGroup);

    this.rampChevronMat = this.track(
      new THREE.ShaderMaterial({
        vertexShader: RAMP_CHEVRON_VERT,
        fragmentShader: RAMP_CHEVRON_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uNeonIntensity: { value: 1.0 },
        },
      })
    );
    const trussMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#1b202e', roughness: 0.45, metalness: 0.72 })
    );
    const beaconMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ff2e93',
        emissive: new THREE.Color('#ff2288'),
        emissiveIntensity: 2.6,
      })
    );
    this.stuntGlowMats.push(beaconMat);

    for (const r of DANGER_SIGNS) {
      const grp = new THREE.Group();
      grp.position.set(r.position.x, r.position.y, r.position.z);
      grp.rotation.y = r.heading;
      rampGroup.add(grp);

      const segs = 16;
      const hw = r.width * 0.5;
      const deckPos = new Float32Array((segs + 1) * 2 * 3);
      const deckUv = new Float32Array((segs + 1) * 2 * 2);
      const deckIdx: number[] = [];

      // Side structural wedges matching exact parabolic height y = peakHeight * u^2
      const sidePos: number[] = [];
      const sideIdx: number[] = [];

      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const z = u * r.length;
        const y = r.peakHeight * u * u + 0.02;

        // Left & right deck edge (in local car convention: +Z forward, -X right)
        deckPos[i * 6 + 0] = -hw;
        deckPos[i * 6 + 1] = y;
        deckPos[i * 6 + 2] = z;

        deckPos[i * 6 + 3] = hw;
        deckPos[i * 6 + 4] = y;
        deckPos[i * 6 + 5] = z;

        deckUv[i * 4 + 0] = 0;
        deckUv[i * 4 + 1] = u;
        deckUv[i * 4 + 2] = 1;
        deckUv[i * 4 + 3] = u;

        if (i < segs) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          deckIdx.push(a, c, b, b, c, d);
        }
      }

      const deckGeo = this.track(new THREE.BufferGeometry());
      deckGeo.setAttribute('position', new THREE.BufferAttribute(deckPos, 3));
      deckGeo.setAttribute('uv', new THREE.BufferAttribute(deckUv, 2));
      deckGeo.setIndex(deckIdx);
      deckGeo.computeVertexNormals();
      const deckMesh = new THREE.Mesh(deckGeo, this.rampChevronMat);
      deckMesh.castShadow = true;
      deckMesh.receiveShadow = true;
      grp.add(deckMesh);

      // Left & right solid steel flank walls down to ground
      for (const sSign of [-1, 1]) {
        const baseOff = sidePos.length / 3;
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const z = u * r.length;
          const yTop = r.peakHeight * u * u;
          const x = sSign * hw;
          sidePos.push(x, -1.5, z);
          sidePos.push(x, yTop, z);
          if (i < segs) {
            const a = baseOff + i * 2;
            const b = a + 1;
            const c = a + 2;
            const d = a + 3;
            if (sSign > 0) sideIdx.push(a, b, c, b, d, c);
            else sideIdx.push(a, c, b, b, c, d);
          }
        }
      }
      const sideGeo = this.track(new THREE.BufferGeometry());
      sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
      sideGeo.setIndex(sideIdx);
      sideGeo.computeVertexNormals();
      grp.add(new THREE.Mesh(sideGeo, trussMat));

      // Back end support wall at launch lip
      const backWall = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(r.width, r.peakHeight + 1.5, 0.6)),
        trussMat
      );
      backWall.position.set(0, (r.peakHeight - 1.5) * 0.5, r.length - 0.3);
      grp.add(backWall);

      // Twin tall glowing holographic Danger Sign launch beacons flanking the launch lip!
      const beaconGeo = this.track(new THREE.CylinderGeometry(0.18, 0.34, 14, 8));
      for (const sSign of [-1, 1]) {
        const b = new THREE.Mesh(beaconGeo, beaconMat);
        b.position.set(sSign * (hw + 0.6), r.peakHeight + 4.5, r.length);
        grp.add(b);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 6. SPEED TRAP RADAR ARCHES (4) & DRIFT ZONE NEON GATES (3)
  // -------------------------------------------------------------------------
  private buildSpeedTrapsAndDriftZones(): void {
    const stuntGroup = new THREE.Group();
    stuntGroup.name = 'PRStuntMarkers';
    this.group.add(stuntGroup);

    const carbonMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#181d29', roughness: 0.35, metalness: 0.78 })
    );
    const trapGlowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#00f0ff',
        emissive: new THREE.Color('#00e5ff'),
        emissiveIntensity: 2.3,
      })
    );
    const trapCameraMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ff2b55',
        emissive: new THREE.Color('#ff1a47'),
        emissiveIntensity: 2.8,
      })
    );
    const driftGlowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ff6e1a',
        emissive: new THREE.Color('#ff5500'),
        emissiveIntensity: 2.4,
      })
    );
    this.stuntGlowMats.push(trapGlowMat, trapCameraMat, driftGlowMat);

    // 4 Speed Trap Radar Arches
    for (const st of SPEED_TRAPS) {
      const grp = new THREE.Group();
      grp.position.set(st.position.x, st.position.y, st.position.z);
      grp.rotation.y = headingFromVector(st.tangent.x, st.tangent.z);
      stuntGroup.add(grp);

      const hw = st.width * 0.5 + 1.2;
      const h = 9.4;
      const legGeo = this.track(new THREE.BoxGeometry(0.75, h, 0.95));
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, carbonMat);
        leg.position.set(side * hw, h * 0.5, 0);
        grp.add(leg);

        const strip = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.22, h - 0.8, 1.08)), trapGlowMat);
        strip.position.set(side * (hw - side * 0.35), h * 0.5, 0);
        grp.add(strip);
      }

      const topBar = new THREE.Mesh(this.track(new THREE.BoxGeometry(hw * 2 + 1.4, 1.05, 1.05)), carbonMat);
      topBar.position.set(0, h, 0);
      grp.add(topBar);

      const topNeon = new THREE.Mesh(this.track(new THREE.BoxGeometry(hw * 2 + 0.6, 0.25, 1.18)), trapGlowMat);
      topNeon.position.set(0, h - 0.55, 0);
      grp.add(topNeon);

      // Twin glowing radar camera lenses
      const lensGeo = this.track(new THREE.CylinderGeometry(0.42, 0.42, 0.55, 12).rotateX(Math.PI * 0.5));
      for (const lx of [-3.2, 3.2]) {
        const lens = new THREE.Mesh(lensGeo, trapCameraMat);
        lens.position.set(lx, h, 0.6);
        grp.add(lens);
      }
    }

    // 3 Drift Zone Start/End Twin Neon Marker Pylons
    const pylonGeo = this.track(new THREE.CylinderGeometry(0.28, 0.42, 7.2, 8));
    const flagGeo = this.track(new THREE.BoxGeometry(1.8, 1.1, 0.16));
    for (const dz of DRIFT_ZONES) {
      const road = ROADS[dz.roadId];
      const endpoints = [dz.startT, dz.endT];
      for (const t of endpoints) {
        const idx = Math.min(road.samples.length - 1, Math.max(0, Math.round(t * (road.samples.length - 1))));
        const s = road.samples[idx];
        const grp = new THREE.Group();
        grp.position.set(s.pos.x, s.pos.y, s.pos.z);
        grp.rotation.y = headingFromVector(s.tangent.x, s.tangent.z);
        stuntGroup.add(grp);

        const hw = s.width * 0.5 + 1.3;
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(pylonGeo, carbonMat);
          post.position.set(side * hw, 3.6, 0);
          grp.add(post);

          const glowRing = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.36, 0.36, 4.2, 8)), driftGlowMat);
          glowRing.position.set(side * hw, 4.8, 0);
          grp.add(glowRing);

          const flag = new THREE.Mesh(flagGeo, driftGlowMat);
          flag.position.set(side * (hw - side * 0.9), 6.4, 0);
          grp.add(flag);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 7. 20 FLOATING ROTATING HORIZON BONUS BOARDS + SHATTER SHARD BURST POOL
  // -------------------------------------------------------------------------
  private buildBonusBoards(): void {
    const boardGroup = new THREE.Group();
    boardGroup.name = 'BonusBoards';
    this.group.add(boardGroup);

    const frameGeo = this.track(new THREE.OctahedronGeometry(1.45, 0));
    frameGeo.scale(1.15, 1.25, 0.28);
    const coreGeo = this.track(new THREE.BoxGeometry(1.75, 1.75, 0.24));
    const groundRingGeo = this.track(new THREE.RingGeometry(1.15, 1.62, 24).rotateX(-Math.PI * 0.5));

    const xpMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#00f0ff',
        emissive: new THREE.Color('#00d4ff'),
        emissiveIntensity: 2.35,
        roughness: 0.15,
        metalness: 0.65,
      })
    );
    const xpCoreMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ffd24d',
        emissive: new THREE.Color('#ffaa00'),
        emissiveIntensity: 2.5,
        roughness: 0.15,
        metalness: 0.8,
      })
    );
    const ftMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ff2e93',
        emissive: new THREE.Color('#ff1a88'),
        emissiveIntensity: 2.45,
        roughness: 0.15,
        metalness: 0.65,
      })
    );
    const ftCoreMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#a855ff',
        emissive: new THREE.Color('#9333ff'),
        emissiveIntensity: 2.5,
        roughness: 0.15,
        metalness: 0.8,
      })
    );
    const ringXpMat = this.track(
      new THREE.MeshBasicMaterial({ color: '#00f0ff', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    const ringFtMat = this.track(
      new THREE.MeshBasicMaterial({ color: '#ff2e93', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    this.stuntGlowMats.push(xpMat, xpCoreMat, ftMat, ftCoreMat);

    for (let i = 0; i < BONUS_BOARDS.length; i++) {
      const b = BONUS_BOARDS[i];
      const root = new THREE.Group();
      root.position.set(b.position.x, b.position.y, b.position.z);
      boardGroup.add(root);

      const isFastTravel = b.kind === 'fast_travel';
      const ring = new THREE.Mesh(groundRingGeo, isFastTravel ? ringFtMat : ringXpMat);
      ring.position.y = 0.12;
      root.add(ring);

      const spinner = new THREE.Group();
      spinner.position.y = 2.15;
      root.add(spinner);

      const frame = new THREE.Mesh(frameGeo, isFastTravel ? ftMat : xpMat);
      const core = new THREE.Mesh(coreGeo, isFastTravel ? ftCoreMat : xpCoreMat);
      core.rotation.z = Math.PI * 0.25;
      spinner.add(frame, core);

      this.bonusBoards.set(b.id, {
        id: b.id,
        root,
        spinner,
        baseY: 2.15,
        phase: i * 0.72,
        smashed: false,
      });
    }

    // Pre-allocate 28 glowing holographic smash shards for instant celebratory explosion on board smash
    const shardGeo = this.track(new THREE.OctahedronGeometry(0.32, 0));
    const shardMat = this.track(
      new THREE.MeshBasicMaterial({ color: '#45f5ff', transparent: true, opacity: 1.0 })
    );
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(shardGeo, shardMat);
      m.visible = false;
      boardGroup.add(m);
      this.shardPool.push({
        mesh: m,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1.1,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 8. DYNAMIC GLOWING EVENT CHECKPOINT GATES (Active + Next Preview)
  // -------------------------------------------------------------------------
  private buildEventCheckpointPool(): void {
    const cpGroup = new THREE.Group();
    cpGroup.name = 'EventCheckpoints';
    this.group.add(cpGroup);

    const pillarGeo = this.track(new THREE.CylinderGeometry(0.58, 0.82, 26, 12, 1, true));
    pillarGeo.translate(0, 13, 0);
    const beamGeo = this.track(new THREE.BoxGeometry(1.0, 0.85, 0.85));
    const groundGeo = this.track(new THREE.PlaneGeometry(1.0, 2.2).rotateX(-Math.PI * 0.5));

    // Pool of 2 gates: slot 0 = ACTIVE next checkpoint, slot 1 = UPCOMING preview checkpoint
    for (let i = 0; i < 2; i++) {
      const root = new THREE.Group();
      root.visible = false;
      cpGroup.add(root);

      const colHex = i === 0 ? '#00f2ff' : '#ff38a4';
      const pillarMat = this.track(
        new THREE.ShaderMaterial({
          vertexShader: CHECKPOINT_PILLAR_VERT,
          fragmentShader: CHECKPOINT_PILLAR_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          fog: false,
          uniforms: {
            uColor: { value: new THREE.Color(colHex) },
            uTime: { value: 0 },
            uOpacity: { value: i === 0 ? 0.85 : 0.42 },
            uPulse: { value: 0 },
          },
        })
      );
      const archMat = this.track(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(colHex),
          transparent: true,
          opacity: i === 0 ? 0.92 : 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );

      const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
      const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
      const archBeam = new THREE.Mesh(beamGeo, archMat);
      archBeam.position.y = 11.2;
      const groundStrip = new THREE.Mesh(groundGeo, archMat);
      groundStrip.position.y = 0.16;

      root.add(leftPillar, rightPillar, archBeam, groundStrip);
      this.checkpointGates.push({
        root,
        leftPillar,
        rightPillar,
        archBeam,
        groundStrip,
        pillarMat,
        archMat,
      });
    }
  }

  private positionCheckpointGate(gate: CheckpointGateVisual, cp: CheckpointDef, isPrimary: boolean): void {
    gate.root.visible = true;
    gate.root.position.set(cp.position.x, cp.position.y, cp.position.z);
    gate.root.rotation.y = headingFromVector(cp.tangent.x, cp.tangent.z);

    const hw = Math.max(8, cp.width * 0.5);
    gate.leftPillar.position.x = -hw;
    gate.rightPillar.position.x = hw;
    gate.archBeam.scale.set(hw * 2, isPrimary ? 1.15 : 0.75, 1.0);
    gate.groundStrip.scale.set(hw * 2, 1.0, isPrimary ? 1.25 : 0.75);
  }

  private syncWeatherUniforms(): void {
    const sunDir = this.sky.getSunDirection();
    const sunCol = this.sky.getSunColor();
    const horizon = this.sky.getHorizonColor();
    const zenith = this.sky.getZenithColor();
    const fogCol = this.sky.getFogColor();
    const fogDensity = this.sky.getFogDensity();
    const wetness = this.sky.getWetness();
    const rain = this.sky.getRainIntensity();
    const neon = this.sky.getNeonIntensity();
    const night = this.sky.getNightFactor();
    const lightning = this.sky.getLightningIntensity();

    // Road shader
    const ru = this.roadBundle.uniforms;
    ru.uWetness.value = wetness;
    ru.uRainIntensity.value = rain;
    ru.uNeonIntensity.value = neon;
    ru.uSunDir.value.copy(sunDir);
    ru.uSunColor.value.copy(sunCol);
    ru.uSkyHorizon.value.copy(horizon);
    ru.uSkyZenith.value.copy(zenith);
    ru.uLightning.value = lightning;

    // Ocean shader
    const ou = this.oceanBundle.uniforms;
    ou.uSunDir.value.copy(sunDir);
    ou.uSunColor.value.copy(sunCol);
    ou.uZenithColor.value.copy(zenith);
    ou.uHorizonColor.value.copy(horizon);
    ou.uFogColor.value.copy(fogCol);
    ou.uFogDensity.value = fogDensity;
    ou.uNightFactor.value = night;
    ou.uNeonIntensity.value = neon;
    ou.uLightning.value = lightning;
    ou.uWaveStrength.value = 0.85 + rain * 0.95;

    // Terrain shader
    const tu = this.terrainBundle.uniforms;
    tu.uWetness.value = wetness;
    tu.uSunDir.value.copy(sunDir);
    tu.uSunColor.value.copy(sunCol);
    tu.uNightFactor.value = night;

    // Mt. Fuji shader
    if (this.fujiMaterial) {
      const fu = this.fujiMaterial.uniforms;
      fu.uSunDir.value.copy(sunDir);
      fu.uSunColor.value.copy(sunCol);
      fu.uHorizonColor.value.copy(horizon);
      fu.uZenithColor.value.copy(zenith);
      fu.uFogColor.value.copy(fogCol);
      fu.uNightFactor.value = night;
      fu.uLightning.value = lightning;
    }

    // Danger sign ramp chevron shader & stunt beacons
    if (this.rampChevronMat) {
      this.rampChevronMat.uniforms.uNeonIntensity.value = neon;
    }
    const glowScale = Math.max(0.55, neon);
    for (let i = 0; i < this.stuntGlowMats.length; i++) {
      this.stuntGlowMats[i].emissiveIntensity = 2.1 * glowScale;
    }
  }

  // -------------------------------------------------------------------------
  // PUBLIC API (Exact Contract)
  // -------------------------------------------------------------------------

  setWeather(preset: WeatherPresetId): void {
    this.sky.setPreset(preset);
    this.syncWeatherUniforms();
  }

  getWeather(): WeatherPresetId {
    return this.sky.getPreset();
  }

  setTimeOfDayOverride(hours: number | null): void {
    this.sky.setTimeOfDayOverride(hours);
    this.syncWeatherUniforms();
  }

  isWet(): boolean {
    return this.sky.isWet();
  }

  getRainIntensity(): number {
    return this.sky.getRainIntensity();
  }

  getSunDirection(): THREE.Vector3 {
    return this.sky.getSunDirection();
  }

  setSmashedBoards(ids: Set<string>): void {
    for (const [id, visual] of this.bonusBoards) {
      const smashed = ids.has(id);
      visual.smashed = smashed;
      visual.root.visible = !smashed;
    }
  }

  triggerBoardSmash(boardId: string): void {
    const visual = this.bonusBoards.get(boardId);
    if (!visual) return;
    visual.smashed = true;
    visual.root.visible = false;

    // Launch celebratory burst of glowing holographic shards from smashed board position!
    const origin = visual.root.position;
    for (let i = 0; i < this.shardPool.length; i++) {
      const p = this.shardPool[i];
      p.mesh.visible = true;
      p.mesh.position.set(origin.x, origin.y + 2.1, origin.z);
      p.mesh.scale.setScalar(1.0);
      const angle = (i / this.shardPool.length) * Math.PI * 2 + (i % 5) * 0.25;
      const spd = 7 + (i % 7) * 2.4;
      p.vel.set(Math.cos(angle) * spd, 6.5 + (i % 5) * 2.5, Math.sin(angle) * spd);
      p.rotVel.set(6 + (i % 4) * 3, 8 + (i % 3) * 4, 5 + (i % 5) * 2);
      p.maxLife = 0.85 + (i % 4) * 0.15;
      p.life = p.maxLife;
    }
  }

  setActiveEventCheckpoints(checkpoints: CheckpointDef[], activeIndex: number): void {
    this.activeCheckpoints = checkpoints;
    this.activeCheckpointIndex = activeIndex;

    if (!checkpoints || checkpoints.length === 0) {
      this.clearEventCheckpoints();
      return;
    }

    const idx0 = ((activeIndex % checkpoints.length) + checkpoints.length) % checkpoints.length;
    this.positionCheckpointGate(this.checkpointGates[0], checkpoints[idx0], true);

    if (checkpoints.length > 1) {
      const idx1 = (idx0 + 1) % checkpoints.length;
      this.positionCheckpointGate(this.checkpointGates[1], checkpoints[idx1], false);
    } else {
      this.checkpointGates[1].root.visible = false;
    }
  }

  clearEventCheckpoints(): void {
    this.activeCheckpoints = [];
    this.activeCheckpointIndex = 0;
    for (let i = 0; i < this.checkpointGates.length; i++) {
      this.checkpointGates[i].root.visible = false;
    }
  }

  update(
    dt: number,
    elapsedTime: number,
    cameraPos: THREE.Vector3,
    playerPos: THREE.Vector3,
    playerSpeedKmh: number,
    radioBeatPhase: number
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);

    // 1. Update Sky, Clouds, Rain, Shadow Frustum & Lightning
    this.sky.update(safeDt, elapsedTime, cameraPos, playerPos, playerSpeedKmh);

    // 2. Sync live time & lightning uniforms across Road, Ocean, Mt. Fuji, Ramps
    this.roadBundle.uniforms.uTime.value = elapsedTime;
    this.oceanBundle.uniforms.uTime.value = elapsedTime;
    if (this.rampChevronMat) {
      this.rampChevronMat.uniforms.uTime.value = elapsedTime;
    }

    const lightning = this.sky.getLightningIntensity();
    this.roadBundle.uniforms.uLightning.value = lightning;
    this.oceanBundle.uniforms.uLightning.value = lightning;
    if (this.fujiMaterial) {
      this.fujiMaterial.uniforms.uLightning.value = lightning;
    }

    // 3. Animate Floating Rotating Bonus Boards & Active Smash Shards
    for (const visual of this.bonusBoards.values()) {
      if (visual.smashed) continue;
      visual.spinner.rotation.y = elapsedTime * 1.85 + visual.phase;
      visual.spinner.position.y = visual.baseY + Math.sin(elapsedTime * 2.6 + visual.phase) * 0.38;
    }

    for (let i = 0; i < this.shardPool.length; i++) {
      const p = this.shardPool[i];
      if (p.life <= 0) continue;
      p.life -= safeDt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 18.0 * safeDt;
      p.mesh.position.addScaledVector(p.vel, safeDt);
      p.mesh.rotation.x += p.rotVel.x * safeDt;
      p.mesh.rotation.y += p.rotVel.y * safeDt;
      p.mesh.rotation.z += p.rotVel.z * safeDt;
      const s = Math.max(0.05, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
    }

    // 4. Animate Active Event Checkpoint Gates synced to radioBeatPhase
    if (this.activeCheckpoints.length > 0) {
      const beatPulse = Math.pow(Math.max(0, 1 - ((radioBeatPhase % 1) + 1) % 1), 2.2);
      for (let i = 0; i < this.checkpointGates.length; i++) {
        const g = this.checkpointGates[i];
        if (!g.root.visible) continue;
        g.pillarMat.uniforms.uTime.value = elapsedTime;
        g.pillarMat.uniforms.uPulse.value = i === 0 ? beatPulse : beatPulse * 0.35;
        const scalePulse = i === 0 ? 1.0 + beatPulse * 0.08 : 1.0;
        g.leftPillar.scale.set(scalePulse, 1.0, scalePulse);
        g.rightPillar.scale.set(scalePulse, 1.0, scalePulse);
      }
      void this.activeCheckpointIndex;
    }

    // 5. Animate Living Japan Props (Ferris Wheel, Searchlights, Sakura Petals, Fireworks, Skyline)
    this.props.update(
      safeDt,
      elapsedTime,
      cameraPos,
      radioBeatPhase,
      this.sky.getNeonIntensity(),
      this.sky.getSakuraVisibility(),
      this.sky.getNightFactor(),
      this.sky.getFogColor(),
      this.sky.getFogDensity()
    );
  }

  dispose(): void {
    this.sky.dispose();
    this.props.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.scene.remove(this.group);
  }
}

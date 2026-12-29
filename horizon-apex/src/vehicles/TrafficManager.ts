import * as THREE from 'three';
import type { RoadId, Vec3 } from '../types';
import { getRoadSampleAt, ROADS } from '../world/worldMath';

export interface TrafficVehicleInfo {
  id: string;
  position: Vec3;
  velocity: Vec3;
  heading: number;
  length: number;
  width: number;
}

type TrafficArchetype = 'taxi' | 'kei_van' | 'sedan' | 'kei_truck';

interface ArchetypeSpec {
  type: TrafficArchetype;
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  wheelbase: number;
  trackWidth: number;
  cruiseSpeedMs: number;
}

const ARCHETYPES: Record<TrafficArchetype, ArchetypeSpec> = {
  taxi: {
    type: 'taxi',
    length: 4.55,
    width: 1.74,
    height: 1.46,
    wheelRadius: 0.31,
    wheelbase: 2.68,
    trackWidth: 1.48,
    cruiseSpeedMs: 18.5, // ~67 km/h
  },
  kei_van: {
    type: 'kei_van',
    length: 3.45,
    width: 1.52,
    height: 1.76,
    wheelRadius: 0.27,
    wheelbase: 2.32,
    trackWidth: 1.32,
    cruiseSpeedMs: 15.8, // ~57 km/h
  },
  sedan: {
    type: 'sedan',
    length: 4.68,
    width: 1.80,
    height: 1.38,
    wheelRadius: 0.32,
    wheelbase: 2.74,
    trackWidth: 1.54,
    cruiseSpeedMs: 22.0, // ~79 km/h
  },
  kei_truck: {
    type: 'kei_truck',
    length: 4.15,
    width: 1.62,
    height: 2.12,
    wheelRadius: 0.29,
    wheelbase: 2.48,
    trackWidth: 1.38,
    cruiseSpeedMs: 14.2, // ~51 km/h
  },
};

interface TrafficAgent {
  id: string;
  archetype: ArchetypeSpec;
  roadId: RoadId;
  t: number;
  /** +1 along road tangent, -1 opposite road tangent */
  dir: 1 | -1;
  /** 0 = inner (faster) lane, 1 = outer (slower) lane within Japanese left-hand carriageway */
  laneSlot: 0 | 1;
  baseSpeed: number;
  currentSpeed: number;
  braking: number;
  wheelSpin: number;
  root: THREE.Group;
  wheels: THREE.Object3D[];
  tailLightMat: THREE.MeshStandardMaterial;
  headLightMat: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Mesh;
  info: TrafficVehicleInfo;
}

interface TrafficSpawnSeed {
  roadId: RoadId;
  t: number;
  dir: 1 | -1;
  laneSlot: 0 | 1;
  archetype: TrafficArchetype;
  color: string;
  speedScale: number;
}

const SPAWN_SEEDS: TrafficSpawnSeed[] = [
  // 14 vehicles on main_loop (multi-lane Japanese left-hand traffic)
  { roadId: 'main_loop', t: 0.06, dir: 1, laneSlot: 1, archetype: 'taxi', color: '#1F6E4A', speedScale: 1.0 },
  { roadId: 'main_loop', t: 0.14, dir: 1, laneSlot: 0, archetype: 'sedan', color: '#E8ECF2', speedScale: 1.08 },
  { roadId: 'main_loop', t: 0.22, dir: -1, laneSlot: 1, archetype: 'kei_van', color: '#B7D8E8', speedScale: 0.96 },
  { roadId: 'main_loop', t: 0.28, dir: 1, laneSlot: 1, archetype: 'kei_truck', color: '#F2F4F8', speedScale: 0.95 },
  { roadId: 'main_loop', t: 0.35, dir: -1, laneSlot: 0, archetype: 'sedan', color: '#263248', speedScale: 1.05 },
  { roadId: 'main_loop', t: 0.43, dir: 1, laneSlot: 0, archetype: 'taxi', color: '#F0B418', speedScale: 1.02 },
  { roadId: 'main_loop', t: 0.50, dir: -1, laneSlot: 1, archetype: 'kei_van', color: '#F4F2EA', speedScale: 0.94 },
  { roadId: 'main_loop', t: 0.57, dir: 1, laneSlot: 1, archetype: 'sedan', color: '#8A1E32', speedScale: 1.0 },
  { roadId: 'main_loop', t: 0.64, dir: -1, laneSlot: 0, archetype: 'taxi', color: '#1C2333', speedScale: 1.04 },
  { roadId: 'main_loop', t: 0.72, dir: 1, laneSlot: 0, archetype: 'sedan', color: '#9BA4B4', speedScale: 1.1 },
  { roadId: 'main_loop', t: 0.79, dir: -1, laneSlot: 1, archetype: 'kei_truck', color: '#EDEFF4', speedScale: 0.92 },
  { roadId: 'main_loop', t: 0.86, dir: 1, laneSlot: 1, archetype: 'kei_van', color: '#A5D6C0', speedScale: 0.98 },
  { roadId: 'main_loop', t: 0.92, dir: -1, laneSlot: 0, archetype: 'sedan', color: '#1D2028', speedScale: 1.06 },
  { roadId: 'main_loop', t: 0.98, dir: 1, laneSlot: 0, archetype: 'taxi', color: '#1F6E4A', speedScale: 1.02 },

  // 4 vehicles on touge_drift_cut (2-lane mountain pass, Japanese left-hand traffic)
  { roadId: 'touge_drift_cut', t: 0.22, dir: 1, laneSlot: 0, archetype: 'kei_van', color: '#F3F5F8', speedScale: 0.82 },
  { roadId: 'touge_drift_cut', t: 0.48, dir: -1, laneSlot: 0, archetype: 'taxi', color: '#F0B418', speedScale: 0.80 },
  { roadId: 'touge_drift_cut', t: 0.68, dir: 1, laneSlot: 0, archetype: 'sedan', color: '#3D4C64', speedScale: 0.86 },
  { roadId: 'touge_drift_cut', t: 0.85, dir: -1, laneSlot: 0, archetype: 'kei_truck', color: '#F4F6FA', speedScale: 0.78 },
];

function createShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.58, 'rgba(0, 0, 0, 0.40)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, 'rgba(255, 245, 210, 0.42)');
  grad.addColorStop(0.4, 'rgba(255, 240, 200, 0.14)');
  grad.addColorStop(1, 'rgba(255, 240, 200, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  // Soft lateral falloff via radial multiply mask
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
  hGrad.addColorStop(0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.25, 'rgba(255,255,255,0.9)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.75, 'rgba(255,255,255,0.9)');
  hGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createTruckCargoTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F2F5F9';
  ctx.fillRect(0, 0, 256, 128);

  // Classic Japanese express cargo bands
  ctx.fillStyle = '#0F6B4E';
  ctx.fillRect(0, 74, 256, 16);
  ctx.fillStyle = '#F0A818';
  ctx.fillRect(0, 90, 256, 10);

  // Corrugated panel ribs
  ctx.strokeStyle = 'rgba(25, 35, 50, 0.14)';
  ctx.lineWidth = 2;
  for (let x = 16; x < 256; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, 6);
    ctx.lineTo(x, 122);
    ctx.stroke();
  }

  // Stylized express logo block
  ctx.fillStyle = '#0F6B4E';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('富士急便', 28, 52);
  ctx.fillStyle = '#586475';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('FUJI EXPRESS · TOKYO', 30, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a clean beveled side-profile extruded mesh aligned to vehicle local coords:
 * +Z forward, +Y up, X width centered at 0.
 */
function createProfileMesh(
  pointsZY: Array<[number, number]>,
  width: number,
  bevel: number,
  material: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i++) {
    shape.lineTo(pointsZY[i][0], pointsZY[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.05, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.75,
    bevelSegments: 2,
    curveSegments: 4,
  });

  // ExtrudeGeometry extrudes along +Z from 0..depth with shape in XY.
  // Rotate +90 deg around Y: shape X -> -Z, extrude Z -> +X.
  // Instead, rotate -90 deg around Y: shape X -> +Z, extrude Z -> -X!
  // Let's center Z first, then rotateY(-PI/2): (x, y, z) -> (-z, y, x).
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export class TrafficManager {
  private readonly scene: THREE.Scene;
  private readonly group: THREE.Group;
  private readonly agents: TrafficAgent[] = [];
  private readonly infos: TrafficVehicleInfo[] = [];
  private readonly emptyInfos: readonly TrafficVehicleInfo[] = [];
  private enabled = true;

  // Shared disposable resources
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly glassMat: THREE.MeshPhysicalMaterial;
  private readonly darkTrimMat: THREE.MeshStandardMaterial;
  private readonly chromeMat: THREE.MeshStandardMaterial;
  private readonly tireMat: THREE.MeshStandardMaterial;
  private readonly rimMat: THREE.MeshStandardMaterial;
  private readonly taxiSignMat: THREE.MeshStandardMaterial;
  private readonly truckCargoMat: THREE.MeshStandardMaterial;
  private readonly amberMarkerMat: THREE.MeshStandardMaterial;

  private readonly wheelGeos = new Map<number, THREE.CylinderGeometry>();
  private readonly rimGeos = new Map<number, THREE.CylinderGeometry>();
  private readonly shadowGeo: THREE.PlaneGeometry;
  private readonly beamGeo: THREE.PlaneGeometry;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'TrafficGroup';
    this.scene.add(this.group);

    const shadowTex = createShadowTexture();
    const beamTex = createHeadlightBeamTexture();
    const cargoTex = createTruckCargoTexture();
    this.textures.push(shadowTex, beamTex, cargoTex);

    this.shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
    });
    this.beamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.0,
      side: THREE.DoubleSide,
    });
    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e1826,
      metalness: 0.1,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    this.darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x161920,
      roughness: 0.72,
      metalness: 0.15,
    });
    this.chromeMat = new THREE.MeshStandardMaterial({
      color: 0xdce4ee,
      roughness: 0.18,
      metalness: 0.92,
    });
    this.tireMat = new THREE.MeshStandardMaterial({
      color: 0x15171c,
      roughness: 0.88,
      metalness: 0.05,
    });
    this.rimMat = new THREE.MeshStandardMaterial({
      color: 0xbac4d4,
      roughness: 0.28,
      metalness: 0.78,
    });
    this.taxiSignMat = new THREE.MeshStandardMaterial({
      color: 0xfff0b0,
      emissive: new THREE.Color(0xffb830),
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    this.truckCargoMat = new THREE.MeshStandardMaterial({
      map: cargoTex,
      roughness: 0.42,
      metalness: 0.22,
    });
    this.amberMarkerMat = new THREE.MeshStandardMaterial({
      color: 0xffaa22,
      emissive: new THREE.Color(0xff8800),
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    this.materials.push(
      this.shadowMat,
      this.beamMat,
      this.glassMat,
      this.darkTrimMat,
      this.chromeMat,
      this.tireMat,
      this.rimMat,
      this.taxiSignMat,
      this.truckCargoMat,
      this.amberMarkerMat
    );

    this.shadowGeo = new THREE.PlaneGeometry(1, 1);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.beamGeo = new THREE.PlaneGeometry(1, 1);
    this.beamGeo.rotateX(-Math.PI / 2);
    this.geometries.push(this.shadowGeo, this.beamGeo);

    this.spawnAllTraffic();
    // Place all vehicles on initial road splines immediately
    this.update(0.016, { x: 0, y: 8, z: 300 }, false);
  }

  private getWheelGeometry(radius: number): { tire: THREE.CylinderGeometry; rim: THREE.CylinderGeometry } {
    const key = Math.round(radius * 100);
    let tire = this.wheelGeos.get(key);
    let rim = this.rimGeos.get(key);
    if (!tire || !rim) {
      tire = new THREE.CylinderGeometry(radius, radius, 0.22, 14);
      tire.rotateZ(Math.PI / 2);
      rim = new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, 0.232, 10);
      rim.rotateZ(Math.PI / 2);
      this.wheelGeos.set(key, tire);
      this.rimGeos.set(key, rim);
      this.geometries.push(tire, rim);
    }
    return { tire, rim };
  }

  private spawnAllTraffic(): void {
    SPAWN_SEEDS.forEach((seed, idx) => {
      const spec = ARCHETYPES[seed.archetype];
      const root = new THREE.Group();
      root.rotation.order = 'YXZ';

      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(seed.color),
        metalness: seed.archetype === 'sedan' ? 0.52 : 0.28,
        roughness: seed.archetype === 'kei_truck' ? 0.42 : 0.24,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
      });

      const headLightMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(0xfff4d6),
        emissiveIntensity: 1.6,
        roughness: 0.15,
      });

      const tailLightMat = new THREE.MeshStandardMaterial({
        color: 0xaa1118,
        emissive: new THREE.Color(0xff1424),
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });

      this.materials.push(bodyMat, headLightMat, tailLightMat);

      this.buildArchetypeMeshes(root, spec, bodyMat, headLightMat, tailLightMat);

      // Build 4 wheels
      const wheels: THREE.Object3D[] = [];
      const { tire, rim } = this.getWheelGeometry(spec.wheelRadius);
      const halfWB = spec.wheelbase * 0.5;
      const halfTW = spec.trackWidth * 0.5;
      const wheelOffsets: Array<[number, number]> = [
        [halfTW, halfWB],
        [-halfTW, halfWB],
        [halfTW, -halfWB],
        [-halfTW, -halfWB],
      ];
      for (const [wx, wz] of wheelOffsets) {
        const wGroup = new THREE.Group();
        wGroup.position.set(wx, spec.wheelRadius, wz);
        const tireMesh = new THREE.Mesh(tire, this.tireMat);
        const rimMesh = new THREE.Mesh(rim, this.rimMat);
        wGroup.add(tireMesh, rimMesh);
        root.add(wGroup);
        wheels.push(wGroup);
      }

      // Ground contact shadow plane
      const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadow.scale.set(spec.width * 1.24, 1, spec.length * 1.18);
      shadow.position.set(0, 0.04, 0);
      root.add(shadow);

      // Volumetric ground headlight projection plane (visible at night/rain)
      const beam = new THREE.Mesh(this.beamGeo, this.beamMat);
      beam.scale.set(spec.width * 2.1, 1, 10.5);
      beam.position.set(0, 0.07, spec.length * 0.5 + 5.1);
      beam.visible = false;
      root.add(beam);

      this.group.add(root);

      const info: TrafficVehicleInfo = {
        id: `traffic_${idx}`,
        position: { x: 0, y: 0, z: 0 },
        velocity: { x: 0, y: 0, z: 0 },
        heading: 0,
        length: spec.length,
        width: spec.width,
      };

      const agent: TrafficAgent = {
        id: info.id,
        archetype: spec,
        roadId: seed.roadId,
        t: seed.t,
        dir: seed.dir,
        laneSlot: seed.laneSlot,
        baseSpeed: spec.cruiseSpeedMs * seed.speedScale,
        currentSpeed: spec.cruiseSpeedMs * seed.speedScale,
        braking: 0,
        wheelSpin: 0,
        root,
        wheels,
        tailLightMat,
        headLightMat,
        headlightBeams: beam,
        info,
      };

      this.agents.push(agent);
      this.infos.push(info);
    });
  }

  private buildArchetypeMeshes(
    root: THREE.Group,
    spec: ArchetypeSpec,
    bodyMat: THREE.Material,
    headLightMat: THREE.Material,
    tailLightMat: THREE.Material
  ): void {
    const L = spec.length;
    const W = spec.width;
    const hL = L * 0.5;

    if (spec.type === 'sedan' || spec.type === 'taxi') {
      // Sculpted JDM / Tokyo Crown Sedan silhouette
      const lowerBody = createProfileMesh(
        [
          [-hL, 0.28],
          [-hL + 0.06, 0.78],
          [-hL + 0.62, 0.88],
          [hL - 1.15, 0.86],
          [hL - 0.12, 0.72],
          [hL, 0.48],
          [hL - 0.08, 0.24],
          [-hL + 0.08, 0.24],
        ],
        W,
        0.07,
        bodyMat
      );
      this.geometries.push(lowerBody.geometry);
      root.add(lowerBody);

      // Greenhouse cabin
      const cabin = createProfileMesh(
        [
          [-hL + 0.68, 0.84],
          [-hL + 1.16, spec.height],
          [hL - 1.72, spec.height],
          [hL - 1.04, 0.83],
        ],
        W * 0.84,
        0.06,
        bodyMat
      );
      this.geometries.push(cabin.geometry);
      root.add(cabin);

      // Wrap-around dark glass canopy inset slightly proud
      const glass = createProfileMesh(
        [
          [-hL + 0.78, 0.87],
          [-hL + 1.22, spec.height - 0.06],
          [hL - 1.76, spec.height - 0.06],
          [hL - 1.12, 0.86],
        ],
        W * 0.865,
        0.03,
        this.glassMat
      );
      this.geometries.push(glass.geometry);
      root.add(glass);

      // Front chrome grille + bumpers
      const grilleGeo = new THREE.BoxGeometry(W * 0.52, 0.18, 0.08);
      const grille = new THREE.Mesh(grilleGeo, spec.type === 'taxi' ? this.chromeMat : this.darkTrimMat);
      grille.position.set(0, 0.56, hL - 0.01);
      root.add(grille);
      this.geometries.push(grilleGeo);

      // Headlights
      const hlGeo = new THREE.BoxGeometry(0.32, 0.14, 0.08);
      const hlL = new THREE.Mesh(hlGeo, headLightMat);
      hlL.position.set(W * 0.34, 0.60, hL - 0.02);
      const hlR = new THREE.Mesh(hlGeo, headLightMat);
      hlR.position.set(-W * 0.34, 0.60, hL - 0.02);
      root.add(hlL, hlR);
      this.geometries.push(hlGeo);

      // Taillights
      const tlGeo = new THREE.BoxGeometry(0.40, 0.14, 0.08);
      const tlL = new THREE.Mesh(tlGeo, tailLightMat);
      tlL.position.set(W * 0.32, 0.68, -hL + 0.01);
      const tlR = new THREE.Mesh(tlGeo, tailLightMat);
      tlR.position.set(-W * 0.32, 0.68, -hL + 0.01);
      root.add(tlL, tlR);
      this.geometries.push(tlGeo);

      if (spec.type === 'taxi') {
        // Illuminated Tokyo Taxi rooftop lantern!
        const signGeo = new THREE.BoxGeometry(0.42, 0.16, 0.20);
        const sign = new THREE.Mesh(signGeo, this.taxiSignMat);
        sign.position.set(0, spec.height + 0.10, -0.05);
        root.add(sign);
        this.geometries.push(signGeo);

        // Side taxi racing stripe
        const stripeGeo = new THREE.BoxGeometry(W + 0.03, 0.10, L * 0.84);
        const stripe = new THREE.Mesh(stripeGeo, this.amberMarkerMat);
        stripe.position.set(0, 0.66, 0);
        root.add(stripe);
        this.geometries.push(stripeGeo);
      }
    } else if (spec.type === 'kei_van') {
      // Classic tall Japanese Kei box van (Suzuki Every / N-Box style)
      const shell = createProfileMesh(
        [
          [-hL, 0.24],
          [-hL + 0.04, spec.height - 0.08],
          [-hL + 0.22, spec.height],
          [hL - 0.56, spec.height],
          [hL - 0.28, 0.96],
          [hL, 0.80],
          [hL, 0.26],
        ],
        W,
        0.07,
        bodyMat
      );
      this.geometries.push(shell.geometry);
      root.add(shell);

      // Tinted upper window wrap band
      const band = createProfileMesh(
        [
          [-hL + 0.14, 0.96],
          [-hL + 0.18, spec.height - 0.14],
          [hL - 0.54, spec.height - 0.14],
          [hL - 0.24, 0.96],
        ],
        W + 0.02,
        0.02,
        this.glassMat
      );
      this.geometries.push(band.geometry);
      root.add(band);

      const hlGeo = new THREE.BoxGeometry(0.28, 0.18, 0.08);
      const hlL = new THREE.Mesh(hlGeo, headLightMat);
      hlL.position.set(W * 0.34, 0.64, hL - 0.01);
      const hlR = new THREE.Mesh(hlGeo, headLightMat);
      hlR.position.set(-W * 0.34, 0.64, hL - 0.01);
      root.add(hlL, hlR);
      this.geometries.push(hlGeo);

      const tlGeo = new THREE.BoxGeometry(0.16, 0.42, 0.08);
      const tlL = new THREE.Mesh(tlGeo, tailLightMat);
      tlL.position.set(W * 0.40, 0.72, -hL + 0.01);
      const tlR = new THREE.Mesh(tlGeo, tailLightMat);
      tlR.position.set(-W * 0.40, 0.72, -hL + 0.01);
      root.add(tlL, tlR);
      this.geometries.push(tlGeo);
    } else {
      // Japanese Kei / Express Cab-Over Delivery Truck
      const cab = createProfileMesh(
        [
          [0.52, 0.28],
          [0.52, 1.72],
          [hL - 0.36, 1.72],
          [hL - 0.04, 1.02],
          [hL, 0.32],
        ],
        W * 0.96,
        0.06,
        bodyMat
      );
      this.geometries.push(cab.geometry);
      root.add(cab);

      const windshieldGeo = new THREE.BoxGeometry(W * 0.88, 0.56, 0.14);
      const windshield = new THREE.Mesh(windshieldGeo, this.glassMat);
      windshield.position.set(0, 1.32, hL - 0.24);
      windshield.rotation.x = -0.34;
      root.add(windshield);
      this.geometries.push(windshieldGeo);

      // Cargo box with Japanese express branding
      const cargoLen = L * 0.62;
      const cargoGeo = new THREE.BoxGeometry(W * 1.04, 1.62, cargoLen);
      const cargo = new THREE.Mesh(cargoGeo, this.truckCargoMat);
      cargo.position.set(0, 1.30, -hL + cargoLen * 0.5 + 0.04);
      cargo.castShadow = true;
      cargo.receiveShadow = true;
      root.add(cargo);
      this.geometries.push(cargoGeo);

      // Chassis rail under cargo box
      const railGeo = new THREE.BoxGeometry(W * 0.84, 0.22, L * 0.9);
      const rail = new THREE.Mesh(railGeo, this.darkTrimMat);
      rail.position.set(0, 0.38, -0.05);
      root.add(rail);
      this.geometries.push(railGeo);

      // Headlights & roof clearance amber lights
      const hlGeo = new THREE.BoxGeometry(0.28, 0.16, 0.08);
      const hlL = new THREE.Mesh(hlGeo, headLightMat);
      hlL.position.set(W * 0.34, 0.62, hL - 0.01);
      const hlR = new THREE.Mesh(hlGeo, headLightMat);
      hlR.position.set(-W * 0.34, 0.62, hL - 0.01);
      root.add(hlL, hlR);
      this.geometries.push(hlGeo);

      const tlGeo = new THREE.BoxGeometry(0.32, 0.14, 0.08);
      const tlL = new THREE.Mesh(tlGeo, tailLightMat);
      tlL.position.set(W * 0.34, 0.52, -hL + 0.02);
      const tlR = new THREE.Mesh(tlGeo, tailLightMat);
      tlR.position.set(-W * 0.34, 0.52, -hL + 0.02);
      root.add(tlL, tlR);
      this.geometries.push(tlGeo);

      const markerGeo = new THREE.BoxGeometry(0.14, 0.09, 0.08);
      const mkL = new THREE.Mesh(markerGeo, this.amberMarkerMat);
      mkL.position.set(W * 0.44, 2.02, -hL + 0.04);
      const mkR = new THREE.Mesh(markerGeo, this.amberMarkerMat);
      mkR.position.set(-W * 0.44, 2.02, -hL + 0.04);
      root.add(mkL, mkR);
      this.geometries.push(markerGeo);
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  public update(dt: number, playerPos: Vec3, isNightOrRain: boolean): void {
    if (!this.enabled) return;
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);

    // Update shared beam opacity once per frame
    const targetBeamOp = isNightOrRain ? 0.58 : 0.0;
    this.beamMat.opacity += (targetBeamOp - this.beamMat.opacity) * Math.min(1, clampedDt * 5);
    const showBeams = this.beamMat.opacity > 0.02;

    const count = this.agents.length;

    for (let i = 0; i < count; i++) {
      const a = this.agents[i];
      const road = ROADS[a.roadId];

      // Safe spacing check against traffic cars in same road, direction, and lane
      let desiredSpeed = a.baseSpeed;
      let isBraking = false;

      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const other = this.agents[j];
        if (other.roadId !== a.roadId || other.dir !== a.dir || other.laneSlot !== a.laneSlot) {
          continue;
        }
        let deltaT = (other.t - a.t) * a.dir;
        if (road.closed) {
          if (deltaT < -0.5) deltaT += 1;
          else if (deltaT > 0.5) deltaT -= 1;
        }
        const distAhead = deltaT * road.totalLength;
        if (distAhead > 0 && distAhead < 24) {
          const factor = Math.max(0, (distAhead - 9.5) / 14.5);
          const capped = other.currentSpeed * factor;
          if (capped < desiredSpeed) {
            desiredSpeed = capped;
            isBraking = true;
          }
        }
      }

      // Yield gently if player is stopped directly ahead in our path
      const dxP = playerPos.x - a.info.position.x;
      const dyP = playerPos.y - a.info.position.y;
      const dzP = playerPos.z - a.info.position.z;
      const distSqP = dxP * dxP + dzP * dzP;
      if (distSqP < 484 && Math.abs(dyP) < 3.5) {
        const fwdX = Math.sin(a.info.heading);
        const fwdZ = Math.cos(a.info.heading);
        const along = dxP * fwdX + dzP * fwdZ;
        const lateral = Math.abs(dxP * -fwdZ + dzP * fwdX);
        if (along > 2.5 && along < 20 && lateral < 2.3) {
          const brakeFrac = Math.max(0, (along - 7.5) / 12.5);
          desiredSpeed = Math.min(desiredSpeed, a.baseSpeed * brakeFrac * 0.4);
          isBraking = true;
        }
      }

      const accelRate = desiredSpeed < a.currentSpeed ? 9.5 : 4.2;
      a.currentSpeed += (desiredSpeed - a.currentSpeed) * Math.min(1, clampedDt * accelRate);
      a.braking += ((isBraking ? 1 : 0) - a.braking) * Math.min(1, clampedDt * 8);

      // Advance spline parameter t
      const dtParam = (a.currentSpeed * clampedDt) / road.totalLength;
      a.t += dtParam * a.dir;

      if (road.closed) {
        a.t = ((a.t % 1) + 1) % 1;
      } else {
        // Touge open road: wrap smoothly at far ends (staying clear of main_loop intersections)
        if (a.t > 0.94) {
          a.t = 0.08;
        } else if (a.t < 0.06) {
          a.t = 0.92;
        }
      }

      const sample = getRoadSampleAt(a.roadId, a.t);

      // Japanese LEFT-HAND TRAFFIC lane placement:
      // +dir travels along +tangent -> driver's LEFT is -sample.right (negative offset)
      // -dir travels along -tangent -> driver's LEFT is +sample.right (positive offset)
      const laneFraction =
        a.roadId === 'main_loop'
          ? a.laneSlot === 0
            ? 0.165
            : 0.33
          : 0.24;
      const lateralOffset = -a.dir * sample.width * laneFraction;

      const px = sample.pos.x + sample.right.x * lateralOffset;
      const py = sample.pos.y + lateralOffset * Math.sin(sample.banking);
      const pz = sample.pos.z + sample.right.z * lateralOffset;

      const tx = sample.tangent.x * a.dir;
      const ty = sample.tangent.y * a.dir;
      const tz = sample.tangent.z * a.dir;

      const heading = Math.atan2(tx, tz);
      const clampedTy = ty < -0.5 ? -0.5 : ty > 0.5 ? 0.5 : ty;
      const pitch = -Math.asin(clampedTy);
      const roll = -sample.banking * a.dir;

      a.root.position.set(px, py, pz);
      a.root.rotation.set(pitch, heading, roll, 'YXZ');

      // Spin all 4 wheels
      a.wheelSpin += (a.currentSpeed * clampedDt) / a.archetype.wheelRadius;
      for (let w = 0; w < 4; w++) {
        a.wheels[w].rotation.x = a.wheelSpin;
      }

      // Lighting intensity (bright at night/rain, vivid red brake flare when slowing)
      a.headLightMat.emissiveIntensity = isNightOrRain ? 3.4 : 1.1;
      a.tailLightMat.emissiveIntensity = (isNightOrRain ? 2.4 : 0.9) + a.braking * 2.8;
      a.headlightBeams.visible = showBeams;

      // Update exported TrafficVehicleInfo in-place (zero GC)
      a.info.position.x = px;
      a.info.position.y = py;
      a.info.position.z = pz;
      a.info.velocity.x = tx * a.currentSpeed;
      a.info.velocity.y = ty * a.currentSpeed;
      a.info.velocity.z = tz * a.currentSpeed;
      a.info.heading = heading;
    }
  }

  public getVehicles(): readonly TrafficVehicleInfo[] {
    return this.enabled ? this.infos : this.emptyInfos;
  }

  public dispose(): void {
    this.scene.remove(this.group);
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
    this.agents.length = 0;
    this.infos.length = 0;
  }
}

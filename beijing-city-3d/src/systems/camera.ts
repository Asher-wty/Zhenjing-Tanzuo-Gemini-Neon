import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  CameraMode,
  DriveRouteId,
  LandmarkDef,
  TourCaption,
  UpdateState,
} from '../core/types';
import {
  RING_MAP,
  getGreatWallZ,
  getRingPolyline,
  getTerrainHeight,
} from '../core/worldConfig';

export interface CameraDirector {
  controls: OrbitControls;
  setMode(mode: CameraMode): void;
  getMode(): CameraMode;
  setRingDriveId(routeId: DriveRouteId): void;
  flyTo(target: THREE.Vector3, cameraPos: THREE.Vector3, duration?: number): void;
  flyToLandmark(landmark: LandmarkDef, duration?: number): void;
  flyToWorldPos(x: number, z: number, altitude?: number, duration?: number): void;
  startTour(): void;
  stopTour(): void;
  isTourActive(): boolean;
  getTourCaption(): TourCaption | null;
  getTarget(): THREE.Vector3;
  update(state: UpdateState): { tourActive: boolean; tourCaption: TourCaption | null };
  dispose(): void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// ---------------------------------------------------------------------------
// 10-Stop Choreographed Cinematic Beijing Auto-Tour
// ---------------------------------------------------------------------------

interface TourStop {
  title: string;
  subtitle: string;
  camStart: THREE.Vector3;
  camEnd: THREE.Vector3;
  targetStart: THREE.Vector3;
  targetEnd: THREE.Vector3;
  duration: number;
}

const badalingZ = getGreatWallZ(-320);
const badalingY = getTerrainHeight(-320, badalingZ);
const mutianyuZ = getGreatWallZ(760);
const mutianyuY = getTerrainHeight(760, mutianyuZ);

const TOUR_STOPS: TourStop[] = [
  {
    title: '天安门广场与皇城中轴',
    subtitle: '中轴核心 · 永乐规制与礼序万象',
    camStart: new THREE.Vector3(78, 52, 132),
    camEnd: new THREE.Vector3(-42, 48, 72),
    targetStart: new THREE.Vector3(0, 10, -28),
    targetEnd: new THREE.Vector3(0, 12, -55),
    duration: 9.5,
  },
  {
    title: '故宫紫禁城与景山万春亭',
    subtitle: '六百年金瓦红墙 · 太和威仪俯瞰京华',
    camStart: new THREE.Vector3(165, 118, -15),
    camEnd: new THREE.Vector3(-125, 106, -245),
    targetStart: new THREE.Vector3(0, 14, -155),
    targetEnd: new THREE.Vector3(0, 22, -265),
    duration: 10.5,
  },
  {
    title: '天坛祈年殿',
    subtitle: '天圆地方 · 三重宝蓝琉璃祭天圣坛',
    camStart: new THREE.Vector3(195, 72, 345),
    camEnd: new THREE.Vector3(18, 66, 338),
    targetStart: new THREE.Vector3(95, 18, 250),
    targetEnd: new THREE.Vector3(95, 16, 250),
    duration: 9.0,
  },
  {
    title: '国贸 CBD 摩天长廊',
    subtitle: '中国尊 528 米与 CCTV 总部 · 东三环天际线',
    camStart: new THREE.Vector3(385, 88, 165),
    camEnd: new THREE.Vector3(695, 148, -165),
    targetStart: new THREE.Vector3(555, 58, -12),
    targetEnd: new THREE.Vector3(550, 62, -45),
    duration: 10.5,
  },
  {
    title: '奥林匹克双奥之城',
    subtitle: '鸟巢朱红钢构与水立方晶莹辉映中轴北延',
    camStart: new THREE.Vector3(175, 92, -685),
    camEnd: new THREE.Vector3(-155, 88, -945),
    targetStart: new THREE.Vector3(10, 18, -825),
    targetEnd: new THREE.Vector3(0, 32, -885),
    duration: 10.0,
  },
  {
    title: '颐和园与昆明湖烟波',
    subtitle: '万寿山佛香阁 · 十七孔桥画卷绵延',
    camStart: new THREE.Vector3(-760, 96, -775),
    camEnd: new THREE.Vector3(-1145, 98, -920),
    targetStart: new THREE.Vector3(-955, 22, -975),
    targetEnd: new THREE.Vector3(-960, 26, -1010),
    duration: 10.0,
  },
  {
    title: '北京大兴国际机场',
    subtitle: '凤凰展翅 · 六指放射超级国际航空国门',
    camStart: new THREE.Vector3(-120, 178, 2110),
    camEnd: new THREE.Vector3(365, 152, 2060),
    targetStart: new THREE.Vector3(120, 12, 1850),
    targetEnd: new THREE.Vector3(120, 14, 1850),
    duration: 9.5,
  },
  {
    title: '二至六环全城格局俯瞰',
    subtitle: '五重环路脉动 · 超级古都与现代都市共生',
    camStart: new THREE.Vector3(820, 980, 1260),
    camEnd: new THREE.Vector3(-620, 920, 1180),
    targetStart: new THREE.Vector3(0, 0, -140),
    targetEnd: new THREE.Vector3(0, 0, -240),
    duration: 11.0,
  },
  {
    title: '燕山居庸关与八达岭长城',
    subtitle: '群峦险岭 · 万里巨龙巍然盘踞燕山之巅',
    camStart: new THREE.Vector3(-560, badalingY + 135, badalingZ + 275),
    camEnd: new THREE.Vector3(-120, badalingY + 110, badalingZ + 195),
    targetStart: new THREE.Vector3(-460, badalingY + 12, badalingZ + 40),
    targetEnd: new THREE.Vector3(-260, badalingY + 16, badalingZ),
    duration: 10.5,
  },
  {
    title: '慕田峪长城日暮雄关',
    subtitle: '敌楼烽燧连天 · 沧桑青砖映照京华霞光',
    camStart: new THREE.Vector3(520, mutianyuY + 115, mutianyuZ + 225),
    camEnd: new THREE.Vector3(980, mutianyuY + 120, mutianyuZ + 205),
    targetStart: new THREE.Vector3(720, mutianyuY + 15, mutianyuZ),
    targetEnd: new THREE.Vector3(840, mutianyuY + 18, mutianyuZ - 10),
    duration: 10.5,
  },
];

// ---------------------------------------------------------------------------
// Ring Road Drive Route Builder
// ---------------------------------------------------------------------------

interface DriveRoute {
  points: Array<[number, number]>;
  closed: boolean;
  elevation: number;
  length: number;
}

function buildDriveRoute(routeId: DriveRouteId): DriveRoute {
  if (routeId === 'changan') {
    const pts: Array<[number, number]> = [];
    const steps = 160;
    // Smooth oval circuit along South lane (Eastbound) and North lane (Westbound) of Chang'an Ave
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const x = -1480 + 2960 * t;
      pts.push([x, 6.2]);
    }
    // Turnaround arc at East Tongzhou end
    for (let i = 1; i < 12; i++) {
      const a = (i / 12) * Math.PI;
      pts.push([1480 + Math.sin(a) * 18, Math.cos(a) * 6.2]);
    }
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const x = 1480 - 2960 * t;
      pts.push([x, -6.2]);
    }
    for (let i = 1; i < 12; i++) {
      const a = (i / 12) * Math.PI;
      pts.push([-1480 - Math.sin(a) * 18, -Math.cos(a) * 6.2]);
    }
    return { points: pts, closed: true, elevation: 0.45, length: 6000 };
  }

  const ring = RING_MAP[routeId];
  const poly = getRingPolyline(ring, 240);
  // Compute length
  let len = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return { points: poly, closed: true, elevation: ring.elevation, length: len };
}

function sampleDriveRoute(
  route: DriveRoute,
  u: number,
  laneRightOffset: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3
): void {
  const pts = route.points;
  const n = pts.length;
  const wrapped = ((u % 1) + 1) % 1;
  const f = wrapped * n;
  const i = Math.floor(f);
  const frac = f - i;
  const a = pts[i % n];
  const b = pts[(i + 1) % n];
  const prev = pts[(i - 1 + n) % n];
  const next = pts[(i + 2) % n];

  const x = a[0] + (b[0] - a[0]) * frac;
  const z = a[1] + (b[1] - a[1]) * frac;

  const txA = b[0] - prev[0];
  const tzA = b[1] - prev[1];
  const txB = next[0] - a[0];
  const tzB = next[1] - a[1];
  let tx = txA + (txB - txA) * frac;
  let tz = tzA + (tzB - tzA) * frac;
  const len = Math.hypot(tx, tz) || 1;
  tx /= len;
  tz /= len;

  const rx = -tz;
  const rz = tx;

  const wx = x + rx * laneRightOffset;
  const wz = z + rz * laneRightOffset;
  const tH = getTerrainHeight(wx, wz);
  const roadY = tH < -0.5 ? Math.max(route.elevation, 2.5) : Math.max(route.elevation, tH + route.elevation);

  outPos.set(wx, roadY, wz);
  outTan.set(tx, 0, tz);
}

// ---------------------------------------------------------------------------
// Camera Director Factory
// ---------------------------------------------------------------------------

interface FlyAnimation {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
  arcLift: number;
}

export function createCameraDirector(
  camera: THREE.PerspectiveCamera,
  domElement: HTMLElement
): CameraDirector {
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.72;
  controls.panSpeed = 0.85;
  controls.zoomSpeed = 1.05;
  controls.minDistance = 12;
  controls.maxDistance = 3600;
  controls.maxPolarAngle = Math.PI * 0.488;
  controls.screenSpacePanning = false;

  // Unforgettable Hero Opening Shot: Tiananmen + Forbidden City + Jingshan + Central Axis
  camera.position.set(138, 114, 178);
  controls.target.set(0, 10, -108);
  controls.update();

  let mode: CameraMode = 'free';
  let ringDriveId: DriveRouteId = 'ring2';
  let activeDriveRoute: DriveRoute = buildDriveRoute('ring2');
  let driveU = 0.72; // Start near South/West 2nd Ring looking toward city center

  let tourActive = false;
  let tourIndex = 0;
  let tourElapsed = 0;

  let flyAnim: FlyAnimation | null = null;
  const pressedKeys = new Set<string>();

  // Cancel active flyTo when user manually interacts with canvas
  const onControlStart = (): void => {
    if (flyAnim) {
      flyAnim = null;
    }
  };
  controls.addEventListener('start', onControlStart);

  const isTypingInInput = (): boolean => {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      (el as HTMLElement).isContentEditable
    );
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingInInput()) return;
    pressedKeys.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    pressedKeys.delete(e.code);
  };
  const onBlur = (): void => {
    pressedKeys.clear();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // Scratch vectors
  const forward = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const moveDelta = new THREE.Vector3();
  const drivePos = new THREE.Vector3();
  const driveTan = new THREE.Vector3();
  const driveLook = new THREE.Vector3();
  const driveLookTan = new THREE.Vector3();
  const desiredCam = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();

  function flyTo(
    target: THREE.Vector3,
    cameraPos: THREE.Vector3,
    duration = 1.75
  ): void {
    // Exit tour or ring-drive smoothly when user jumps to a specific spot
    if (tourActive) {
      tourActive = false;
      if (mode === 'tour') mode = 'free';
    }
    if (mode === 'ring-drive') {
      mode = 'free';
    }
    controls.enabled = true;

    const clampedEndPos = cameraPos.clone();
    const minGround = getTerrainHeight(clampedEndPos.x, clampedEndPos.z) + 5;
    if (clampedEndPos.y < minGround) clampedEndPos.y = minGround;

    const dist = camera.position.distanceTo(clampedEndPos);
    const arcLift = dist > 450 ? Math.min(260, (dist - 450) * 0.16) : 0;

    flyAnim = {
      startPos: camera.position.clone(),
      endPos: clampedEndPos,
      startTarget: controls.target.clone(),
      endTarget: target.clone(),
      elapsed: 0,
      duration: Math.max(0.4, duration),
      arcLift,
    };
  }

  function flyToLandmark(landmark: LandmarkDef, duration = 1.85): void {
    const [lx, ly, lz] = landmark.position;
    const baseY = ly > 0 ? ly : Math.max(0, getTerrainHeight(lx, lz));
    const target = new THREE.Vector3(lx, baseY + 10, lz);
    const [ox, oy, oz] = landmark.cameraOffset;
    const camPos = new THREE.Vector3(lx + ox, baseY + oy, lz + oz);
    flyTo(target, camPos, duration);
  }

  function flyToWorldPos(
    x: number,
    z: number,
    altitude?: number,
    duration = 1.55
  ): void {
    const cx = clamp(x, -3400, 3400);
    const cz = clamp(z, -3400, 3200);
    const groundY = Math.max(0, getTerrainHeight(cx, cz));
    const alt = altitude !== undefined ? altitude : clamp(camera.position.y - groundY, 95, 420);
    const target = new THREE.Vector3(cx, groundY + 6, cz);
    const camPos = new THREE.Vector3(cx + alt * 0.65, groundY + alt, cz + alt * 0.85);
    flyTo(target, camPos, duration);
  }

  function setMode(nextMode: CameraMode): void {
    mode = nextMode;
    if (nextMode === 'tour') {
      startTour();
      return;
    }

    tourActive = false;

    if (nextMode === 'ring-drive') {
      flyAnim = null;
      controls.enabled = false;
      activeDriveRoute = buildDriveRoute(ringDriveId);
    } else if (nextMode === 'subway-xray') {
      controls.enabled = true;
      // Smoothly position into an architectural overview showcasing Beijing's 8 metro lines
      flyTo(
        new THREE.Vector3(40, -14, -140),
        new THREE.Vector3(520, 560, 740),
        1.5
      );
    } else {
      controls.enabled = true;
    }
  }

  function getMode(): CameraMode {
    return mode;
  }

  function setRingDriveId(routeId: DriveRouteId): void {
    ringDriveId = routeId;
    activeDriveRoute = buildDriveRoute(routeId);
    // Start at a scenic segment (e.g. near South/East CBD or Tiananmen on Chang'an)
    driveU = routeId === 'changan' ? 0.38 : 0.45;
  }

  function startTour(): void {
    flyAnim = null;
    tourActive = true;
    mode = 'tour';
    tourIndex = 0;
    tourElapsed = 0;
    controls.enabled = false;
    // Snap smoothly toward start of Chapter 1 on first frames
  }

  function stopTour(): void {
    tourActive = false;
    if (mode === 'tour') {
      mode = 'free';
    }
    controls.enabled = true;
  }

  function isTourActive(): boolean {
    return tourActive;
  }

  function getTourCaption(): TourCaption | null {
    if (!tourActive) return null;
    const stop = TOUR_STOPS[tourIndex];
    return {
      title: stop.title,
      subtitle: stop.subtitle,
      index: tourIndex + 1,
      total: TOUR_STOPS.length,
    };
  }

  function getTarget(): THREE.Vector3 {
    return controls.target;
  }

  function enforceCameraBounds(): void {
    camera.position.x = clamp(camera.position.x, -3700, 3700);
    camera.position.z = clamp(camera.position.z, -3800, 3500);
    camera.position.y = clamp(camera.position.y, 3.5, 2400);

    const groundH = getTerrainHeight(camera.position.x, camera.position.z);
    const minCamY = Math.max(3.5, groundH + 4.0);
    if (camera.position.y < minCamY) {
      camera.position.y = minCamY;
    }

    controls.target.x = clamp(controls.target.x, -3400, 3400);
    controls.target.z = clamp(controls.target.z, -3500, 3200);
    const minTargetY = mode === 'subway-xray' ? -28 : Math.max(-4, getTerrainHeight(controls.target.x, controls.target.z) - 6);
    if (controls.target.y < minTargetY) {
      controls.target.y = minTargetY;
    }
  }

  function update(state: UpdateState): { tourActive: boolean; tourCaption: TourCaption | null } {
    const dt = Math.min(state.delta, 0.1);

    // 1. Cinematic 10-Stop Auto-Tour
    if (tourActive && mode === 'tour') {
      const stop = TOUR_STOPS[tourIndex];
      tourElapsed += dt;
      if (tourElapsed >= stop.duration) {
        tourElapsed -= stop.duration;
        tourIndex = (tourIndex + 1) % TOUR_STOPS.length;
      }
      const activeStop = TOUR_STOPS[tourIndex];
      const u = clamp(tourElapsed / activeStop.duration, 0, 1);
      const eased = easeInOutCubic(u);

      desiredCam.lerpVectors(activeStop.camStart, activeStop.camEnd, eased);
      desiredTarget.lerpVectors(activeStop.targetStart, activeStop.targetEnd, eased);

      // Gentle damping on chapter transitions so cuts glide cinematically without jarring snap
      const lerpAlpha = 1 - Math.exp(-dt * (u < 0.16 ? 2.4 : 4.5));
      camera.position.lerp(desiredCam, lerpAlpha);
      controls.target.lerp(desiredTarget, lerpAlpha);
      camera.lookAt(controls.target);

      return {
        tourActive: true,
        tourCaption: getTourCaption(),
      };
    }

    // 2. Ring Road Drive Mode (Low-altitude chase/driver view along Rings 2-6 or Chang'an Ave)
    if (mode === 'ring-drive') {
      const driveSpeed = ringDriveId === 'ring2' || ringDriveId === 'changan' ? 56 : 78;
      driveU = (driveU + (driveSpeed / Math.max(200, activeDriveRoute.length)) * dt) % 1;
      const laneOffset = ringDriveId === 'changan' ? 0 : 4.2;

      sampleDriveRoute(activeDriveRoute, driveU, laneOffset, drivePos, driveTan);
      const lookAheadU = (driveU + 72 / Math.max(200, activeDriveRoute.length)) % 1;
      sampleDriveRoute(activeDriveRoute, lookAheadU, laneOffset, driveLook, driveLookTan);

      desiredCam.set(drivePos.x, drivePos.y + 6.4, drivePos.z);
      desiredTarget.set(driveLook.x, driveLook.y + 4.8, driveLook.z);

      const smooth = 1 - Math.exp(-dt * 6.5);
      camera.position.lerp(desiredCam, smooth);
      controls.target.lerp(desiredTarget, smooth);
      camera.lookAt(controls.target);

      return { tourActive: false, tourCaption: null };
    }

    // 3. Smooth Cubic-Eased FlyTo Transition
    if (flyAnim) {
      flyAnim.elapsed += dt;
      const t = clamp(flyAnim.elapsed / flyAnim.duration, 0, 1);
      const e = easeInOutCubic(t);

      camera.position.lerpVectors(flyAnim.startPos, flyAnim.endPos, e);
      if (flyAnim.arcLift > 0) {
        camera.position.y += Math.sin(t * Math.PI) * flyAnim.arcLift;
      }
      controls.target.lerpVectors(flyAnim.startTarget, flyAnim.endTarget, e);

      if (t >= 1) {
        flyAnim = null;
      }
    }

    // 4. Free-Fly Keyboard Navigation (WASD / Arrows / Q E / Shift boost)
    if (pressedKeys.size > 0 && !isTypingInInput()) {
      const hasMove =
        pressedKeys.has('KeyW') ||
        pressedKeys.has('KeyS') ||
        pressedKeys.has('KeyA') ||
        pressedKeys.has('KeyD') ||
        pressedKeys.has('ArrowUp') ||
        pressedKeys.has('ArrowDown') ||
        pressedKeys.has('ArrowLeft') ||
        pressedKeys.has('ArrowRight') ||
        pressedKeys.has('KeyQ') ||
        pressedKeys.has('KeyE');

      if (hasMove) {
        flyAnim = null;
        const boost =
          pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight') ? 2.8 : 1.0;
        const alt = Math.max(20, camera.position.y);
        const speed = clamp(alt * 0.9, 45, 520) * boost * dt;

        camera.getWorldDirection(forward);
        forward.y = 0;
        if (forward.lengthSq() > 1e-6) forward.normalize();
        else forward.set(0, 0, -1);

        rightVec.crossVectors(forward, camera.up).normalize();
        moveDelta.set(0, 0, 0);

        if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) {
          moveDelta.addScaledVector(forward, speed);
        }
        if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) {
          moveDelta.addScaledVector(forward, -speed);
        }
        if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) {
          moveDelta.addScaledVector(rightVec, speed);
        }
        if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) {
          moveDelta.addScaledVector(rightVec, -speed);
        }
        if (pressedKeys.has('KeyE')) {
          moveDelta.y += speed * 0.65;
        }
        if (pressedKeys.has('KeyQ')) {
          moveDelta.y -= speed * 0.65;
        }

        camera.position.add(moveDelta);
        controls.target.add(moveDelta);
      }
    }

    controls.update();
    enforceCameraBounds();

    return { tourActive: false, tourCaption: null };
  }

  function dispose(): void {
    controls.removeEventListener('start', onControlStart);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    controls.dispose();
  }

  return {
    controls,
    setMode,
    getMode,
    setRingDriveId,
    flyTo,
    flyToLandmark,
    flyToWorldPos,
    startTour,
    stopTour,
    isTourActive,
    getTourCaption,
    getTarget,
    update,
    dispose,
  };
}

import * as THREE from 'three';
import type {
  CameraMode,
  GameMode,
  PhotoModeState,
  VehicleState,
} from '../types';
import type { CarMeshRig } from '../vehicles/CarBuilder';
import { getTerrainHeight, queryWorldSurface } from '../world/worldMath';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLCanvasElement;

  private mode: CameraMode = 'chase_far';
  private currentPos = new THREE.Vector3(0, 12, 312);
  private currentLookAt = new THREE.Vector3(0, 9, 290);
  private smoothedYaw = Math.PI;
  private smoothedFov = 58;
  private smoothedRoll = 0;
  private initializedChase = false;

  // Impact & speed shake state
  private shakeIntensity = 0;

  // Garage orbit state
  private garageYaw = 0.68;
  private garagePitch = 0.21;
  private garageDist = 5.4;
  private garageAutoSpinResumeTimer = 0;

  // Photo drone state
  private photoKeys = new Set<string>();
  private photoPos = new THREE.Vector3();
  private photoYaw = 0;
  private photoPitch = -0.15;
  private photoInitialized = false;

  // Pointer drag state shared between Garage & Photo Mode
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeGameMode: GameMode = 'intro';

  // Reusable scratch vectors (zero per-frame allocations)
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Bound event listeners for clean disposal
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: () => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;

  constructor(camera: THREE.PerspectiveCamera, canvas: HTMLCanvasElement) {
    this.camera = camera;
    this.canvas = canvas;

    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerUpBound = () => this.handlePointerUp();
    this.onWheelBound = (e) => this.handleWheel(e);
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);

    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
  }

  public setCameraMode(mode: CameraMode): void {
    this.mode = mode;
    if (mode === 'chase_far' || mode === 'chase_close') {
      this.initializedChase = false;
    }
  }

  public getCameraMode(): CameraMode {
    return this.mode;
  }

  public cycleCameraMode(): CameraMode {
    const order: CameraMode[] = [
      'chase_far',
      'chase_close',
      'hood',
      'bumper',
      'cockpit',
    ];
    const nextIdx = (order.indexOf(this.mode) + 1) % order.length;
    this.setCameraMode(order[nextIdx]);
    return this.mode;
  }

  public snapBehindVehicle(state: VehicleState): void {
    const fwdX = Math.sin(state.heading);
    const fwdZ = Math.cos(state.heading);
    const dist = this.mode === 'chase_close' ? 4.9 : 6.6;
    const height = this.mode === 'chase_close' ? 1.65 : 2.3;

    this.smoothedYaw = state.heading;
    this.currentPos.set(
      state.position.x - fwdX * dist,
      state.position.y + height,
      state.position.z - fwdZ * dist
    );
    this.currentLookAt.set(
      state.position.x + fwdX * 5.0,
      state.position.y + 1.15,
      state.position.z + fwdZ * 5.0
    );
    this.initializedChase = true;
  }

  public triggerShake(intensity: number): void {
    this.shakeIntensity = Math.min(1.5, Math.max(this.shakeIntensity, intensity));
  }

  public enterPhotoMode(state: VehicleState, photo: PhotoModeState): void {
    // Initialize drone nicely offset from current camera position
    this.photoPos.copy(this.camera.position);
    const toCarX = state.position.x - this.photoPos.x;
    const toCarY = state.position.y + 0.9 - this.photoPos.y;
    const toCarZ = state.position.z - this.photoPos.z;
    const horiz = Math.hypot(toCarX, toCarZ) || 1;

    this.photoYaw = Math.atan2(toCarX, toCarZ);
    this.photoPitch = clamp(Math.atan2(toCarY, horiz), -1.1, 1.1);
    this.photoInitialized = true;
    this.photoKeys.clear();

    photo.cameraPos = {
      x: this.photoPos.x,
      y: this.photoPos.y,
      z: this.photoPos.z,
    };
    photo.targetPos = {
      x: state.position.x,
      y: state.position.y + 0.9,
      z: state.position.z,
    };
    photo.yaw = this.photoYaw;
    photo.pitch = this.photoPitch;
    photo.distance = horiz;
    photo.heightOffset = this.photoPos.y - state.position.y;
  }

  public enterGarageMode(state: VehicleState): void {
    // Front-right 3/4 hero angle showcasing sculpted nose + AE86's iconic right-side Tofu shop door
    this.garageYaw = state.heading - 0.72;
    this.garagePitch = 0.17;
    this.garageDist = 5.25;
    this.garageAutoSpinResumeTimer = 0;
  }

  public update(
    dt: number,
    elapsedTime: number,
    gameMode: GameMode,
    state: VehicleState,
    carRig: CarMeshRig,
    lookBack: boolean,
    photo: PhotoModeState
  ): void {
    this.activeGameMode = gameMode;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);

    if (gameMode === 'intro') {
      this.updateIntroCamera(dt, elapsedTime, state);
      return;
    }

    if (gameMode === 'garage') {
      this.updateGarageCamera(dt, state);
      return;
    }

    if (gameMode === 'photo') {
      this.updatePhotoCamera(dt, state, photo);
      return;
    }

    if (gameMode === 'map') {
      this.updateMapCamera(dt, state);
      return;
    }

    // Active driving camera modes
    if (this.mode === 'hood' || this.mode === 'bumper' || this.mode === 'cockpit') {
      this.updateMountedCamera(dt, elapsedTime, state, carRig, lookBack);
    } else {
      this.updateChaseCamera(dt, elapsedTime, state, lookBack);
    }
  }

  private updateIntroCamera(dt: number, elapsedTime: number, state: VehicleState): void {
    // 3 rotating cinematic showcase arcs framing the hero car + Festival Arch + Mt. Fuji
    const cycleSec = 24;
    const phase = (elapsedTime % cycleSec) / cycleSec;
    const cx = state.position.x;
    const cy = state.position.y;
    const cz = state.position.z;

    let targetX = cx;
    let targetY = cy + 2.2;
    let targetZ = cz + 6.5;
    let lookX = cx;
    let lookY = cy + 1.1;
    let lookZ = cz - 14.0;
    let desiredFov = 48;

    if (phase < 0.45) {
      // Hero sweeping rear-quarter arc looking past the GT-R straight toward Mt. Fuji
      const u = phase / 0.45;
      const angle = lerp(-0.55, 0.55, u);
      const radius = lerp(6.8, 5.4, Math.sin(u * Math.PI));
      targetX = cx + Math.sin(angle) * radius;
      targetY = cy + lerp(1.35, 2.85, u);
      targetZ = cz + Math.cos(angle) * radius;
      lookX = cx - Math.sin(angle) * 2.0;
      lookY = cy + lerp(1.05, 1.85, u);
      lookZ = cz - 24.0;
      desiredFov = 50;
    } else if (phase < 0.75) {
      // Low dramatic fender-to-tail tracking glide
      const u = (phase - 0.45) / 0.3;
      const angle = lerp(2.5, 0.9, u);
      const radius = 4.6;
      targetX = cx + Math.sin(angle) * radius;
      targetY = cy + 1.08 + Math.sin(u * Math.PI) * 0.35;
      targetZ = cz + Math.cos(angle) * radius;
      lookX = cx;
      lookY = cy + 0.85;
      lookZ = cz;
      desiredFov = 42;
    } else {
      // Wide elevated festival crane reveal
      const u = (phase - 0.75) / 0.25;
      const angle = lerp(-0.8, -0.18, u);
      const radius = lerp(14.0, 9.0, u);
      targetX = cx + Math.sin(angle) * radius;
      targetY = cy + lerp(5.8, 2.9, u);
      targetZ = cz + Math.cos(angle) * radius;
      lookX = cx - 4.0;
      lookY = cy + 2.4;
      lookZ = cz - 45.0;
      desiredFov = 54;
    }

    this.currentPos.set(
      damp(this.currentPos.x, targetX, 3.2, dt),
      damp(this.currentPos.y, targetY, 3.2, dt),
      damp(this.currentPos.z, targetZ, 3.2, dt)
    );
    this.currentLookAt.set(
      damp(this.currentLookAt.x, lookX, 3.6, dt),
      damp(this.currentLookAt.y, lookY, 3.6, dt),
      damp(this.currentLookAt.z, lookZ, 3.6, dt)
    );

    this.smoothedFov = damp(this.smoothedFov, desiredFov, 3.0, dt);
    this.applyCameraTransform(this.currentPos, this.currentLookAt, this.smoothedFov, 0);
  }

  private updateGarageCamera(dt: number, state: VehicleState): void {
    if (this.garageAutoSpinResumeTimer > 0) {
      this.garageAutoSpinResumeTimer = Math.max(0, this.garageAutoSpinResumeTimer - dt);
    } else if (!this.isDragging) {
      this.garageYaw += dt * 0.24;
    }

    const cx = state.position.x;
    const cy = state.position.y + 0.85;
    const cz = state.position.z;

    const cosP = Math.cos(this.garagePitch);
    const desiredX = cx + Math.sin(this.garageYaw) * this.garageDist * cosP;
    const desiredY = cy + Math.sin(this.garagePitch) * this.garageDist + 0.35;
    const desiredZ = cz + Math.cos(this.garageYaw) * this.garageDist * cosP;

    const minGroundY = getTerrainHeight(desiredX, desiredZ) + 0.6;
    const safeY = Math.max(desiredY, minGroundY);

    this.currentPos.set(
      damp(this.currentPos.x, desiredX, 8.5, dt),
      damp(this.currentPos.y, safeY, 8.5, dt),
      damp(this.currentPos.z, desiredZ, 8.5, dt)
    );
    this.currentLookAt.set(
      damp(this.currentLookAt.x, cx, 10, dt),
      damp(this.currentLookAt.y, cy + 0.08, 10, dt),
      damp(this.currentLookAt.z, cz, 10, dt)
    );
    this.smoothedFov = damp(this.smoothedFov, 44, 6, dt);
    this.applyCameraTransform(this.currentPos, this.currentLookAt, this.smoothedFov, 0);
  }

  private updateMapCamera(dt: number, state: VehicleState): void {
    const desiredX = state.position.x;
    const desiredY = state.position.y + 42;
    const desiredZ = state.position.z + 28;
    this.currentPos.set(
      damp(this.currentPos.x, desiredX, 4.5, dt),
      damp(this.currentPos.y, desiredY, 4.5, dt),
      damp(this.currentPos.z, desiredZ, 4.5, dt)
    );
    this.currentLookAt.set(
      damp(this.currentLookAt.x, state.position.x, 6, dt),
      damp(this.currentLookAt.y, state.position.y, 6, dt),
      damp(this.currentLookAt.z, state.position.z, 6, dt)
    );
    this.smoothedFov = damp(this.smoothedFov, 52, 5, dt);
    this.applyCameraTransform(this.currentPos, this.currentLookAt, this.smoothedFov, 0);
  }

  private updatePhotoCamera(
    dt: number,
    state: VehicleState,
    photo: PhotoModeState
  ): void {
    if (!this.photoInitialized) {
      this.enterPhotoMode(state, photo);
    }

    const moveSpeed = (this.photoKeys.has('ShiftLeft') || this.photoKeys.has('ShiftRight') ? 22 : 10) * dt;
    const fwdX = Math.sin(this.photoYaw) * Math.cos(this.photoPitch);
    const fwdY = Math.sin(this.photoPitch);
    const fwdZ = Math.cos(this.photoYaw) * Math.cos(this.photoPitch);
    const rightX = -Math.cos(this.photoYaw);
    const rightZ = Math.sin(this.photoYaw);

    if (this.photoKeys.has('KeyW') || this.photoKeys.has('ArrowUp')) {
      this.photoPos.x += fwdX * moveSpeed;
      this.photoPos.y += fwdY * moveSpeed;
      this.photoPos.z += fwdZ * moveSpeed;
    }
    if (this.photoKeys.has('KeyS') || this.photoKeys.has('ArrowDown')) {
      this.photoPos.x -= fwdX * moveSpeed;
      this.photoPos.y -= fwdY * moveSpeed;
      this.photoPos.z -= fwdZ * moveSpeed;
    }
    if (this.photoKeys.has('KeyD') || this.photoKeys.has('ArrowRight')) {
      this.photoPos.x += rightX * moveSpeed;
      this.photoPos.z += rightZ * moveSpeed;
    }
    if (this.photoKeys.has('KeyA') || this.photoKeys.has('ArrowLeft')) {
      this.photoPos.x -= rightX * moveSpeed;
      this.photoPos.z -= rightZ * moveSpeed;
    }
    if (this.photoKeys.has('KeyE') || this.photoKeys.has('Space')) {
      this.photoPos.y += moveSpeed * 0.85;
    }
    if (this.photoKeys.has('KeyQ') || this.photoKeys.has('KeyC')) {
      this.photoPos.y -= moveSpeed * 0.85;
    }

    // Clamp drone radius within 48m of car and safely above ground
    const dx = this.photoPos.x - state.position.x;
    const dy = this.photoPos.y - state.position.y;
    const dz = this.photoPos.z - state.position.z;
    const dist3D = Math.hypot(dx, dy, dz);
    if (dist3D > 48) {
      const s = 48 / dist3D;
      this.photoPos.set(
        state.position.x + dx * s,
        state.position.y + dy * s,
        state.position.z + dz * s
      );
    }

    const groundY = queryWorldSurface(this.photoPos.x, this.photoPos.z, this.photoPos.y).groundY;
    this.photoPos.y = Math.max(this.photoPos.y, groundY + 0.35);

    const lookTarget = this.tmpVecA.set(
      this.photoPos.x + fwdX * 12,
      this.photoPos.y + fwdY * 12,
      this.photoPos.z + fwdZ * 12
    );

    photo.cameraPos = {
      x: this.photoPos.x,
      y: this.photoPos.y,
      z: this.photoPos.z,
    };
    photo.targetPos = { x: lookTarget.x, y: lookTarget.y, z: lookTarget.z };
    photo.yaw = this.photoYaw;
    photo.pitch = this.photoPitch;
    photo.distance = Math.hypot(
      this.photoPos.x - state.position.x,
      this.photoPos.z - state.position.z
    );
    photo.heightOffset = this.photoPos.y - state.position.y;

    this.smoothedFov = damp(this.smoothedFov, clamp(photo.fov, 20, 105), 10, dt);
    this.applyCameraTransform(
      this.photoPos,
      lookTarget,
      this.smoothedFov,
      THREE.MathUtils.degToRad(photo.roll)
    );
  }

  private updateChaseCamera(
    dt: number,
    elapsedTime: number,
    state: VehicleState,
    lookBack: boolean
  ): void {
    if (!this.initializedChase) {
      this.snapBehindVehicle(state);
    }

    const isClose = this.mode === 'chase_close';
    const speedNorm = clamp(state.speedKmh / 340, 0, 1.15);

    // Velocity-blended drift swing: gently trails velocity vector during big slides so you see 3/4 car profile
    const horizSpeed = Math.hypot(state.velocity.x, state.velocity.z);
    let targetYaw = state.heading;
    if (horizSpeed > 6.5 && !lookBack) {
      const velYaw = Math.atan2(state.velocity.x, state.velocity.z);
      // Only blend when moving forward (dot > 0)
      const fwdDot =
        (state.velocity.x * Math.sin(state.heading) +
          state.velocity.z * Math.cos(state.heading)) /
        horizSpeed;
      if (fwdDot > 0.25) {
        const driftBlend = state.isDrifting ? 0.58 : 0.28;
        targetYaw = dampAngle(state.heading, velYaw, driftBlend * 2.2, 1.0);
      }
    }

    const followLambda = state.isDrifting ? 4.8 : isClose ? 8.5 : 6.6;
    this.smoothedYaw = lookBack
      ? state.heading
      : dampAngle(this.smoothedYaw, targetYaw, followLambda, dt);

    const dirX = Math.sin(this.smoothedYaw);
    const dirZ = Math.cos(this.smoothedYaw);

    // Dynamic distance + height breathing with acceleration, nitro, braking, and airtime
    const baseDist = isClose ? 4.85 : 6.55;
    const baseHeight = isClose ? 1.62 : 2.28;
    const dynamicDist =
      baseDist +
      speedNorm * (isClose ? 0.5 : 0.85) +
      state.boost * 0.9 -
      state.brake * 0.48 +
      (state.airborne ? 0.85 : 0);
    const dynamicHeight =
      baseHeight + (state.airborne ? 0.55 : 0) - state.boost * 0.14;

    const sign = lookBack ? 1 : -1;
    const desiredX = state.position.x + sign * dirX * dynamicDist;
    const desiredZ = state.position.z + sign * dirZ * dynamicDist;
    let desiredY =
      state.position.y +
      dynamicHeight +
      (lookBack ? -1 : 1) * Math.sin(state.pitch) * dynamicDist * 0.42;

    // Ground/hill clearance guard
    const camSurf = queryWorldSurface(desiredX, desiredZ, desiredY + 2.0);
    const terrainY = Math.max(camSurf.groundY, getTerrainHeight(desiredX, desiredZ));
    if (!camSurf.isBridge) {
      desiredY = Math.max(desiredY, terrainY + 0.95);
    } else {
      desiredY = Math.max(desiredY, camSurf.groundY + 1.0);
    }

    if (lookBack) {
      this.currentPos.set(desiredX, desiredY, desiredZ);
    } else {
      const posLambda = isClose ? 13.5 : 10.5;
      this.currentPos.set(
        damp(this.currentPos.x, desiredX, posLambda, dt),
        damp(this.currentPos.y, desiredY, posLambda * 0.9, dt),
        damp(this.currentPos.z, desiredZ, posLambda, dt)
      );
    }

    // Look slightly ahead of the car (or straight behind on lookBack)
    const lookAheadDist = lookBack ? -12.0 : isClose ? 4.2 : 5.4;
    const desiredLookX = state.position.x + Math.sin(state.heading) * lookAheadDist;
    const desiredLookY = state.position.y + (isClose ? 1.02 : 1.18);
    const desiredLookZ = state.position.z + Math.cos(state.heading) * lookAheadDist;

    if (lookBack) {
      this.currentLookAt.set(desiredLookX, desiredLookY, desiredLookZ);
    } else {
      this.currentLookAt.set(
        damp(this.currentLookAt.x, desiredLookX, 16, dt),
        damp(this.currentLookAt.y, desiredLookY, 14, dt),
        damp(this.currentLookAt.z, desiredLookZ, 16, dt)
      );
    }

    // High-speed micro-vibration + impact punch
    const highSpeedShake = clamp((state.speedKmh - 210) / 170, 0, 1) * 0.045;
    const nitroShake = state.boost * 0.04;
    const totalShake = highSpeedShake + nitroShake + this.shakeIntensity * 0.24;

    const shakePos = this.tmpVecA.copy(this.currentPos);
    if (totalShake > 0.001) {
      shakePos.x += Math.sin(elapsedTime * 53.7) * totalShake;
      shakePos.y += Math.cos(elapsedTime * 67.3) * totalShake * 0.75;
      shakePos.z += Math.sin(elapsedTime * 41.9) * totalShake * 0.5;
    }

    // Dynamic FOV: widens progressively with speed + exhilarating Nitrous kick
    const baseFov = isClose ? 61 : 58;
    const targetFov = baseFov + speedNorm * 18 + state.boost * 9.5;
    this.smoothedFov = damp(this.smoothedFov, targetFov, 7.5, dt);

    // Subtle horizon roll lean in high-G corners
    const targetRoll = lookBack ? 0 : clamp(-state.gForceLat * 0.016, -0.045, 0.045);
    this.smoothedRoll = damp(this.smoothedRoll, targetRoll, 7, dt);

    this.applyCameraTransform(shakePos, this.currentLookAt, this.smoothedFov, this.smoothedRoll);
  }

  private updateMountedCamera(
    dt: number,
    elapsedTime: number,
    state: VehicleState,
    carRig: CarMeshRig,
    lookBack: boolean
  ): void {
    carRig.root.updateMatrixWorld(true);

    const anchor =
      this.mode === 'cockpit'
        ? carRig.cockpitCameraAnchor
        : this.mode === 'hood'
          ? carRig.hoodCameraAnchor
          : carRig.bumperCameraAnchor;

    anchor.getWorldPosition(this.tmpVecA);
    anchor.getWorldQuaternion(this.tmpQuat);

    // Subtle G-force head shift inside cockpit
    if (this.mode === 'cockpit') {
      const rightX = -Math.cos(state.heading);
      const rightZ = Math.sin(state.heading);
      const lean = clamp(-state.gForceLat * 0.035, -0.07, 0.07);
      this.tmpVecA.x += rightX * lean;
      this.tmpVecA.z += rightZ * lean;
    }

    // Subtle engine/speed road vibration
    const vib =
      (clamp((state.speedKmh - 140) / 220, 0, 1) * 0.014 +
        state.boost * 0.015 +
        this.shakeIntensity * 0.08);
    if (vib > 0.0005) {
      this.tmpVecA.x += Math.sin(elapsedTime * 62) * vib;
      this.tmpVecA.y += Math.cos(elapsedTime * 79) * vib * 0.7;
    }

    const fwd = this.tmpVecB.set(0, 0, lookBack ? -1 : 1).applyQuaternion(this.tmpQuat);
    const lookTarget = this.tmpVecC
      .copy(this.tmpVecA)
      .addScaledVector(fwd, 28);
    if (this.mode === 'hood') lookTarget.y -= 0.7;

    const speedNorm = clamp(state.speedKmh / 340, 0, 1.15);
    const baseFov =
      this.mode === 'bumper' ? 72 : this.mode === 'hood' ? 66 : 64;
    const targetFov = baseFov + speedNorm * 14 + state.boost * 8;
    this.smoothedFov = damp(this.smoothedFov, targetFov, 9, dt);

    this.currentPos.copy(this.tmpVecA);
    this.currentLookAt.copy(lookTarget);

    this.applyCameraTransform(this.currentPos, this.currentLookAt, this.smoothedFov, 0);
  }

  private applyCameraTransform(
    pos: THREE.Vector3,
    lookAt: THREE.Vector3,
    fov: number,
    rollRad: number
  ): void {
    this.camera.position.copy(pos);
    if (Math.abs(this.camera.fov - fov) > 0.02) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(lookAt);

    if (Math.abs(rollRad) > 0.0005) {
      this.tmpEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.tmpEuler.z += rollRad;
      this.camera.quaternion.setFromEuler(this.tmpEuler);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.activeGameMode !== 'garage' && this.activeGameMode !== 'photo') return;
    if (e.button !== 0) return;
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.activeGameMode === 'garage') {
      this.garageYaw -= dx * 0.0075;
      this.garagePitch = clamp(this.garagePitch + dy * 0.005, 0.04, 0.72);
      this.garageAutoSpinResumeTimer = 4.0;
    } else if (this.activeGameMode === 'photo') {
      this.photoYaw -= dx * 0.0055;
      this.photoPitch = clamp(this.photoPitch - dy * 0.0055, -1.25, 1.25);
    }
  }

  private handlePointerUp(): void {
    this.isDragging = false;
  }

  private handleWheel(e: WheelEvent): void {
    if (this.activeGameMode === 'garage') {
      e.preventDefault();
      this.garageDist = clamp(this.garageDist + e.deltaY * 0.004, 3.6, 8.8);
      this.garageAutoSpinResumeTimer = 3.0;
    } else if (this.activeGameMode === 'photo') {
      e.preventDefault();
      const fwdX = Math.sin(this.photoYaw) * Math.cos(this.photoPitch);
      const fwdY = Math.sin(this.photoPitch);
      const fwdZ = Math.cos(this.photoYaw) * Math.cos(this.photoPitch);
      const step = -e.deltaY * 0.012;
      this.photoPos.x += fwdX * step;
      this.photoPos.y += fwdY * step;
      this.photoPos.z += fwdZ * step;
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.activeGameMode === 'photo') {
      this.photoKeys.add(e.code);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.photoKeys.delete(e.code);
  }

  public dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.canvas.removeEventListener('wheel', this.onWheelBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
  }
}

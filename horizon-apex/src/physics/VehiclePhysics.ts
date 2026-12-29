import type {
  AICarState,
  CarSpec,
  ControlInput,
  EngineType,
  RewindFrame,
  SurfaceType,
  TuningConfig,
  Vec3,
  VehicleState,
  WheelState,
} from '../types';
import {
  FESTIVAL_SPAWN,
  WATER_LEVEL,
  WORLD_HALF_SIZE,
  headingFromVector,
  projectOntoMainLoop,
  queryWorldSurface,
} from '../world/worldMath';

export interface PhysicsStepEvents {
  shifted: 'up' | 'down' | null;
  backfired: boolean;
  collisionIntensity: number;
  collisionPos: Vec3 | null;
  collisionNormal: Vec3 | null;
  landedImpact: number;
}

export interface TrafficCollider {
  position: Vec3;
  velocity: Vec3;
  heading: number;
  length: number;
  width: number;
}

const SUBSTEP_TARGET = 1 / 120;
const GRAVITY = 15.8; // Crisp simcade gravity for majestic Danger Sign arcs & snappy crests
const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

function surfaceGripMultiplier(s: SurfaceType): number {
  switch (s) {
    case 'asphalt':
      return 1.0;
    case 'bridge':
      return 0.97;
    case 'ramp':
      return 0.96;
    case 'kerb':
      return 0.92;
    case 'dirt':
      return 0.68;
    case 'grass':
      return 0.56;
    case 'water':
      return 0.32;
  }
}

function surfaceDragMultiplier(s: SurfaceType): number {
  switch (s) {
    case 'asphalt':
    case 'bridge':
    case 'ramp':
      return 1.0;
    case 'kerb':
      return 1.15;
    case 'dirt':
      return 2.3;
    case 'grass':
      return 3.2;
    case 'water':
      return 9.0;
  }
}

/**
 * Normalized engine torque curve (0.45..1.05) customized per engine architecture.
 */
function engineTorqueCurve(engineType: EngineType, rpmNorm: number): number {
  const x = clamp(rpmNorm, 0, 1.05);
  switch (engineType) {
    case 'v6_tt':
      // Twin-turbo midrange monster (GT-R R35)
      return clamp(0.68 + 0.36 * Math.sin(clamp((x - 0.08) * 1.48, 0, Math.PI)), 0.62, 1.04);
    case 'rotary_13b':
      // Smooth screaming top-end rotary surge (RX-7 FD3S)
      return clamp(0.52 + 0.52 * Math.pow(x, 0.72) - 0.10 * Math.pow(Math.max(0, x - 0.94) * 6, 2), 0.50, 1.03);
    case 'v12_na':
      // Volcanic linear V12 hybrid pull (Revuelto)
      return clamp(0.74 + 0.30 * Math.pow(x, 0.55), 0.72, 1.05);
    case 'flat6_na':
      // Motorsport razor-linear high-rev peak (911 GT3 RS)
      return clamp(0.60 + 0.44 * Math.pow(x, 0.75), 0.58, 1.04);
    case 'i4_itb':
      // Featherweight 11,000 RPM screamer (AE86)
      return clamp(0.48 + 0.56 * Math.pow(x, 0.88), 0.48, 1.04);
  }
}

/**
 * Pacejka-inspired lateral slip formula returning normalized friction (-1..+1).
 */
function pacejkaNormalized(slipRad: number, B: number, C: number, E: number): number {
  const bx = B * slipRad;
  return Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))));
}

/**
 * 120 Hz substepped Forza Horizon-inspired simcade vehicle physics engine.
 *
 * Coordinate convention:
 * - World: +Y up, -Z north, +X east.
 * - Vehicle local: +Z forward, +Y up, -X right (+X left).
 * - `heading = atan2(dirX, dirZ)`, `forward = (sin h, 0, cos h)`, `right = (-cos h, 0, sin h)`.
 * - `ControlInput.steer`: -1 = LEFT, +1 = RIGHT (turning RIGHT decreases `heading`).
 * - `state.position.y`: tire-ground contact plane (`y = 0` in car local space = road surface).
 * - `state.pitch`, `state.heading`, `state.roll`: ready for Three.js Euler `'YXZ'`.
 * - `wheel.steerAngle`: ready for Three.js `rotation.y` (<0 right, >0 left).
 * - `wheel.spinAngle`: ready for Three.js `rotation.x` (+ rolls forward along +Z).
 */
export class VehiclePhysics {
  private spec: CarSpec;
  private tuning: TuningConfig;
  private state: VehicleState;

  private wetness = 0;
  private shiftCooldown = 0;
  private shiftCutTimer = 0;
  private revLimiterPhase = 0;
  private prevThrottle = 0;
  private prevVelX = 0;
  private prevVelZ = 0;
  private smoothGForceLong = 0;
  private smoothGForceLat = 0;
  private suspensionBounce = 0;
  private suspensionBounceVel = 0;
  private waterTimer = 0;
  private wasAirborne = false;
  private prevGroundY = 8.0;

  constructor(spec: CarSpec, tuning: TuningConfig) {
    this.spec = spec;
    this.tuning = { ...tuning };
    this.state = this.createInitialState(
      FESTIVAL_SPAWN.position,
      FESTIVAL_SPAWN.heading
    );
    this.resetTo(FESTIVAL_SPAWN.position, FESTIVAL_SPAWN.heading);
  }

  public setCar(spec: CarSpec, tuning: TuningConfig, preservePosition = true): void {
    const prevPos = { ...this.state.position };
    const prevHeading = this.state.heading;
    const prevNitrous = this.state.nitrous;

    this.spec = spec;
    this.tuning = { ...tuning };
    this.updateWheelLocalOffsets();

    if (!preservePosition) {
      this.resetTo(FESTIVAL_SPAWN.position, FESTIVAL_SPAWN.heading);
    } else {
      this.resetTo(prevPos, prevHeading);
      this.state.nitrous = clamp(prevNitrous, 40, 100);
    }
  }

  public setTuning(tuning: TuningConfig): void {
    this.tuning = { ...tuning };
  }

  public setWetness(wet: number): void {
    this.wetness = clamp(wet, 0, 1);
  }

  public getState(): VehicleState {
    return this.state;
  }

  public resetTo(pos: Vec3, heading: number): void {
    const surf = queryWorldSurface(pos.x, pos.z, pos.y + 1.2);
    const groundY = surf.surfaceType === 'water' ? pos.y : surf.groundY;

    this.state.position.x = pos.x;
    this.state.position.y = groundY;
    this.state.position.z = pos.z;

    this.state.velocity.x = 0;
    this.state.velocity.y = 0;
    this.state.velocity.z = 0;

    this.state.angularVelocity.x = 0;
    this.state.angularVelocity.y = 0;
    this.state.angularVelocity.z = 0;

    this.state.heading = wrapAngle(heading);

    const fwdX = Math.sin(this.state.heading);
    const fwdZ = Math.cos(this.state.heading);
    const rightX = -Math.cos(this.state.heading);
    const rightZ = Math.sin(this.state.heading);

    this.state.pitch = Math.asin(
      clamp(surf.normal.x * fwdX + surf.normal.z * fwdZ, -0.5, 0.5)
    );
    this.state.roll = Math.asin(
      clamp(surf.normal.x * rightX + surf.normal.z * rightZ, -0.45, 0.45)
    );

    this.state.speedKmh = 0;
    this.state.rpm = this.spec.idleRpm;
    this.state.gear = 1;
    this.state.throttle = 0;
    this.state.brake = 0;
    this.state.handbrake = 0;
    this.state.steer = 0;
    this.state.boost = 0;
    this.state.nitrous = 100;
    this.state.turboPsi = 0;
    this.state.driftAngleDeg = 0;
    this.state.isDrifting = false;
    this.state.driftScoreRate = 0;
    this.state.airborne = false;
    this.state.airTime = 0;
    this.state.gForceLat = 0;
    this.state.gForceLong = 0;
    this.state.activeWingAngle = 0;
    this.state.activeWingHeight = 0;
    this.state.backfireTimer = 0;
    this.state.damageFlash = 0;
    this.state.distFromRoad = surf.distToRoadCenter;
    this.state.currentBiome = surf.biome;
    this.state.absActive = false;
    this.state.tcsActive = false;
    this.state.revLimiterHit = false;

    this.shiftCooldown = 0;
    this.shiftCutTimer = 0;
    this.prevThrottle = 0;
    this.prevVelX = 0;
    this.prevVelZ = 0;
    this.smoothGForceLong = 0;
    this.smoothGForceLat = 0;
    this.suspensionBounce = 0;
    this.suspensionBounceVel = 0;
    this.waterTimer = 0;
    this.wasAirborne = false;
    this.prevGroundY = groundY;

    this.updateWheelLocalOffsets();
    this.syncWheelsFromGround(surf.surfaceType);
  }

  public applyRewindFrame(frame: RewindFrame): void {
    this.state.position.x = frame.position.x;
    this.state.position.y = frame.position.y;
    this.state.position.z = frame.position.z;

    this.state.velocity.x = frame.velocity.x;
    this.state.velocity.y = frame.velocity.y;
    this.state.velocity.z = frame.velocity.z;

    this.state.angularVelocity.x = frame.angularVelocity.x;
    this.state.angularVelocity.y = frame.angularVelocity.y;
    this.state.angularVelocity.z = frame.angularVelocity.z;

    this.state.heading = frame.heading;
    this.state.pitch = frame.pitch;
    this.state.roll = frame.roll;
    this.state.speedKmh = frame.speedKmh;
    this.state.rpm = frame.rpm;
    this.state.gear = frame.gear;
    this.state.steer = frame.steer;
    this.state.nitrous = frame.nitrous;
    this.state.turboPsi = frame.turboPsi;
    this.state.driftAngleDeg = frame.driftAngleDeg;
    this.state.isDrifting = Math.abs(frame.driftAngleDeg) > 12 && frame.speedKmh > 30;
    this.state.boost = 0;
    this.state.backfireTimer = 0;
    this.state.damageFlash = 0;

    this.prevVelX = frame.velocity.x;
    this.prevVelZ = frame.velocity.z;
    this.waterTimer = 0;

    const surf = queryWorldSurface(
      frame.position.x,
      frame.position.z,
      frame.position.y + 0.8
    );
    this.state.distFromRoad = surf.distToRoadCenter;
    this.state.currentBiome = surf.biome;
    this.state.airborne = frame.position.y - surf.groundY > 0.35;
    this.wasAirborne = this.state.airborne;
    this.prevGroundY = surf.groundY;

    const wheelSteerRad = -frame.steer * 0.45;
    for (let i = 0; i < 4; i++) {
      const w = this.state.wheels[i];
      w.spinAngle = frame.wheelSpinAngles[i];
      w.compression = frame.wheelCompressions[i];
      w.steerAngle = i < 2 ? wheelSteerRad : 0;
      w.skidIntensity = 0;
      w.slipAngle = 0;
      w.slipRatio = 0;
    }
    this.syncWheelsFromGround(surf.surfaceType);
  }

  public step(
    dt: number,
    input: ControlInput,
    traffic?: readonly TrafficCollider[],
    aiCars?: readonly AICarState[]
  ): PhysicsStepEvents {
    const events: PhysicsStepEvents = {
      shifted: null,
      backfired: false,
      collisionIntensity: 0,
      collisionPos: null,
      collisionNormal: null,
      landedImpact: 0,
    };

    const clampedDt = clamp(dt, 0, 0.05);
    if (clampedDt <= 1e-6) return events;

    const steps = Math.max(1, Math.ceil(clampedDt / SUBSTEP_TARGET));
    const h = clampedDt / steps;

    // Pass single-frame manual shift edge only on the first substep
    let pendingShiftUp = input.shiftUp;
    let pendingShiftDown = input.shiftDown;

    for (let s = 0; s < steps; s++) {
      this.stepSub(h, input, pendingShiftUp, pendingShiftDown, traffic, aiCars, events);
      pendingShiftUp = false;
      pendingShiftDown = false;
    }

    return events;
  }

  private stepSub(
    h: number,
    input: ControlInput,
    shiftUpPulse: boolean,
    shiftDownPulse: boolean,
    traffic: readonly TrafficCollider[] | undefined,
    aiCars: readonly AICarState[] | undefined,
    events: PhysicsStepEvents
  ): void {
    const st = this.state;
    const spec = this.spec;
    const tuning = this.tuning;

    const throttle = clamp(input.throttle, 0, 1);
    const brake = clamp(input.brake, 0, 1);
    const handbrake = clamp(input.handbrake, 0, 1);
    const steerInput = clamp(input.steer, -1, 1);

    st.throttle = throttle;
    st.brake = brake;
    st.handbrake = handbrake;
    st.steer = steerInput;

    // Decay transient visual timers
    st.backfireTimer = Math.max(0, st.backfireTimer - h);
    st.damageFlash = Math.max(0, st.damageFlash - h * 2.4);
    this.shiftCooldown = Math.max(0, this.shiftCooldown - h);
    this.shiftCutTimer = Math.max(0, this.shiftCutTimer - h);

    // Heading basis vectors (+Z forward, -X right)
    const fwdX = Math.sin(st.heading);
    const fwdZ = Math.cos(st.heading);
    const rightX = -Math.cos(st.heading);
    const rightZ = Math.sin(st.heading);

    // Local horizontal velocity decomposition
    let vLong = st.velocity.x * fwdX + st.velocity.z * fwdZ;
    let vLat = st.velocity.x * rightX + st.velocity.z * rightZ;
    let yawRate = st.angularVelocity.y;
    const horizSpeed = Math.hypot(vLong, vLat);
    const speedKmh = horizSpeed * 3.6;

    // -----------------------------------------------------------------------
    // 1. 4-Wheel World Surface Queries & Ground/Airborne Physics
    // -----------------------------------------------------------------------
    const centerSurf = queryWorldSurface(
      st.position.x,
      st.position.z,
      st.position.y + 0.65
    );
    st.distFromRoad = centerSurf.distToRoadCenter;
    st.currentBiome = centerSurf.biome;

    let avgWheelGroundY = 0;
    let wheelNormalX = 0;
    let wheelNormalY = 0;
    let wheelNormalZ = 0;
    let groundedWheels = 0;
    let maxRampBoost = centerSurf.rampBoost;

    for (let i = 0; i < 4; i++) {
      const w = st.wheels[i];
      // Transform localOffset (x = left, z = forward) to world XZ
      // Recall: local +X = -right, local +Z = +fwd
      const wx = st.position.x - rightX * w.localOffset.x + fwdX * w.localOffset.z;
      const wz = st.position.z - rightZ * w.localOffset.x + fwdZ * w.localOffset.z;
      const ws = queryWorldSurface(wx, wz, st.position.y + 0.7);

      w.surfaceType = ws.surfaceType;
      w.worldPosition.x = wx;
      w.worldPosition.z = wz;
      avgWheelGroundY += ws.groundY * 0.25;
      wheelNormalX += ws.normal.x * 0.25;
      wheelNormalY += ws.normal.y * 0.25;
      wheelNormalZ += ws.normal.z * 0.25;
      if (ws.rampBoost > maxRampBoost) maxRampBoost = ws.rampBoost;

      const wheelClearance = st.position.y - ws.groundY;
      w.grounded = wheelClearance <= 0.28;
      if (w.grounded) groundedWheels++;

      // Store contact patch height (clamped to tire bottom when airborne)
      w.worldPosition.y = w.grounded ? ws.groundY : st.position.y;
    }

    const nLen = Math.hypot(wheelNormalX, wheelNormalY, wheelNormalZ) || 1;
    const surfNX = wheelNormalX / nLen;
    const surfNY = wheelNormalY / nLen;
    const surfNZ = wheelNormalZ / nLen;

    // Blend center surface slightly stronger on stunt ramps so car rides parabolic curve cleanly
    const targetGroundY =
      centerSurf.surfaceType === 'ramp'
        ? lerp(avgWheelGroundY, centerSurf.groundY, 0.65)
        : lerp(avgWheelGroundY, centerSurf.groundY, 0.35);

    const clearance = st.position.y - targetGroundY;

    // Compute slope vertical velocity along surface tangent: vx*nx + vy*ny + vz*nz = 0
    const slopeVy =
      surfNY > 0.25
        ? -(st.velocity.x * surfNX + st.velocity.z * surfNZ) / surfNY
        : 0;

    // Detect Danger Sign ramp launch
    if (
      (centerSurf.surfaceType === 'ramp' || maxRampBoost > 0.08) &&
      clearance <= 0.45 &&
      vLong > 14
    ) {
      const rampLaunchVy = Math.min(
        26.5,
        Math.max(slopeVy * 0.78, 0) + maxRampBoost * (2.6 + vLong * 0.06)
      );
      if (rampLaunchVy > st.velocity.y) {
        st.velocity.y = lerp(st.velocity.y, rampLaunchVy, clamp(h * 26, 0, 1));
      }
    }

    // Grounded vs Airborne vertical integration
    const launchingOffRamp =
      maxRampBoost > 0.55 && st.velocity.y > 4.0 && st.position.y >= targetGroundY - 0.05;

    if (clearance > 0.24 || (st.velocity.y > 3.2 && clearance > 0.06) || launchingOffRamp) {
      st.airborne = true;
      st.airTime += h;
      st.velocity.y -= GRAVITY * h;
      st.position.y += st.velocity.y * h;

      // Catch touchdown immediately within the same substep if crossing ground
      if (st.position.y <= targetGroundY) {
        const impactVy = -st.velocity.y;
        st.position.y = targetGroundY;
        st.velocity.y = Math.max(slopeVy, 0);
        if (st.airTime > 0.16 && impactVy > 3.2) {
          const impact = clamp((impactVy - 2.5) / 16.5, 0.12, 1.0);
          if (impact > events.landedImpact) events.landedImpact = impact;
          this.suspensionBounceVel = Math.max(this.suspensionBounceVel, impact * 4.8);
          // Slight horizontal speed scrub on heavy jump landings
          const scrub = 1 - impact * 0.045;
          vLong *= scrub;
          vLat *= scrub;
        }
        st.airborne = false;
        st.airTime = 0;
      }
    } else {
      // Smoothly track road elevation & suspension settling
      if (this.wasAirborne && st.airTime > 0.16 && st.velocity.y < -3.2) {
        const impact = clamp((-st.velocity.y - 2.5) / 16.5, 0.12, 1.0);
        if (impact > events.landedImpact) events.landedImpact = impact;
        this.suspensionBounceVel = Math.max(this.suspensionBounceVel, impact * 4.8);
      }
      st.airborne = false;
      st.airTime = 0;

      // Follow slopes smoothly; if cresting a sharp hill at very high speed, allow natural mini-airtime!
      const groundDropRate = (targetGroundY - this.prevGroundY) / h;
      if (groundDropRate < -14 && horizSpeed > 42 && clearance > 0.08) {
        st.velocity.y = Math.max(slopeVy, -4);
        st.airborne = true;
      } else {
        st.position.y = lerp(st.position.y, targetGroundY, clamp(h * 34, 0, 1));
        if (st.position.y < targetGroundY - 0.06) {
          st.position.y = targetGroundY;
        }
        st.velocity.y = lerp(st.velocity.y, slopeVy, clamp(h * 18, 0, 1));
      }
    }

    this.wasAirborne = st.airborne;
    this.prevGroundY = targetGroundY;

    // Suspension bounce spring-damper (gives juicy visual landing squash!)
    const bounceStiff = 46 * tuning.suspensionStiffness;
    const bounceDamp = 9.5 * Math.sqrt(tuning.suspensionStiffness);
    const bounceAcc = -bounceStiff * this.suspensionBounce - bounceDamp * this.suspensionBounceVel;
    this.suspensionBounceVel += bounceAcc * h;
    this.suspensionBounce = clamp(this.suspensionBounce + this.suspensionBounceVel * h, -0.25, 0.55);

    const isGrounded = !st.airborne && groundedWheels > 0;

    // -----------------------------------------------------------------------
    // 2. Gearbox, Engine RPM, Torque, Turbo & Nitrous
    // -----------------------------------------------------------------------
    const wantReverse =
      tuning.transmission === 'auto' &&
      vLong < 1.6 &&
      brake > 0.25 &&
      throttle < 0.12 &&
      handbrake < 0.5;

    if (tuning.transmission === 'auto') {
      if (wantReverse) {
        if (st.gear !== -1) {
          st.gear = -1;
          this.shiftCooldown = 0.22;
        }
      } else if (st.gear === -1 && (throttle > 0.12 || vLong > 0.8)) {
        st.gear = 1;
        this.shiftCooldown = 0.22;
      } else if (st.gear === 0) {
        st.gear = 1;
      }
    } else {
      // Manual paddle shifting
      if (shiftUpPulse) {
        if (st.gear === -1) {
          st.gear = 1;
          events.shifted = 'up';
          this.shiftCutTimer = 0.08;
        } else if (st.gear < 7) {
          st.gear += 1;
          events.shifted = 'up';
          this.shiftCutTimer = 0.11;
          if (st.rpm > spec.redlineRpm * 0.78 && throttle > 0.5) {
            st.backfireTimer = 0.22;
            events.backfired = true;
          }
        }
      }
      if (shiftDownPulse) {
        if (st.gear > 1) {
          st.gear -= 1;
          events.shifted = 'down';
          this.shiftCutTimer = 0.07;
          if (speedKmh > 55) {
            st.backfireTimer = 0.26;
            events.backfired = true;
          }
        } else if (st.gear === 1 && speedKmh < 18) {
          st.gear = -1;
          events.shifted = 'down';
        }
      }
    }

    // Active drive pedal (in Reverse gear, brake pedal drives backward, throttle brakes!)
    const activeGas = st.gear === -1 ? (tuning.transmission === 'auto' ? brake : throttle) : throttle;
    const activeBrake = st.gear === -1 ? (tuning.transmission === 'auto' ? throttle : brake) : brake;

    const gearIdx = st.gear === -1 ? 0 : clamp(st.gear, 1, 7);
    const gearRatio = spec.gearRatios[gearIdx];
    const absGearRatio = Math.abs(gearRatio);

    // Wheel-driven RPM calculation
    const wheelAngVel = (st.gear === -1 ? -vLong : vLong) / spec.wheelRadius;
    const wheelDrivenRpm =
      Math.abs(wheelAngVel) * absGearRatio * spec.finalDrive * (60 / (Math.PI * 2));

    // Smooth clutch slip at launch + engine free-rev responsiveness
    const launchSlip = clamp(1 - Math.abs(vLong) / 14, 0, 1);
    const clutchTargetRpm =
      spec.idleRpm + activeGas * (spec.redlineRpm * 0.42) * launchSlip;
    const targetRpm = isGrounded
      ? Math.max(wheelDrivenRpm, clutchTargetRpm)
      : Math.max(
          spec.idleRpm,
          st.rpm + (activeGas > 0.1 ? activeGas * 9500 : -4200) * h
        );

    const rpmLerpRate = activeGas > 0.1 ? 14.5 : 8.5;
    st.rpm = lerp(st.rpm, clamp(targetRpm, spec.idleRpm, spec.maxRpm + 180), clamp(h * rpmLerpRate, 0, 1));

    // Automatic shifting logic
    if (tuning.transmission === 'auto' && this.shiftCooldown <= 0 && st.gear >= 1 && isGrounded) {
      const upThreshold =
        throttle > 0.85
          ? spec.redlineRpm * 0.945
          : lerp(spec.redlineRpm * 0.64, spec.redlineRpm * 0.92, throttle);
      const downThreshold =
        throttle > 0.8
          ? spec.redlineRpm * 0.56
          : spec.redlineRpm * 0.42;

      if (st.rpm >= upThreshold && st.gear < 7 && vLong > 6) {
        st.gear += 1;
        this.shiftCooldown = 0.20;
        this.shiftCutTimer = 0.075;
        events.shifted = 'up';
        if (throttle > 0.65) {
          st.backfireTimer = 0.22;
          events.backfired = true;
        }
      } else if (st.rpm <= downThreshold && st.gear > 1) {
        // Ensure downshift won't immediately slam rev limiter
        const lowerRatio = Math.abs(spec.gearRatios[st.gear - 1]);
        const predictedRpm = wheelDrivenRpm * (lowerRatio / absGearRatio);
        if (predictedRpm < spec.redlineRpm * 0.90) {
          st.gear -= 1;
          this.shiftCooldown = 0.20;
          this.shiftCutTimer = 0.05;
          events.shifted = 'down';
          if (speedKmh > 60) {
            st.backfireTimer = 0.26;
            events.backfired = true;
          }
        }
      }
    }

    // Rev limiter bounce
    st.revLimiterHit = st.rpm >= spec.maxRpm - 60 && activeGas > 0.2;
    let revCutFactor = 1.0;
    if (st.revLimiterHit) {
      this.revLimiterPhase += h * 15;
      if (Math.sin(this.revLimiterPhase * Math.PI * 2) > 0) {
        revCutFactor = 0.05;
        if (st.backfireTimer <= 0.02) {
          st.backfireTimer = 0.12;
          events.backfired = true;
        }
      }
      st.rpm = Math.min(st.rpm, spec.maxRpm);
    }

    // Turbo PSI spool & lift-off blow-off backfire
    if (spec.turboPsiMax > 0) {
      const rpmSpool = clamp((st.rpm - spec.idleRpm) / (spec.redlineRpm * 0.65), 0, 1);
      const targetPsi = activeGas * rpmSpool * spec.turboPsiMax;
      const psiRate = targetPsi > st.turboPsi ? 3.4 : 8.5;
      st.turboPsi = lerp(st.turboPsi, targetPsi, clamp(h * psiRate, 0, 1));

      if (
        this.prevThrottle > 0.7 &&
        throttle < 0.15 &&
        st.turboPsi > spec.turboPsiMax * 0.52 &&
        speedKmh > 65
      ) {
        st.backfireTimer = 0.24;
        events.backfired = true;
      }
    } else {
      st.turboPsi = 0;
      // High-rev NA exhaust overrun pop on sharp lift-off
      if (
        this.prevThrottle > 0.8 &&
        throttle < 0.1 &&
        st.rpm > spec.redlineRpm * 0.72 &&
        speedKmh > 75 &&
        st.backfireTimer <= 0.01
      ) {
        st.backfireTimer = 0.18;
        events.backfired = true;
      }
    }
    this.prevThrottle = throttle;

    // Nitrous Oxide boost & dynamic recharge
    const nitroPressed = input.nitro && st.gear >= 1 && st.nitrous > 1.2 && activeBrake < 0.35;
    if (nitroPressed) {
      st.boost = lerp(st.boost, 1.0, clamp(h * 14, 0, 1));
      st.nitrous = Math.max(0, st.nitrous - 21.5 * h);
      if (st.nitrous <= 0.5) st.boost = 0;
    } else {
      st.boost = lerp(st.boost, 0.0, clamp(h * 10, 0, 1));
      // Recharge via drifting, high speed, jumps, and subtle baseline regen
      let regenRate = 1.6;
      if (st.isDrifting) {
        regenRate += clamp(Math.abs(st.driftAngleDeg) / 35, 0.4, 1.5) * 12.0;
      }
      if (speedKmh > 175) {
        regenRate += clamp((speedKmh - 175) / 140, 0, 1) * 5.2;
      }
      if (st.airborne) {
        regenRate += 11.0;
      }
      st.nitrous = Math.min(100, st.nitrous + regenRate * h);
    }

    // Active Aero Rear Wing & Airbrake
    if (spec.hasActiveAero) {
      const deployTarget =
        speedKmh > 95 || (activeBrake > 0.45 && speedKmh > 75)
          ? clamp((speedKmh - 85) / 65, 0.35, 1.0)
          : 0;
      st.activeWingHeight = lerp(st.activeWingHeight, deployTarget, clamp(h * 5.5, 0, 1));

      const isAirbraking = activeBrake > 0.42 && speedKmh > 80 && st.gear >= 1;
      const wingAngleTarget = isAirbraking
        ? 0.52
        : st.activeWingHeight > 0.1
          ? 0.09 * tuning.aeroDownforce
          : 0;
      st.activeWingAngle = lerp(st.activeWingAngle, wingAngleTarget, clamp(h * 11, 0, 1));
    } else {
      st.activeWingHeight = 0;
      st.activeWingAngle = 0;
    }

    // -----------------------------------------------------------------------
    // 3. Driving Forces, Pacejka Lateral Tires & Forza Horizon Drift Magic
    // -----------------------------------------------------------------------
    const surfaceGrip = surfaceGripMultiplier(centerSurf.surfaceType);
    const surfaceDrag = surfaceDragMultiplier(centerSurf.surfaceType);
    const wetGrip = 1.0 - this.wetness * 0.16;

    // Tire compound profile (preserves neutral straight-line stability while giving distinct corner/drift feel!)
    let compGripFront = 1.0;
    let compGripRear = 1.0;
    let compDriveGrip = 1.0;
    let pacB = 6.8;
    let pacC = 1.32;
    let pacE = -0.55;
    if (tuning.tireCompound === 'grip') {
      compGripFront = 1.18;
      compGripRear = 1.22;
      compDriveGrip = 1.15;
      pacB = 8.4;
      pacC = 1.38;
      pacE = -0.25;
    } else if (tuning.tireCompound === 'drift') {
      compGripFront = 1.02;
      compGripRear = 0.96;
      compDriveGrip = 1.02;
      pacB = 5.8;
      pacC = 1.24;
      pacE = -0.82;
    }

    // Signed drift angle: positive = drifting LEFT (nose CCW of velocity), negative = drifting RIGHT
    const driftAngleRad =
      horizSpeed > 3.5 && vLong > -2.0
        ? Math.atan2(vLat, Math.max(Math.abs(vLong), 2.5))
        : 0;
    const absDriftDeg = Math.abs(driftAngleRad) * RAD_TO_DEG;

    // Speed-sensitive steering lock (delta > 0 means steering RIGHT, wheel.steerAngle = -delta)
    const speedFactor = 1 / (1 + Math.pow(horizSpeed / 22.0, 1.38));
    let maxSteerRad = lerp(0.075, 0.60, speedFactor);

    // Expand steering angle lock when counter-steering a deep drift (Formula Drift angle kit!)
    const isCounterSteerInput =
      Math.abs(driftAngleRad) > 0.14 &&
      Math.sign(steerInput) !== 0 &&
      Math.sign(steerInput) === Math.sign(driftAngleRad);
    if (isCounterSteerInput) {
      maxSteerRad = Math.max(maxSteerRad, 0.76);
    }

    // Forza Horizon subtle Drift Counter-Steer Assist:
    // Never fights turn-in below 26 deg; smoothly helps catch & hold 26..48 deg angles!
    let deltaRight = steerInput * maxSteerRad;
    if (tuning.driftAssist > 0.01 && absDriftDeg > 14 && speedKmh > 25 && vLong > 3) {
      // Counter-steering a LEFT drift (+driftAngleRad) requires steering RIGHT (+deltaRight)
      const idealCounterSteer = clamp(driftAngleRad * 0.72, -0.62, 0.62);
      const isTurningIntoDrift =
        Math.sign(steerInput) !== 0 && Math.sign(steerInput) !== Math.sign(driftAngleRad);

      let assistBlend = 0;
      if (Math.abs(steerInput) < 0.15) {
        // Hands off steering mid-drift: smoothly catch and stabilize the slide
        assistBlend = tuning.driftAssist * clamp((absDriftDeg - 14) / 22, 0, 1) * 0.78;
      } else if (isCounterSteerInput) {
        // Player actively counter-steering: gently harmonize toward smooth drift hold
        assistBlend = tuning.driftAssist * clamp((absDriftDeg - 16) / 24, 0, 1) * 0.40;
      } else if (isTurningIntoDrift && absDriftDeg > 34) {
        // Player holding turn-in past 34 deg: softly cap angle near 48 deg instead of spinning out
        assistBlend = tuning.driftAssist * clamp((absDriftDeg - 34) / 20, 0, 1) * 0.62;
      }
      if (assistBlend > 0) {
        deltaRight = lerp(deltaRight, idealCounterSteer, clamp(assistBlend, 0, 0.78));
      }
    }

    // Front wheel Three.js Y-rotation (<0 right, >0 left)
    const visualWheelSteer = -deltaRight;

    // Aerodynamic downforce & air resistance
    const airbrakeDragBonus = st.activeWingAngle > 0.25 ? 0.55 : 0;
    const downforceN =
      0.5 *
      1.225 *
      spec.downforceCoeff *
      tuning.aeroDownforce *
      horizSpeed *
      horizSpeed *
      1.55;

    // Calibrated aerodynamic drag so every car reaches ~99% of spec.maxSpeedKmh naturally!
    const topSpeedMs = spec.maxSpeedKmh / 3.6;
    const peakPowerWatts = spec.powerHp * 745.7;
    const calibratedDragK =
      (peakPowerWatts * 0.62) / Math.max(1, topSpeedMs * topSpeedMs * topSpeedMs);
    const effectiveDragK =
      calibratedDragK * (1 + airbrakeDragBonus) * (0.96 + 0.04 * tuning.aeroDownforce);

    const fAeroDrag = effectiveDragK * horizSpeed * horizSpeed;
    const fRolling = spec.massKg * 0.10 * surfaceDrag * clamp(horizSpeed / 3, 0, 1);

    let fLongTotal = 0;
    let fLatTotal = 0;
    let yawTorque = 0;
    let frontSlipAngle = 0;
    let rearSlipAngle = 0;
    let rearSlipRatio = 0;
    let frontSlipRatio = 0;
    st.absActive = false;
    st.tcsActive = false;

    if (isGrounded) {
      // Weight distribution + dynamic load transfer
      const baseFrontBias =
        spec.id === 'gt3rs_992' ? 0.43 : spec.drivetrain === 'AWD' ? 0.52 : 0.49;
      const totalNormalN = spec.massKg * 9.81 + downforceN;
      const longTransfer = clamp(
        (this.smoothGForceLong * spec.cgHeight) / spec.wheelbase,
        -0.18,
        0.18
      );
      const frontWeightN = totalNormalN * clamp(baseFrontBias - longTransfer, 0.28, 0.72);
      const rearWeightN = totalNormalN - frontWeightN;

      // Engine force from authentic power/torque curve + gear ratio
      const rpmNorm = clamp(
        (st.rpm - spec.idleRpm) / Math.max(1, spec.redlineRpm - spec.idleRpm),
        0,
        1.05
      );
      const torqueMul = engineTorqueCurve(spec.engineType, rpmNorm);
      const turboMul =
        spec.turboPsiMax > 0
          ? 0.82 + 0.24 * (st.turboPsi / spec.turboPsiMax)
          : 1.0;

      // Wheel drive force: explosive 1st-3rd gear arcade-simcade launch punch transitioning smoothly to peak HP pull!
      const shiftFactor = this.shiftCutTimer > 0 ? 0.52 : 1.0;
      const gearLaunchBoost =
        st.gear === 1
          ? 1.13
          : st.gear === 2
            ? 1.12
            : st.gear === 3
              ? 1.10
              : st.gear === 4
                ? 1.04
                : 1.0;
      const rawGearForce =
        ((spec.torqueNm * torqueMul * turboMul * absGearRatio * spec.finalDrive * 0.92) /
          spec.wheelRadius) *
        gearLaunchBoost;
      const lowEndPowerMul = lerp(1.22, 1.15, clamp((Math.abs(vLong) - 25) / 30, 0, 1));
      const highSpeedPowerForce =
        (peakPowerWatts * lowEndPowerMul * (0.58 + 0.45 * torqueMul)) /
        Math.max(11.2, Math.abs(vLong));
      // Blend explosive torque launch at low speed with true horsepower curve at high speed so 5th–7th gears reach exact spec maxSpeedKmh
      const highSpeedBlend = clamp((Math.abs(vLong) - 22) / 30, 0, 1);
      const combinedForce = lerp(
        Math.min(rawGearForce, highSpeedPowerForce * 1.18),
        Math.max(rawGearForce, highSpeedPowerForce * 0.98),
        highSpeedBlend
      );
      let driveForce =
        combinedForce *
        activeGas *
        revCutFactor *
        shiftFactor;

      // Reverse speed cap (~65 km/h)
      if (st.gear === -1) {
        driveForce = -driveForce * 0.58 * clamp((19 + vLong) / 6, 0, 1);
      } else {
        // Soft natural top-speed governor (extended by +15% during Nitrous!)
        const maxAllowedMs = topSpeedMs * (1 + st.boost * 0.16 * tuning.nitroPower);
        if (vLong > maxAllowedMs * 0.97) {
          const trim = clamp((maxAllowedMs - vLong) / (maxAllowedMs * 0.04), 0, 1);
          driveForce *= trim;
        }
      }

      // Nitrous Oxide direct rocket thrust
      const nitroThrust =
        st.boost > 0.01
          ? spec.massKg * 9.8 * st.boost * tuning.nitroPower * (0.72 + 0.28 * clamp(1 - vLong / 115, 0.35, 1))
          : 0;

      // Braking force with simulated ABS modulation
      const maxBrakeDecel = 1.48 * 9.81 * surfaceGrip * wetGrip;
      let brakeForceMag = activeBrake * spec.massKg * maxBrakeDecel;
      if (activeBrake > 0.65 && horizSpeed > 10) {
        st.absActive = true;
      }

      // Handbrake longitudinal drag (locks rear tires cleanly to initiate drifts!)
      const handbrakeDrag = handbrake * spec.massKg * 7.8 * surfaceGrip;

      // Drivetrain torque split & traction circle (AWD vs RWD!)
      const isAWD = spec.drivetrain === 'AWD';
      const frontDriveFrac = isAWD ? 0.38 : 0.0;
      const rearDriveFrac = isAWD ? 0.62 : 1.0;

      const muFront = spec.gripFront * compGripFront * surfaceGrip * wetGrip;
      const muRearBase = spec.gripRear * compGripRear * surfaceGrip * wetGrip;

      const straightLaunchHook = absDriftDeg < 9 && handbrake < 0.1 ? 1.05 : 1.0;
      const maxFrontTraction =
        frontWeightN * spec.gripFront * compDriveGrip * surfaceGrip * wetGrip * 1.08 * straightLaunchHook;
      const maxRearTraction =
        rearWeightN * Math.max(spec.gripRear, 1.18) * compDriveGrip * surfaceGrip * wetGrip * 1.14 * straightLaunchHook;

      const fDriveFront = driveForce * frontDriveFrac;
      const fDriveRear = driveForce * rearDriveFrac;

      // Longitudinal slip ratios (feeds wheel spin visuals, TCS & RWD power oversteer!)
      const rearDemandRatio = Math.abs(fDriveRear) / Math.max(1, maxRearTraction);
      const frontDemandRatio = Math.abs(fDriveFront) / Math.max(1, maxFrontTraction);

      // Gentle TCS on grip compound or AWD high-speed acceleration, looser on drift/RWD!
      let tcsClamp = 1.0;
      if (
        rearDemandRatio > 1.05 &&
        handbrake < 0.1 &&
        tuning.tireCompound === 'grip' &&
        absDriftDeg < 10
      ) {
        st.tcsActive = true;
        tcsClamp = 0.88;
      }

      const clampedDriveFront = clamp(fDriveFront, -maxFrontTraction, maxFrontTraction);
      const clampedDriveRear = clamp(
        fDriveRear * tcsClamp,
        -maxRearTraction * 1.08,
        maxRearTraction * 1.08
      );

      rearSlipRatio = clamp(
        (rearDemandRatio - 0.72) * 1.25 + handbrake * 0.95,
        0,
        1.2
      );
      frontSlipRatio = clamp(
        (frontDemandRatio - 0.80) * 1.1 + (st.absActive ? 0.32 : 0),
        0,
        1.0
      );

      // Apply longitudinal forces (drive + nitro - brakes - drag - gravity slope)
      const signVLong = vLong >= 0 ? 1 : -1;
      const appliedBrake =
        Math.abs(vLong) > 0.25 ? -signVLong * (brakeForceMag + handbrakeDrag) : 0;

      // Gravity pull along road incline (climbing Hakone feels authentically steep!)
      const slopeLongAccel = -GRAVITY * (surfNX * fwdX + surfNZ * fwdZ) * 0.52;
      const slopeLatAccel = -GRAVITY * (surfNX * rightX + surfNZ * rightZ) * 0.48;

      // Subtle Horizon Drift Momentum Assist: keeps uphill Hakone drifts flowing under throttle!
      const driftMomentumPush =
        absDriftDeg > 14 && activeGas > 0.45 && st.gear >= 1 && handbrake < 0.2
          ? spec.massKg * 2.2 * activeGas * clamp(absDriftDeg / 40, 0, 1) * (0.4 + 0.6 * tuning.driftAssist)
          : 0;

      fLongTotal =
        clampedDriveFront +
        clampedDriveRear +
        nitroThrust +
        driftMomentumPush +
        appliedBrake -
        signVLong * (fAeroDrag + fRolling) +
        spec.massKg * slopeLongAccel;

      // ---------------------------------------------------------------------
      // Lateral Pacejka Tire Forces (2-Axle Bicycle Model with Friction Ellipse)
      // ---------------------------------------------------------------------
      const a = spec.wheelbase * 0.5;
      const b = spec.wheelbase * 0.5;

      // Axle lateral velocities along +right (verified: front rot = -a*yawRate, rear rot = +b*yawRate)
      const vLatFront = vLat - a * yawRate;
      const vLatRear = vLat + b * yawRate;

      // Prevent low-speed slip-angle division explosion
      const vLongSafe = Math.max(Math.abs(vLong), 2.4);
      const forwardSign = vLong >= -0.2 ? 1 : -1;

      // Front slip angle (positive = tire sliding toward its RIGHT -> force pushes LEFT)
      // When steering RIGHT (deltaRight > 0) while moving forward, wheel velocity relative to wheel heading is LEFT (-deltaRight)
      frontSlipAngle =
        Math.atan2(vLatFront, vLongSafe) - deltaRight * forwardSign;
      rearSlipAngle = Math.atan2(vLatRear, vLongSafe);

      // Rear lateral grip reduction: laser-stable when driving straight (steer ≈ 0, low slip),
      // breaks loose cleanly on demand when cornering + throttle, handbraking, or drifting!
      const provokeFactor = clamp(
        Math.max(
          Math.abs(steerInput) * 1.4,
          handbrake * 2.0,
          (absDriftDeg - 6) / 14
        ),
        0,
        1
      );

      let rearLatGripScale = 1.0;
      if (handbrake > 0.05) {
        rearLatGripScale *= lerp(1.0, 0.18, handbrake);
      }

      const driftSlideActive = absDriftDeg > 8 && speedKmh > 30 && vLong > 3;
      if (!isAWD && activeGas > 0.35 && speedKmh > 24 && provokeFactor > 0.05) {
        // Playful RWD throttle-induced oversteer & drift angle maintenance
        const oversteerLoad = clamp((rearDemandRatio - 0.35) * activeGas, 0, 1.0);
        const compoundLoose =
          tuning.tireCompound === 'drift'
            ? 0.46
            : tuning.tireCompound === 'sport'
              ? 0.30
              : 0.14;
        const slideBonus = driftSlideActive ? 0.20 * activeGas : 0;
        const drop = (oversteerLoad * compoundLoose + slideBonus) * provokeFactor;
        rearLatGripScale *= clamp(1 - drop, 0.38, 1.0);
      } else if (isAWD && activeGas > 0.55 && driftSlideActive) {
        // 4-wheel power slide pull on AWD when provoked into a drift
        const awdSlideLoose = tuning.tireCompound === 'drift' ? 0.36 : 0.22;
        rearLatGripScale *= clamp(1 - awdSlideLoose * activeGas, 0.54, 1.0);
      }

      // Compute Pacejka lateral forces along +right (resisting slipAngle)
      // Guarantee positive static margin (rear >= front cornering stiffness) on straightaways so high-speed driving never fishtails!
      const maxLatFront = frontWeightN * muFront * 1.16;
      const straightRearFloor = lerp(maxLatFront * 1.06, 0, provokeFactor);
      const maxLatRear = Math.max(
        rearWeightN * muRearBase * 1.18 * rearLatGripScale,
        straightRearFloor
      );

      const lowSpeedBlend = clamp(horizSpeed / 2.2, 0, 1);
      const fLatFront =
        -maxLatFront *
        pacejkaNormalized(frontSlipAngle, pacB * 1.02, pacC, pacE) *
        lowSpeedBlend;
      const fLatRear =
        -maxLatRear *
        pacejkaNormalized(rearSlipAngle, pacB * (1.06 - 0.14 * provokeFactor), pacC, pacE) *
        lowSpeedBlend;

      // Extra crisp low-speed kinematic turning when crawling (< 18 km/h) so parking/tight U-turns feel effortless
      if (horizSpeed < 5.5 && Math.abs(vLong) > 0.15) {
        const kinematicYaw = -(vLong / spec.wheelbase) * Math.tan(deltaRight);
        const blend = clamp(1 - horizSpeed / 5.5, 0, 1);
        yawRate = lerp(yawRate, kinematicYaw, clamp(h * 12 * blend, 0, 1));
      }

      // Total lateral force & yaw torque (recall: +fLatFront turns RIGHT -> -a*fLatFront; +fLatRear turns LEFT -> +b*fLatRear)
      fLatTotal = fLatFront * Math.cos(deltaRight) + fLatRear + spec.massKg * slopeLatAccel;
      yawTorque = -a * fLatFront * Math.cos(deltaRight) + b * fLatRear;

      // Crisp handbrake drift kick-out & RWD throttle-steered drift authority
      const yawInertia =
        spec.massKg * (spec.length * spec.length + spec.width * spec.width) * 0.115;

      if (handbrake > 0.2 && Math.abs(steerInput) > 0.1 && speedKmh > 25 && absDriftDeg < 44) {
        // Immediate crisp tail whip when tapping Space + A/D (tapers smoothly past 30 deg!)
        const angleTaper = clamp(1 - absDriftDeg / 46, 0.15, 1);
        yawTorque +=
          -steerInput * yawInertia * 5.6 * handbrake * clamp(speedKmh / 90, 0.45, 1.2) * angleTaper;
      }

      if (
        !isAWD &&
        activeGas > 0.55 &&
        Math.abs(steerInput) > 0.2 &&
        speedKmh > 35 &&
        absDriftDeg < 38
      ) {
        // Throttle-steered RWD tail rotation (stronger on drift tires, gentle on grip tires)
        const rwdKick =
          tuning.tireCompound === 'drift'
            ? 2.2
            : tuning.tireCompound === 'sport'
              ? 1.15
              : 0.25;
        yawTorque += -steerInput * yawInertia * rwdKick * activeGas * (1 - absDriftDeg / 42);
      }

      // Natural chassis yaw damping (agile in hairpins, razor-steady at 350+ km/h!)
      const highSpeedStability = 0.65 + 1.15 * clamp(speedKmh / 240, 0, 1);
      const baseYawDamp = (0.9 + 0.7 * spec.driftStability) * highSpeedStability * yawInertia;
      yawTorque -= yawRate * baseYawDamp;

      // Forza Horizon Drift Yaw Stabilization (locks smoothly into heroic 24..48 deg slides without spinning out!)
      if (absDriftDeg > 16 && speedKmh > 25 && vLong > 2) {
        const assistStrength = 0.30 + 0.70 * tuning.driftAssist;
        const driftSign = Math.sign(driftAngleRad); // +1 = nose left of vel, -1 = nose right of vel

        // Smooth angular damping when deepening past 24 deg
        const deepeningDrift = Math.sign(yawRate) === driftSign;
        if (deepeningDrift && absDriftDeg > 24) {
          const excess = clamp((absDriftDeg - 24) / 20, 0, 1.8);
          yawTorque -= yawRate * yawInertia * 5.6 * excess * assistStrength;
        }
        // Progressive soft restoring torque past 36 deg so the car locks into an epic ~42..50 deg slide instead of looping 180!
        if (absDriftDeg > 36) {
          const overAngle = (absDriftDeg - 36) * DEG_TO_RAD;
          yawTorque -= driftSign * overAngle * yawInertia * 16.0 * assistStrength;
        }
      }

      // Integrate horizontal velocities & yaw rate
      const aLong = fLongTotal / spec.massKg;
      const aLat = fLatTotal / spec.massKg;

      vLong += aLong * h;
      vLat += aLat * h;
      yawRate += (yawTorque / yawInertia) * h;

      // Damp micro-creep to clean dead-stop when parked
      if (
        horizSpeed < 0.35 &&
        activeGas < 0.05 &&
        (activeBrake > 0.1 || handbrake > 0.1 || Math.abs(slopeLongAccel) < 1.2)
      ) {
        const stopDamp = Math.exp(-14 * h);
        vLong *= stopDamp;
        vLat *= stopDamp;
        yawRate *= stopDamp;
      }

      // Clamp extreme yaw rate for rock-solid numerical stability
      yawRate = clamp(yawRate, -3.8, 3.8);
    } else {
      // Airborne: preserve horizontal momentum with gentle air drag & damped yaw
      const airDamp = Math.exp(-0.08 * h);
      vLong *= airDamp;
      vLat *= airDamp;
      yawRate *= Math.exp(-2.8 * h);
    }

    // Integrate inertial world-space XZ velocity using the frame where tire forces acted
    // (preserves true momentum & Coriolis inertia when the chassis yaws into a drift!)
    st.velocity.x = vLong * fwdX + vLat * rightX;
    st.velocity.z = vLong * fwdZ + vLat * rightZ;

    st.heading = wrapAngle(st.heading + yawRate * h);
    const newFwdX = Math.sin(st.heading);
    const newFwdZ = Math.cos(st.heading);
    const newRightX = -Math.cos(st.heading);
    const newRightZ = Math.sin(st.heading);

    st.angularVelocity.y = yawRate;

    // Integrate horizontal position
    st.position.x += st.velocity.x * h;
    st.position.z += st.velocity.z * h;

    // -----------------------------------------------------------------------
    // 4. Guardrails, World Boundaries, Water Recovery & Vehicle Collisions
    // -----------------------------------------------------------------------
    this.resolveGuardrailsAndBounds(events);
    if (traffic && traffic.length > 0) {
      this.resolveEntityCollisions(traffic, events);
    }
    if (aiCars && aiCars.length > 0) {
      this.resolveAICollisions(aiCars, events);
    }

    // Water recovery so player never gets trapped in Tokyo Bay
    if (centerSurf.surfaceType === 'water' && st.position.y <= WATER_LEVEL + 0.45) {
      this.waterTimer += h;
      st.velocity.x *= Math.exp(-5.0 * h);
      st.velocity.z *= Math.exp(-5.0 * h);
      if (this.waterTimer > 0.65) {
        const proj = projectOntoMainLoop(st.position.x, st.position.z);
        this.resetTo(
          proj.sample.pos,
          headingFromVector(proj.sample.tangent.x, proj.sample.tangent.z)
        );
        st.damageFlash = 0.7;
        return;
      }
    } else {
      this.waterTimer = 0;
    }

    // -----------------------------------------------------------------------
    // 5. G-Forces, Pitch, Roll, Drift State & Per-Wheel Telemetry
    // -----------------------------------------------------------------------
    const finalVLong = st.velocity.x * newFwdX + st.velocity.z * newFwdZ;
    const finalVLat = st.velocity.x * newRightX + st.velocity.z * newRightZ;
    const finalSpeed = Math.hypot(finalVLong, finalVLat);
    st.speedKmh = finalSpeed * 3.6;

    // True inertial world acceleration projected onto car axes (exact longitudinal & centripetal G-forces!)
    const axWorld = (st.velocity.x - this.prevVelX) / h;
    const azWorld = (st.velocity.z - this.prevVelZ) / h;
    this.prevVelX = st.velocity.x;
    this.prevVelZ = st.velocity.z;

    const rawGLong = clamp((axWorld * newFwdX + azWorld * newFwdZ) / 9.81, -3.2, 3.2);
    const rawGLat = clamp((axWorld * newRightX + azWorld * newRightZ) / 9.81, -3.5, 3.5);

    this.smoothGForceLong = lerp(this.smoothGForceLong, rawGLong, clamp(h * 11, 0, 1));
    this.smoothGForceLat = lerp(this.smoothGForceLat, rawGLat, clamp(h * 11, 0, 1));
    st.gForceLong = this.smoothGForceLong;
    st.gForceLat = this.smoothGForceLat;

    // Chassis Pitch & Roll (Three.js 'YXZ': pitch < 0 = nose UP, roll > 0 = lean RIGHT)
    const stiffInv = 1 / clamp(tuning.suspensionStiffness, 0.6, 1.5);
    let targetPitch: number;
    let targetRoll: number;

    if (st.airborne) {
      // Arc gracefully along trajectory while airborne
      targetPitch = clamp(-Math.atan2(st.velocity.y, Math.max(finalSpeed, 12)) * 0.72, -0.45, 0.42);
      targetRoll = st.roll * Math.exp(-1.5 * h);
    } else {
      const roadPitch = Math.asin(clamp(surfNX * newFwdX + surfNZ * newFwdZ, -0.52, 0.52));
      const roadRoll = Math.asin(clamp(surfNX * newRightX + surfNZ * newRightZ, -0.42, 0.42));

      // Acceleration squats rear (pitch < 0); braking dives nose (pitch > 0)
      const dynamicPitch = clamp(-this.smoothGForceLong * 0.036 * stiffInv, -0.095, 0.11);
      // Turning RIGHT (gForceLat > 0) leans body LEFT (roll < 0)
      const dynamicRoll = clamp(-this.smoothGForceLat * 0.058 * stiffInv, -0.14, 0.14);

      targetPitch = roadPitch + dynamicPitch;
      targetRoll = roadRoll + dynamicRoll;
    }

    const bodyTrackRate = st.airborne ? 4.5 : 13.5;
    st.pitch = lerp(st.pitch, targetPitch, clamp(h * bodyTrackRate, 0, 1));
    st.roll = lerp(st.roll, targetRoll, clamp(h * bodyTrackRate, 0, 1));

    // Drift state & live drift scoring rate
    const updatedDriftRad =
      finalSpeed > 4.0 && finalVLong > -1.5
        ? Math.atan2(finalVLat, Math.max(Math.abs(finalVLong), 2.5))
        : 0;
    st.driftAngleDeg = clamp(updatedDriftRad * RAD_TO_DEG, -85, 85);
    const absDrift = Math.abs(st.driftAngleDeg);
    st.isDrifting = isGrounded && absDrift >= 12 && st.speedKmh >= 34;
    st.driftScoreRate = st.isDrifting
      ? Math.round(
          clamp(absDrift / 38, 0.3, 1.8) *
            clamp(st.speedKmh / 95, 0.4, 2.2) *
            1650
        )
      : 0;

    // Update 4 WheelStates (spin, steer, compression, brake glow, skid intensity, world contact pos)
    const baseCompression = clamp(
      0.46 - tuning.rideHeightOffset * 2.4 + this.suspensionBounce,
      0.08,
      0.95
    );
    const wheelRollDelta = (finalVLong / spec.wheelRadius) * h;

    for (let i = 0; i < 4; i++) {
      const w = st.wheels[i];
      const isFront = i < 2;
      const isLeft = i === 0 || i === 2;

      // Wheel steer angle (front wheels only)
      w.steerAngle = isFront ? visualWheelSteer : 0;

      // Wheel spin angle (rear locks under handbrake, spins faster under power wheelspin!)
      if (!isFront && handbrake > 0.5 && isGrounded) {
        // Locked rear tires during handbrake slide
        w.spinAngle += wheelRollDelta * 0.08;
      } else if (!isFront && rearSlipRatio > 0.25 && activeGas > 0.3) {
        w.spinAngle += wheelRollDelta * (1 + rearSlipRatio * 0.45);
      } else {
        w.spinAngle += wheelRollDelta;
      }

      // Per-wheel slip telemetry
      w.slipAngle = isFront ? frontSlipAngle : rearSlipAngle;
      w.slipRatio = isFront ? frontSlipRatio : rearSlipRatio;

      // Per-wheel suspension compression from weight transfer + bounce
      const pitchComp = (isFront ? -1 : 1) * this.smoothGForceLong * 0.14 * stiffInv;
      const rollComp = (isLeft ? 1 : -1) * this.smoothGForceLat * 0.16 * stiffInv;
      const targetComp = st.airborne
        ? 0.06
        : clamp(baseCompression + pitchComp + rollComp, 0.05, 0.98);
      w.compression = lerp(w.compression, targetComp, clamp(h * 18, 0, 1));

      // Carbon-ceramic brake rotor glow
      const brakingHeat =
        activeBrake > 0.25 && st.speedKmh > 45
          ? activeBrake * clamp((st.speedKmh - 35) / 170, 0.2, 1.0) * (isFront ? 1.4 : 0.95)
          : 0;
      if (brakingHeat > 0) {
        w.brakeGlow = clamp(w.brakeGlow + brakingHeat * 1.15 * h, 0, 1);
      } else {
        const coolRate = 0.22 + clamp(st.speedKmh / 300, 0, 0.32);
        w.brakeGlow = Math.max(0, w.brakeGlow - coolRate * h);
      }

      // Tire smoke & skidmark intensity (0..1)
      if (!w.grounded || st.airborne) {
        w.skidIntensity = 0;
      } else {
        const latSkid = clamp((Math.abs(w.slipAngle) - 0.14) / 0.38, 0, 1);
        const longSkid = clamp((w.slipRatio - 0.22) / 0.65, 0, 1);
        const driftBoost = !isFront && st.isDrifting ? clamp(absDrift / 32, 0.25, 1.0) : 0;
        const speedGate = clamp((st.speedKmh - 12) / 28, 0, 1);
        const rawSkid = Math.max(latSkid * 0.85, longSkid, driftBoost) * speedGate;
        w.skidIntensity = lerp(w.skidIntensity, clamp(rawSkid, 0, 1), clamp(h * 18, 0, 1));
      }

      // Refresh exact world contact position after position integration
      const wx = st.position.x - newRightX * w.localOffset.x + newFwdX * w.localOffset.z;
      const wz = st.position.z - newRightZ * w.localOffset.x + newFwdZ * w.localOffset.z;
      w.worldPosition.x = wx;
      w.worldPosition.z = wz;
      if (!w.grounded || st.airborne) {
        w.worldPosition.y = st.position.y;
      }
    }
  }

  private resolveGuardrailsAndBounds(events: PhysicsStepEvents): void {
    const st = this.state;
    const surf = queryWorldSurface(st.position.x, st.position.z, st.position.y + 0.65);

    // 1. Road Guardrail (Wangan Suspension Bridge & Hakone Mountain Cliffs)
    if (Number.isFinite(surf.guardrailLimit)) {
      const halfCarW = this.spec.width * 0.46;
      const effLimit = Math.max(2.5, surf.guardrailLimit - halfCarW);
      const absOff = Math.abs(surf.signedLateralOffset);

      if (absOff > effLimit && (!st.airborne || surf.isBridge)) {
        const sideSign = Math.sign(surf.signedLateralOffset) || 1;
        const pen = absOff - effLimit;

        // Normal pointing back inward toward road center
        const nx = -sideSign * surf.roadRight.x;
        const nz = -sideSign * surf.roadRight.z;

        st.position.x += nx * pen;
        st.position.z += nz * pen;

        const vn = st.velocity.x * nx + st.velocity.z * nz;
        if (vn < 0) {
          const impactSpeed = -vn;
          const restitution = 0.34;
          st.velocity.x -= (1 + restitution) * vn * nx;
          st.velocity.z -= (1 + restitution) * vn * nz;

          // Smooth guardrail slide friction (preserves momentum so scraping feels heroic!)
          st.velocity.x *= 0.965;
          st.velocity.z *= 0.965;
          st.angularVelocity.y *= 0.65;

          // Gently nudge nose back along road tangent to prevent perpendicular wedging
          const roadHeading = headingFromVector(surf.roadTangent.x, surf.roadTangent.z);
          const fwdDot =
            Math.sin(st.heading) * surf.roadTangent.x +
            Math.cos(st.heading) * surf.roadTangent.z;
          const targetH = fwdDot >= 0 ? roadHeading : wrapAngle(roadHeading + Math.PI);
          const hDiff = wrapAngle(targetH - st.heading);
          st.heading = wrapAngle(st.heading + clamp(hDiff, -0.18, 0.18) * 0.28);

          const intensity = clamp(impactSpeed / 22, 0.15, 1.0);
          if (intensity > events.collisionIntensity) {
            events.collisionIntensity = intensity;
            events.collisionPos = {
              x: st.position.x - nx * halfCarW,
              y: st.position.y + 0.55,
              z: st.position.z - nz * halfCarW,
            };
            events.collisionNormal = { x: nx, y: 0.12, z: nz };
          }
          if (impactSpeed > 4.5) {
            st.damageFlash = Math.max(st.damageFlash, clamp(intensity * 0.8, 0.2, 0.85));
          }
        }
      }
    }

    // 2. Outer World Soft Boundary
    const worldLimit = WORLD_HALF_SIZE - 55;
    if (Math.abs(st.position.x) > worldLimit) {
      const sign = Math.sign(st.position.x);
      st.position.x = sign * worldLimit;
      if (st.velocity.x * sign > 0) {
        st.velocity.x = -st.velocity.x * 0.35;
        st.damageFlash = Math.max(st.damageFlash, 0.35);
      }
    }
    if (Math.abs(st.position.z) > worldLimit) {
      const sign = Math.sign(st.position.z);
      st.position.z = sign * worldLimit;
      if (st.velocity.z * sign > 0) {
        st.velocity.z = -st.velocity.z * 0.35;
        st.damageFlash = Math.max(st.damageFlash, 0.35);
      }
    }
  }

  private resolveEntityCollisions(
    entities: readonly TrafficCollider[],
    events: PhysicsStepEvents
  ): void {
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      this.resolveDualCircleCollision(
        e.position,
        e.velocity,
        e.heading,
        e.length,
        e.width,
        events
      );
    }
  }

  private resolveAICollisions(
    aiCars: readonly AICarState[],
    events: PhysicsStepEvents
  ): void {
    for (let i = 0; i < aiCars.length; i++) {
      const ai = aiCars[i];
      this.resolveDualCircleCollision(
        ai.state.position,
        ai.state.velocity,
        ai.state.heading,
        4.6,
        1.92,
        events
      );
    }
  }

  /**
   * Accurate 2-sphere capsule collision between player chassis and another car.
   * Prevents ghost overlaps and corner-snagging at 350+ km/h.
   */
  private resolveDualCircleCollision(
    otherPos: Vec3,
    otherVel: Vec3,
    otherHeading: number,
    otherLen: number,
    otherWidth: number,
    events: PhysicsStepEvents
  ): void {
    const st = this.state;

    // Fast broadphase rejection
    const bdx = st.position.x - otherPos.x;
    const bdz = st.position.z - otherPos.z;
    const maxReach = (this.spec.length + otherLen) * 0.6 + 1.0;
    if (bdx * bdx + bdz * bdz > maxReach * maxReach) return;
    if (Math.abs(st.position.y - otherPos.y) > 2.2) return;

    const pFwdX = Math.sin(st.heading);
    const pFwdZ = Math.cos(st.heading);
    const oFwdX = Math.sin(otherHeading);
    const oFwdZ = Math.cos(otherHeading);

    const pRadius = this.spec.width * 0.48;
    const oRadius = otherWidth * 0.48;
    const sumR = pRadius + oRadius;
    const sumRSq = sumR * sumR;

    const pOff = Math.max(0.4, this.spec.length * 0.5 - pRadius);
    const oOff = Math.max(0.4, otherLen * 0.5 - oRadius);

    let bestPen = 0;
    let bestNx = 0;
    let bestNz = 0;
    let bestContactX = 0;
    let bestContactZ = 0;

    for (let pi = -1; pi <= 1; pi += 2) {
      const pcx = st.position.x + pFwdX * (pi * pOff);
      const pcz = st.position.z + pFwdZ * (pi * pOff);
      for (let oi = -1; oi <= 1; oi += 2) {
        const ocx = otherPos.x + oFwdX * (oi * oOff);
        const ocz = otherPos.z + oFwdZ * (oi * oOff);

        const dx = pcx - ocx;
        const dz = pcz - ocz;
        const dSq = dx * dx + dz * dz;
        if (dSq < sumRSq && dSq > 1e-6) {
          const dist = Math.sqrt(dSq);
          const pen = sumR - dist;
          if (pen > bestPen) {
            bestPen = pen;
            bestNx = dx / dist;
            bestNz = dz / dist;
            bestContactX = ocx + bestNx * oRadius;
            bestContactZ = ocz + bestNz * oRadius;
          }
        }
      }
    }

    if (bestPen <= 0) return;

    // Separate player out cleanly
    st.position.x += bestNx * bestPen;
    st.position.z += bestNz * bestPen;

    const rvx = st.velocity.x - otherVel.x;
    const rvz = st.velocity.z - otherVel.z;
    const vn = rvx * bestNx + rvz * bestNz;

    if (vn < 0) {
      const impactSpeed = -vn;
      const restitution = 0.36;
      const impulse = -(1 + restitution) * vn * 0.72;
      st.velocity.x += bestNx * impulse;
      st.velocity.z += bestNz * impulse;

      // Subtle off-center yaw deflection
      const relX = bestContactX - st.position.x;
      const relZ = bestContactZ - st.position.z;
      const crossY = relZ * bestNx - relX * bestNz;
      st.angularVelocity.y = clamp(
        st.angularVelocity.y + crossY * impactSpeed * 0.045,
        -2.8,
        2.8
      );

      const intensity = clamp(impactSpeed / 26, 0.18, 1.0);
      if (intensity > events.collisionIntensity) {
        events.collisionIntensity = intensity;
        events.collisionPos = {
          x: bestContactX,
          y: st.position.y + 0.65,
          z: bestContactZ,
        };
        events.collisionNormal = { x: bestNx, y: 0.15, z: bestNz };
      }
      st.damageFlash = Math.max(st.damageFlash, clamp(intensity * 0.9, 0.22, 1.0));
    }
  }

  private createInitialState(pos: Vec3, heading: number): VehicleState {
    const halfTrack = this.spec.trackWidth * 0.5;
    const halfWB = this.spec.wheelbase * 0.5;
    const r = this.spec.wheelRadius;

    const makeWheel = (
      id: 'fl' | 'fr' | 'rl' | 'rr',
      lx: number,
      lz: number
    ): WheelState => ({
      id,
      localOffset: { x: lx, y: r, z: lz },
      worldPosition: { x: pos.x, y: pos.y, z: pos.z },
      compression: 0.45,
      steerAngle: 0,
      spinAngle: 0,
      slipRatio: 0,
      slipAngle: 0,
      grounded: true,
      surfaceType: 'asphalt',
      brakeGlow: 0,
      skidIntensity: 0,
    });

    return {
      position: { x: pos.x, y: pos.y, z: pos.z },
      velocity: { x: 0, y: 0, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      heading,
      pitch: 0,
      roll: 0,
      speedKmh: 0,
      rpm: this.spec.idleRpm,
      gear: 1,
      throttle: 0,
      brake: 0,
      handbrake: 0,
      steer: 0,
      boost: 0,
      nitrous: 100,
      turboPsi: 0,
      driftAngleDeg: 0,
      isDrifting: false,
      driftScoreRate: 0,
      airborne: false,
      airTime: 0,
      gForceLat: 0,
      gForceLong: 0,
      wheels: [
        makeWheel('fl', halfTrack, halfWB),
        makeWheel('fr', -halfTrack, halfWB),
        makeWheel('rl', halfTrack, -halfWB),
        makeWheel('rr', -halfTrack, -halfWB),
      ],
      activeWingAngle: 0,
      activeWingHeight: 0,
      backfireTimer: 0,
      damageFlash: 0,
      distFromRoad: 0,
      currentBiome: 'festival',
      absActive: false,
      tcsActive: false,
      revLimiterHit: false,
    };
  }

  private updateWheelLocalOffsets(): void {
    const halfTrack = this.spec.trackWidth * 0.5;
    const halfWB = this.spec.wheelbase * 0.5;
    const r = this.spec.wheelRadius;
    const w = this.state.wheels;
    w[0].localOffset.x = halfTrack;
    w[0].localOffset.y = r;
    w[0].localOffset.z = halfWB;

    w[1].localOffset.x = -halfTrack;
    w[1].localOffset.y = r;
    w[1].localOffset.z = halfWB;

    w[2].localOffset.x = halfTrack;
    w[2].localOffset.y = r;
    w[2].localOffset.z = -halfWB;

    w[3].localOffset.x = -halfTrack;
    w[3].localOffset.y = r;
    w[3].localOffset.z = -halfWB;
  }

  private syncWheelsFromGround(fallbackSurface: SurfaceType): void {
    const st = this.state;
    const fwdX = Math.sin(st.heading);
    const fwdZ = Math.cos(st.heading);
    const rightX = -Math.cos(st.heading);
    const rightZ = Math.sin(st.heading);

    for (let i = 0; i < 4; i++) {
      const w = st.wheels[i];
      const wx = st.position.x - rightX * w.localOffset.x + fwdX * w.localOffset.z;
      const wz = st.position.z - rightZ * w.localOffset.x + fwdZ * w.localOffset.z;
      const ws = queryWorldSurface(wx, wz, st.position.y + 0.8);
      w.worldPosition.x = wx;
      w.worldPosition.y = st.airborne ? st.position.y : ws.groundY;
      w.worldPosition.z = wz;
      w.grounded = !st.airborne;
      w.surfaceType = ws.surfaceType ?? fallbackSurface;
      w.brakeGlow = 0;
      w.skidIntensity = 0;
    }
  }
}

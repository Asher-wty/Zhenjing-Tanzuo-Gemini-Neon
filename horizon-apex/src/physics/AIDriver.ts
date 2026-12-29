import { getCarById } from '../config/cars';
import type {
  AICarState,
  CarSpec,
  VehicleState,
  WheelState,
  WorldEventDef,
} from '../types';
import {
  ROADS,
  getRoadSampleAt,
  headingFromVector,
  queryWorldSurface,
} from '../world/worldMath';

interface DrivatarPersona {
  name: string;
  carId: string;
  color: string;
  altColor: string;
  skill: number; // 0.90..1.05
  driftiness: number; // visual corner slide character
  preferredLaneBias: number; // -1..+1
}

const DRIVATAR_ROSTER: DrivatarPersona[] = [
  {
    name: 'APEX_KAI',
    carId: 'revuelto',
    color: '#4CE018',
    altColor: '#FF4F00',
    skill: 1.03,
    driftiness: 0.35,
    preferredLaneBias: -0.35,
  },
  {
    name: 'MIDNIGHT_Z',
    carId: 'gtr_r35',
    color: '#3A1766',
    altColor: '#00D8FF',
    skill: 1.00,
    driftiness: 0.28,
    preferredLaneBias: 0.35,
  },
  {
    name: 'SAKURA_GT',
    carId: 'gt3rs_992',
    color: '#FF9EBB',
    altColor: '#E51937',
    skill: 0.99,
    driftiness: 0.22,
    preferredLaneBias: -0.25,
  },
  {
    name: 'KEISUKE_R',
    carId: 'rx7_fd',
    color: '#FFD000',
    altColor: '#FF2E88',
    skill: 0.97,
    driftiness: 0.72,
    preferredLaneBias: 0.28,
  },
  {
    name: 'SHUTO_V12',
    carId: 'revuelto',
    color: '#00D8FF',
    altColor: '#E8BC4A',
    skill: 0.96,
    driftiness: 0.30,
    preferredLaneBias: -0.4,
  },
  {
    name: 'FUJI_DRIFT',
    carId: 'gtr_r35',
    color: '#D91448',
    altColor: '#0050C8',
    skill: 0.94,
    driftiness: 0.55,
    preferredLaneBias: 0.4,
  },
  {
    name: 'TAKUMI_F',
    carId: 'ae86_trueno',
    color: '#F3F5F8',
    altColor: '#FFB800',
    skill: 0.95,
    driftiness: 0.85,
    preferredLaneBias: -0.15,
  },
];

interface AIInternal {
  car: AICarState;
  spec: CarSpec;
  persona: DrivatarPersona;
  startSplineT: number;
  endSplineT: number;
  targetLaneOffset: number;
  speedMs: number;
  prevSpeedMs: number;
  prevHeading: number;
  smoothRoll: number;
  smoothPitch: number;
  smoothDriftRad: number;
  revPhase: number;
  launchDelay: number;
  raceTimer: number;
  traveledFrac: number;
}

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

function createAIVehicleState(spec: CarSpec): VehicleState {
  const halfTrack = spec.trackWidth * 0.5;
  const halfWB = spec.wheelbase * 0.5;
  const r = spec.wheelRadius;

  const makeWheel = (
    id: 'fl' | 'fr' | 'rl' | 'rr',
    lx: number,
    lz: number
  ): WheelState => ({
    id,
    localOffset: { x: lx, y: r, z: lz },
    worldPosition: { x: 0, y: 0, z: 0 },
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
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    heading: 0,
    pitch: 0,
    roll: 0,
    speedKmh: 0,
    rpm: spec.idleRpm,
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

/**
 * Manages 7 competitive Horizon Drivatar rivals with spline look-ahead braking,
 * apex hugging, clean overtaking, fair Horizon rubber-banding, and full visual telemetry.
 */
export class AIManager {
  private internals: AIInternal[] = [];
  private publicCars: AICarState[] = [];

  public spawnRaceField(
    event: WorldEventDef,
    playerCarId: string,
    count = 7
  ): AICarState[] {
    this.clear();

    const road = ROADS[event.roadId];
    const startT = event.checkpoints[0]?.splineT ?? 0.02;
    const endT =
      road.closed
        ? startT
        : event.checkpoints[event.checkpoints.length - 1]?.splineT ?? 0.98;

    const totalSpawn = clamp(count, 0, DRIVATAR_ROSTER.length);

    for (let i = 0; i < totalSpawn; i++) {
      const persona = DRIVATAR_ROSTER[i];
      const spec = getCarById(persona.carId);

      // Give contrasting livery if matching player's car so player stands out unmistakably
      const color =
        persona.carId === playerCarId ? persona.altColor : persona.color;

      // Authentic tight staggered 2-by-2 starting grid right ahead of player (thrilling opening pack battle!)
      const gridRow = Math.floor(i / 2);
      const gridCol = i % 2 === 0 ? -1 : 1;
      const aheadMeters = 8.5 + (totalSpawn - 1 - i) * 5.0 + gridRow * 0.9;
      const deltaT = aheadMeters / road.totalLength;
      const spawnT = road.closed
        ? ((startT + deltaT) % 1 + 1) % 1
        : clamp(startT + deltaT, 0, 0.95);

      const sample = getRoadSampleAt(event.roadId, spawnT);
      const laneOffset = gridCol * Math.min(3.5, sample.width * 0.21);

      const px = sample.pos.x + sample.right.x * laneOffset;
      const pz = sample.pos.z + sample.right.z * laneOffset;
      const surf = queryWorldSurface(px, pz, sample.pos.y + 1.0);
      const heading = headingFromVector(sample.tangent.x, sample.tangent.z);

      const vState = createAIVehicleState(spec);
      vState.position.x = px;
      vState.position.y = surf.groundY;
      vState.position.z = pz;
      vState.heading = heading;
      vState.currentBiome = surf.biome;
      vState.distFromRoad = Math.abs(laneOffset);

      const fwdX = Math.sin(heading);
      const fwdZ = Math.cos(heading);
      const rightX = -Math.cos(heading);
      const rightZ = Math.sin(heading);
      vState.pitch = Math.asin(
        clamp(surf.normal.x * fwdX + surf.normal.z * fwdZ, -0.45, 0.45)
      );
      vState.roll = Math.asin(
        clamp(surf.normal.x * rightX + surf.normal.z * rightZ, -0.35, 0.35)
      );

      this.syncWheelPositions(vState, surf.surfaceType);

      const aiCar: AICarState = {
        id: `ai_${i}`,
        name: persona.name,
        carId: persona.carId,
        color,
        state: vState,
        splineT: spawnT,
        laneOffset,
        targetSpeed: 0,
        lap: 1,
        raceProgress: deltaT,
        finished: false,
        finishTime: 0,
      };

      this.internals.push({
        car: aiCar,
        spec,
        persona,
        startSplineT: startT,
        endSplineT: endT,
        targetLaneOffset: laneOffset,
        speedMs: 0,
        prevSpeedMs: 0,
        prevHeading: heading,
        smoothRoll: vState.roll,
        smoothPitch: vState.pitch,
        smoothDriftRad: 0,
        revPhase: i * 1.17,
        launchDelay: 0.04 + (i % 4) * 0.055,
        raceTimer: 0,
        traveledFrac: deltaT,
      });
      this.publicCars.push(aiCar);
    }

    return this.publicCars;
  }

  public clear(): void {
    this.internals.length = 0;
    this.publicCars.length = 0;
  }

  public getCars(): AICarState[] {
    return this.publicCars;
  }

  public update(
    dt: number,
    playerState: VehicleState,
    event: WorldEventDef,
    raceStarted: boolean,
    wetness: number
  ): void {
    if (this.internals.length === 0) return;

    const safeDt = clamp(dt, 0.001, 0.05);
    const road = ROADS[event.roadId];

    // Estimate player's normalized race progress along event road for subtle rubber-banding
    const playerSurf = queryWorldSurface(
      playerState.position.x,
      playerState.position.z,
      playerState.position.y + 0.8
    );
    const playerRelT = road.closed
      ? ((playerSurf.nearestSplineT - (event.checkpoints[0]?.splineT ?? 0.02)) % 1 + 1) % 1
      : clamp(
          (playerSurf.nearestSplineT - (event.checkpoints[0]?.splineT ?? 0)) /
            Math.max(
              0.05,
              (event.checkpoints[event.checkpoints.length - 1]?.splineT ?? 1) -
                (event.checkpoints[0]?.splineT ?? 0)
            ),
          0,
          1
        );

    const wetFactor = 1 - clamp(wetness, 0, 1) * 0.08;

    for (let i = 0; i < this.internals.length; i++) {
      const item = this.internals[i];
      const ai = item.car;
      const st = ai.state;
      const spec = item.spec;

      st.backfireTimer = Math.max(0, st.backfireTimer - safeDt);

      // 1. Pre-Start Countdown Engine Revving on Grid
      if (!raceStarted) {
        item.revPhase += safeDt * (3.2 + (i % 3) * 0.6);
        const blip = Math.max(0, Math.sin(item.revPhase) * 0.55 + 0.35);
        st.throttle = blip;
        st.brake = 1.0;
        st.rpm = lerp(
          st.rpm,
          spec.idleRpm + blip * (spec.redlineRpm * 0.52),
          clamp(safeDt * 12, 0, 1)
        );
        st.turboPsi =
          spec.turboPsiMax > 0 ? spec.turboPsiMax * blip * 0.45 : 0;
        if (blip > 0.84 && st.backfireTimer <= 0) {
          st.backfireTimer = 0.14;
        }
        continue;
      }

      item.raceTimer += safeDt;

      // Realistic staggered human reaction time off the line (40–205ms)
      if (item.raceTimer < item.launchDelay) {
        st.throttle = 0.85;
        st.brake = 0.4;
        continue;
      }

      // 2. Look-Ahead Curvature Analysis (26m, 68m, 125m)
      const curSample = getRoadSampleAt(event.roadId, ai.splineT);
      const tNear = this.advanceT(road.closed, ai.splineT, 28 / road.totalLength);
      const tMid = this.advanceT(road.closed, ai.splineT, 72 / road.totalLength);
      const tFar = this.advanceT(road.closed, ai.splineT, 130 / road.totalLength);

      const sNear = getRoadSampleAt(event.roadId, tNear);
      const sMid = getRoadSampleAt(event.roadId, tMid);
      const sFar = getRoadSampleAt(event.roadId, tFar);

      const turnNear = this.signedTurnAmount(curSample.tangent, sNear.tangent, curSample.right);
      const turnMid = this.signedTurnAmount(curSample.tangent, sMid.tangent, curSample.right);
      const turnFar = this.signedTurnAmount(sNear.tangent, sFar.tangent, sNear.right);
      const maxCorner = Math.max(
        Math.abs(turnNear) * 1.25,
        Math.abs(turnMid) * 1.0,
        Math.abs(turnFar) * 0.78
      );

      // 3. Target Speed from Corner Sharpness + Car Spec + Fair Rubber-Banding
      const maxCarMs = (spec.maxSpeedKmh / 3.6) * 0.94 * item.persona.skill;
      const gripBonus = (spec.gripFront + spec.gripRear) * 0.5;
      // Corner speed formula: wide sweeps stay 220+ km/h, tight Hakone hairpins brake to 70-105 km/h
      const cornerSpeedMs =
        (24 + 58 / (1 + maxCorner * 4.8)) * clamp(gripBonus / 1.25, 0.88, 1.18) * wetFactor;

      let targetSpeedMs = Math.min(maxCarMs, cornerSpeedMs);

      // Post-finish cooldown cruise
      if (ai.finished) {
        targetSpeedMs = Math.min(targetSpeedMs, 34);
      } else {
        // Gentle fair Horizon rubber-banding (disabled in final 5% of race so player victories stay honest!)
        const totalTargetProg = Math.max(1, event.laps);
        const remainingFrac = (totalTargetProg - ai.raceProgress) / totalTargetProg;

        if (remainingFrac > 0.05 && item.raceTimer > 4.0) {
          // Compare wrapped within-lap delta cleanly
          const aiLapFrac = ai.raceProgress - Math.floor(ai.raceProgress);
          let gap = aiLapFrac - playerRelT;
          if (gap > 0.5) gap -= 1;
          if (gap < -0.5) gap += 1;

          // Keep pack competitive and exciting without blatant cheating
          if (gap > 0.07) {
            targetSpeedMs *= lerp(1.0, 0.89, clamp((gap - 0.07) / 0.14, 0, 1));
          } else if (gap < -0.05) {
            targetSpeedMs *= lerp(1.0, 1.13, clamp((-gap - 0.05) / 0.14, 0, 1));
          }
        }
      }

      ai.targetSpeed = targetSpeedMs;

      // 4. Dynamic Apex-Hugging & Clean Side-by-Side Overtaking Lane Selection
      const halfSafe = Math.max(3.2, curSample.width * 0.35);
      // Keep the opening pack fanned out cleanly across lanes while hugging corner apexes
      const launchSpreadBlend = clamp(item.raceTimer / 6.0, 0.35, 1.0);
      let desiredLane =
        clamp(turnMid * 8.2, -halfSafe * 0.68, halfSafe * 0.68) * launchSpreadBlend +
        item.persona.preferredLaneBias * 2.5;

      // Avoid colliding with other AI rivals ahead (clean wheel-to-wheel separation)
      for (let j = 0; j < this.internals.length; j++) {
        if (i === j) continue;
        const other = this.internals[j].car;
        const dx = other.state.position.x - st.position.x;
        const dz = other.state.position.z - st.position.z;
        const fwdDist = dx * curSample.tangent.x + dz * curSample.tangent.z;
        const latDist = dx * curSample.right.x + dz * curSample.right.z;

        if (fwdDist > -4 && fwdDist < 24 && Math.abs(latDist) < 4.1) {
          const pushDir = latDist >= 0 ? -1 : 1;
          desiredLane = clamp(ai.laneOffset + pushDir * 3.8, -halfSafe, halfSafe);
          if (fwdDist > 0 && fwdDist < 9.5 && Math.abs(latDist) < 2.4) {
            targetSpeedMs = Math.min(targetSpeedMs, this.internals[j].speedMs * 0.94);
          }
        }
      }

      // Clean wheel-to-wheel awareness of the player car
      const pdx = playerState.position.x - st.position.x;
      const pdz = playerState.position.z - st.position.z;
      const pFwdDist = pdx * curSample.tangent.x + pdz * curSample.tangent.z;
      const pLatDist = pdx * curSample.right.x + pdz * curSample.right.z;
      if (pFwdDist > -4 && pFwdDist < 24 && Math.abs(pLatDist) < 4.0) {
        const dodgeDir = pLatDist >= 0 ? -1 : 1;
        desiredLane = clamp(ai.laneOffset + dodgeDir * 3.8, -halfSafe, halfSafe);
      }

      item.targetLaneOffset = clamp(desiredLane, -halfSafe, halfSafe);
      ai.laneOffset = lerp(ai.laneOffset, item.targetLaneOffset, clamp(safeDt * 2.8, 0, 1));

      // 5. Longitudinal Acceleration / Braking Dynamics (punchy launch matching player pace!)
      const accelPower = (spec.powerHp / spec.massKg) * 31.5 * item.persona.skill;
      const lowSpeedLaunchSurge = 1 + 0.18 * clamp(1 - item.speedMs / 44, 0, 1);
      const maxAccel =
        clamp(accelPower, 9.2, 17.5) *
        lowSpeedLaunchSurge *
        (1 - clamp(item.speedMs / 108, 0, 0.56));
      const maxBrake = 15.8 * wetFactor;

      item.prevSpeedMs = item.speedMs;
      if (item.speedMs < targetSpeedMs) {
        const delta = Math.min(targetSpeedMs - item.speedMs, maxAccel * safeDt);
        item.speedMs += delta;
        st.throttle = clamp((targetSpeedMs - item.speedMs) / 8 + 0.35, 0.25, 1);
        st.brake = 0;
      } else {
        const diff = item.speedMs - targetSpeedMs;
        const brakeIntensity = clamp(diff / 14, 0, 1);
        item.speedMs = Math.max(targetSpeedMs, item.speedMs - maxBrake * brakeIntensity * safeDt);
        st.throttle = diff < 2 ? 0.3 : 0;
        st.brake = brakeIntensity;
      }

      // 6. Advance Along Road Spline & Track Laps / Race Progress
      const ds = item.speedMs * safeDt;
      const dtSpline = ds / road.totalLength;
      const prevT = ai.splineT;
      ai.splineT = this.advanceT(road.closed, ai.splineT, dtSpline);

      if (!ai.finished) {
        if (road.closed) {
          item.traveledFrac += dtSpline;
          ai.raceProgress = item.traveledFrac;
          ai.lap = Math.min(event.laps, Math.floor(item.traveledFrac) + 1);
          if (item.traveledFrac >= event.laps) {
            ai.finished = true;
            ai.finishTime = item.raceTimer;
            ai.lap = event.laps;
          }
        } else {
          const span = Math.max(0.05, item.endSplineT - item.startSplineT);
          const frac = clamp((ai.splineT - item.startSplineT) / span, 0, 1);
          ai.raceProgress = frac;
          ai.lap = 1;
          if (ai.splineT >= item.endSplineT - 0.008 || prevT > ai.splineT) {
            ai.finished = true;
            ai.finishTime = item.raceTimer;
            ai.raceProgress = 1;
          }
        }
      }

      // 7. Compute World Transform, Heading, Subtle Drift Slide & Full Visual VehicleState
      const newSample = getRoadSampleAt(event.roadId, ai.splineT);
      const targetX = newSample.pos.x + newSample.right.x * ai.laneOffset;
      const targetZ = newSample.pos.z + newSample.right.z * ai.laneOffset;

      const moveDx = targetX - st.position.x;
      const moveDz = targetZ - st.position.z;
      const velHeading =
        moveDx * moveDx + moveDz * moveDz > 1e-6
          ? headingFromVector(moveDx, moveDz)
          : headingFromVector(newSample.tangent.x, newSample.tangent.z);

      // Add subtle realistic drift tail-out on sharper corners for drift-oriented Drivatars!
      const targetDriftRad =
        Math.abs(turnNear) > 0.09 && item.speedMs > 18
          ? clamp(
              -Math.sign(turnNear) * Math.abs(turnNear) * 1.45 * item.persona.driftiness,
              -0.42,
              0.42
            )
          : 0;
      item.smoothDriftRad = lerp(item.smoothDriftRad, targetDriftRad, clamp(safeDt * 5.5, 0, 1));

      item.prevHeading = st.heading;
      const desiredHeading = wrapAngle(velHeading + item.smoothDriftRad);
      const headingDelta = wrapAngle(desiredHeading - st.heading);
      st.heading = wrapAngle(st.heading + headingDelta * clamp(safeDt * 12, 0, 1));

      const surf = queryWorldSurface(targetX, targetZ, newSample.pos.y + 1.0);
      st.position.x = targetX;
      st.position.y = surf.groundY;
      st.position.z = targetZ;
      st.currentBiome = surf.biome;
      st.distFromRoad = Math.abs(ai.laneOffset);

      st.velocity.x = Math.sin(velHeading) * item.speedMs;
      st.velocity.y = newSample.tangent.y * item.speedMs;
      st.velocity.z = Math.cos(velHeading) * item.speedMs;

      const yawRate = wrapAngle(st.heading - item.prevHeading) / safeDt;
      st.angularVelocity.y = yawRate;
      st.speedKmh = item.speedMs * 3.6;

      // G-forces & suspension pitch/roll
      const gLong = clamp((item.speedMs - item.prevSpeedMs) / (safeDt * 9.81), -2.0, 2.0);
      const gLat = clamp((-item.speedMs * yawRate) / 9.81, -2.5, 2.5);
      st.gForceLong = lerp(st.gForceLong, gLong, clamp(safeDt * 8, 0, 1));
      st.gForceLat = lerp(st.gForceLat, gLat, clamp(safeDt * 8, 0, 1));

      const fwdX = Math.sin(st.heading);
      const fwdZ = Math.cos(st.heading);
      const rightX = -Math.cos(st.heading);
      const rightZ = Math.sin(st.heading);

      const roadPitch = Math.asin(clamp(surf.normal.x * fwdX + surf.normal.z * fwdZ, -0.45, 0.45));
      const roadRoll = Math.asin(clamp(surf.normal.x * rightX + surf.normal.z * rightZ, -0.35, 0.35));

      item.smoothPitch = lerp(
        item.smoothPitch,
        roadPitch - st.gForceLong * 0.032,
        clamp(safeDt * 10, 0, 1)
      );
      item.smoothRoll = lerp(
        item.smoothRoll,
        roadRoll - st.gForceLat * 0.052,
        clamp(safeDt * 10, 0, 1)
      );
      st.pitch = item.smoothPitch;
      st.roll = item.smoothRoll;

      // Gear, RPM, Turbo & Active Aero
      const prevGear = st.gear;
      const speedFrac = clamp(st.speedKmh / spec.maxSpeedKmh, 0, 1.05);
      st.gear = clamp(Math.floor(speedFrac * 6.5) + 1, 1, 7);
      if (st.gear !== prevGear && st.speedKmh > 65) {
        st.backfireTimer = 0.16;
      }

      const gearSpan = 1 / 7;
      const inGearFrac = clamp((speedFrac - (st.gear - 1) * gearSpan) / gearSpan, 0.15, 1.0);
      st.rpm = lerp(
        st.rpm,
        lerp(spec.idleRpm + 1400, spec.redlineRpm * 0.96, inGearFrac),
        clamp(safeDt * 10, 0, 1)
      );
      st.turboPsi =
        spec.turboPsiMax > 0 ? st.throttle * spec.turboPsiMax * 0.85 : 0;

      if (spec.hasActiveAero) {
        st.activeWingHeight = lerp(
          st.activeWingHeight,
          st.speedKmh > 105 ? 1 : 0,
          clamp(safeDt * 5, 0, 1)
        );
        st.activeWingAngle = lerp(
          st.activeWingAngle,
          st.brake > 0.45 && st.speedKmh > 90 ? 0.48 : st.activeWingHeight * 0.08,
          clamp(safeDt * 10, 0, 1)
        );
      }

      // Visual steering, drift telemetry & wheels
      const steerNorm = clamp(turnNear * 3.8, -1, 1);
      st.steer = lerp(st.steer, steerNorm, clamp(safeDt * 9, 0, 1));
      st.driftAngleDeg = (item.smoothDriftRad * 180) / Math.PI;
      st.isDrifting = Math.abs(st.driftAngleDeg) > 10 && st.speedKmh > 55;

      const spinDelta = (item.speedMs / spec.wheelRadius) * safeDt;
      const wheelSteerRad = -st.steer * 0.36;

      for (let wi = 0; wi < 4; wi++) {
        const w = st.wheels[wi];
        w.spinAngle += spinDelta;
        w.steerAngle = wi < 2 ? wheelSteerRad : 0;
        w.compression = clamp(
          0.46 + (wi < 2 ? -1 : 1) * st.gForceLong * 0.12 + (wi % 2 === 0 ? 1 : -1) * st.gForceLat * 0.14,
          0.12,
          0.9
        );
        w.brakeGlow =
          st.brake > 0.35 && st.speedKmh > 65
            ? clamp(w.brakeGlow + safeDt * 1.4, 0, 0.9)
            : Math.max(0, w.brakeGlow - safeDt * 0.4);
        w.skidIntensity =
          wi >= 2 && st.isDrifting
            ? clamp(Math.abs(st.driftAngleDeg) / 28, 0, 0.85)
            : 0;
      }

      this.syncWheelPositions(st, surf.surfaceType);
    }
  }

  private advanceT(closed: boolean, t: number, deltaT: number): number {
    if (closed) {
      return (((t + deltaT) % 1) + 1) % 1;
    }
    return clamp(t + deltaT, 0, 1);
  }

  private signedTurnAmount(
    tA: { x: number; z: number },
    tB: { x: number; z: number },
    rightA: { x: number; z: number }
  ): number {
    // Positive = road curves toward +right (right turn); Negative = curves left
    return (tB.x - tA.x) * rightA.x + (tB.z - tA.z) * rightA.z;
  }

  private syncWheelPositions(st: VehicleState, surfaceType: WheelState['surfaceType']): void {
    const fwdX = Math.sin(st.heading);
    const fwdZ = Math.cos(st.heading);
    const rightX = -Math.cos(st.heading);
    const rightZ = Math.sin(st.heading);

    for (let i = 0; i < 4; i++) {
      const w = st.wheels[i];
      w.worldPosition.x =
        st.position.x - rightX * w.localOffset.x + fwdX * w.localOffset.z;
      w.worldPosition.y = st.position.y;
      w.worldPosition.z =
        st.position.z - rightZ * w.localOffset.x + fwdZ * w.localOffset.z;
      w.grounded = true;
      w.surfaceType = surfaceType;
    }
  }
}

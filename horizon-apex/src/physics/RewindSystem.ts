import type { RewindFrame, VehicleState } from '../types';

const RECORD_HZ = 30;
const RECORD_INTERVAL = 1 / RECORD_HZ;
const REWIND_PLAYBACK_RATE = 1.65;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function cloneFrame(f: RewindFrame): RewindFrame {
  return {
    timestamp: f.timestamp,
    position: { x: f.position.x, y: f.position.y, z: f.position.z },
    velocity: { x: f.velocity.x, y: f.velocity.y, z: f.velocity.z },
    angularVelocity: {
      x: f.angularVelocity.x,
      y: f.angularVelocity.y,
      z: f.angularVelocity.z,
    },
    heading: f.heading,
    pitch: f.pitch,
    roll: f.roll,
    speedKmh: f.speedKmh,
    rpm: f.rpm,
    gear: f.gear,
    steer: f.steer,
    nitrous: f.nitrous,
    turboPsi: f.turboPsi,
    driftAngleDeg: f.driftAngleDeg,
    wheelSpinAngles: [
      f.wheelSpinAngles[0],
      f.wheelSpinAngles[1],
      f.wheelSpinAngles[2],
      f.wheelSpinAngles[3],
    ],
    wheelCompressions: [
      f.wheelCompressions[0],
      f.wheelCompressions[1],
      f.wheelCompressions[2],
      f.wheelCompressions[3],
    ],
  };
}

/**
 * Forza Horizon 6.5-second smooth interpolated time-rewind buffer.
 * Records compact snapshots at 30 Hz and interpolates smoothly backward
 * while holding Rewind (`R` / `Y`), discarding future frames upon release.
 */
export class RewindSystem {
  private readonly maxFrames: number;
  private frames: RewindFrame[] = [];
  private recordAccum = 0;
  private clockSec = 0;
  private rewinding = false;
  private playheadSec = 0;

  constructor(maxDurationSec = 6.5) {
    this.maxFrames = Math.max(30, Math.ceil(maxDurationSec * RECORD_HZ) + 5);
  }

  public clear(): void {
    this.frames.length = 0;
    this.recordAccum = 0;
    this.clockSec = 0;
    this.rewinding = false;
    this.playheadSec = 0;
  }

  public record(state: VehicleState, dt: number): void {
    const safeDt = clamp(dt, 0, 0.1);

    // If transitioning out of rewind, sync clock to the point where rewind stopped
    if (this.rewinding) {
      this.rewinding = false;
      this.recordAccum = 0;
      if (this.frames.length > 0) {
        this.clockSec = this.frames[this.frames.length - 1].timestamp;
      }
    }

    this.clockSec += safeDt;
    this.recordAccum += safeDt;

    if (this.frames.length === 0 || this.recordAccum >= RECORD_INTERVAL) {
      this.recordAccum = this.frames.length === 0 ? 0 : this.recordAccum % RECORD_INTERVAL;
      const frame: RewindFrame = {
        timestamp: this.clockSec,
        position: {
          x: state.position.x,
          y: state.position.y,
          z: state.position.z,
        },
        velocity: {
          x: state.velocity.x,
          y: state.velocity.y,
          z: state.velocity.z,
        },
        angularVelocity: {
          x: state.angularVelocity.x,
          y: state.angularVelocity.y,
          z: state.angularVelocity.z,
        },
        heading: state.heading,
        pitch: state.pitch,
        roll: state.roll,
        speedKmh: state.speedKmh,
        rpm: state.rpm,
        gear: state.gear,
        steer: state.steer,
        nitrous: state.nitrous,
        turboPsi: state.turboPsi,
        driftAngleDeg: state.driftAngleDeg,
        wheelSpinAngles: [
          state.wheels[0].spinAngle,
          state.wheels[1].spinAngle,
          state.wheels[2].spinAngle,
          state.wheels[3].spinAngle,
        ],
        wheelCompressions: [
          state.wheels[0].compression,
          state.wheels[1].compression,
          state.wheels[2].compression,
          state.wheels[3].compression,
        ],
      };

      this.frames.push(frame);
      if (this.frames.length > this.maxFrames) {
        this.frames.shift();
      }
    }
  }

  public canRewind(): boolean {
    return this.frames.length >= 2;
  }

  public getCharge(): number {
    if (this.frames.length <= 1) return 0;
    return clamp((this.frames.length - 1) / (this.maxFrames - 1), 0, 1);
  }

  public stepRewind(dt: number): RewindFrame | null {
    if (this.frames.length === 0) {
      this.rewinding = false;
      return null;
    }

    const safeDt = clamp(dt, 0.001, 0.05);

    if (!this.rewinding) {
      this.rewinding = true;
      this.playheadSec = this.frames[this.frames.length - 1].timestamp;
    }

    this.playheadSec -= safeDt * REWIND_PLAYBACK_RATE;

    // Trim future frames strictly beyond the next upper bracket so releasing R resumes cleanly
    while (
      this.frames.length >= 2 &&
      this.frames[this.frames.length - 2].timestamp >= this.playheadSec
    ) {
      this.frames.pop();
    }

    // Reached the oldest stored snapshot
    const oldest = this.frames[0];
    if (this.frames.length === 1 || this.playheadSec <= oldest.timestamp) {
      this.playheadSec = oldest.timestamp;
      this.frames.length = 1;
      return cloneFrame(oldest);
    }

    const a = this.frames[this.frames.length - 2];
    const b = this.frames[this.frames.length - 1];
    const span = Math.max(1e-5, b.timestamp - a.timestamp);
    const alpha = clamp((this.playheadSec - a.timestamp) / span, 0, 1);

    return {
      timestamp: this.playheadSec,
      position: {
        x: lerp(a.position.x, b.position.x, alpha),
        y: lerp(a.position.y, b.position.y, alpha),
        z: lerp(a.position.z, b.position.z, alpha),
      },
      velocity: {
        x: lerp(a.velocity.x, b.velocity.x, alpha),
        y: lerp(a.velocity.y, b.velocity.y, alpha),
        z: lerp(a.velocity.z, b.velocity.z, alpha),
      },
      angularVelocity: {
        x: lerp(a.angularVelocity.x, b.angularVelocity.x, alpha),
        y: lerp(a.angularVelocity.y, b.angularVelocity.y, alpha),
        z: lerp(a.angularVelocity.z, b.angularVelocity.z, alpha),
      },
      heading: lerpAngle(a.heading, b.heading, alpha),
      pitch: lerp(a.pitch, b.pitch, alpha),
      roll: lerp(a.roll, b.roll, alpha),
      speedKmh: lerp(a.speedKmh, b.speedKmh, alpha),
      rpm: lerp(a.rpm, b.rpm, alpha),
      gear: alpha < 0.5 ? a.gear : b.gear,
      steer: lerp(a.steer, b.steer, alpha),
      nitrous: lerp(a.nitrous, b.nitrous, alpha),
      turboPsi: lerp(a.turboPsi, b.turboPsi, alpha),
      driftAngleDeg: lerp(a.driftAngleDeg, b.driftAngleDeg, alpha),
      wheelSpinAngles: [
        lerp(a.wheelSpinAngles[0], b.wheelSpinAngles[0], alpha),
        lerp(a.wheelSpinAngles[1], b.wheelSpinAngles[1], alpha),
        lerp(a.wheelSpinAngles[2], b.wheelSpinAngles[2], alpha),
        lerp(a.wheelSpinAngles[3], b.wheelSpinAngles[3], alpha),
      ],
      wheelCompressions: [
        lerp(a.wheelCompressions[0], b.wheelCompressions[0], alpha),
        lerp(a.wheelCompressions[1], b.wheelCompressions[1], alpha),
        lerp(a.wheelCompressions[2], b.wheelCompressions[2], alpha),
        lerp(a.wheelCompressions[3], b.wheelCompressions[3], alpha),
      ],
    };
  }
}

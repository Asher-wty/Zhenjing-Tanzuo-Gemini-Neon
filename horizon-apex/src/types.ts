/**
 * HORIZON VI: FUJI APEX — Core Shared Contracts & Domain Types
 *
 * COORDINATE & ORIENTATION CONVENTION (Unified across World, Physics, Vehicles, Camera):
 * - Right-handed Y-up world space: +Y is UP, -Z is NORTH (toward Mt. Fuji), +X is EAST.
 * - Vehicle local space: +Z is FORWARD (front bumper at +length/2), +Y is UP, -X is vehicle RIGHT.
 * - `heading` (radians around +Y, Euler order 'YXZ'):
 *     forward = (Math.sin(heading), 0, Math.cos(heading))
 *     right   = (-Math.cos(heading), 0, Math.sin(heading))
 *     heading = Math.atan2(dirX, dirZ)
 * - Positive `heading` turns counter-clockwise from above (LEFT).
 * - Positive `steer` input in `ControlInput`:
 *     +1 = steer RIGHT, -1 = steer LEFT (physics maps steer to yaw rate accordingly).
 */

export type EngineType = 'v6_tt' | 'rotary_13b' | 'v12_na' | 'flat6_na' | 'i4_itb';
export type Drivetrain = 'AWD' | 'RWD';
export type BiomeId = 'wangan' | 'festival' | 'kyoto' | 'hakone';
export type WeatherPresetId =
  | 'sakura_sunset'
  | 'midnight_rain'
  | 'fuji_dawn'
  | 'alpine_noon'
  | 'cyber_typhoon';
export type CameraMode = 'chase_far' | 'chase_close' | 'hood' | 'bumper' | 'cockpit';
export type GameMode =
  | 'intro'
  | 'freeroam'
  | 'race'
  | 'drift'
  | 'time_attack'
  | 'photo'
  | 'garage'
  | 'map';
export type SurfaceType =
  | 'asphalt'
  | 'bridge'
  | 'kerb'
  | 'ramp'
  | 'dirt'
  | 'grass'
  | 'water';
export type BodyStyle = 'gtr' | 'rx7' | 'hypercar' | 'gt3' | 'ae86';
export type PaintFinish =
  | 'metallic'
  | 'pearlescent'
  | 'chameleon'
  | 'matte_carbon'
  | 'chrome';
export type TireCompound = 'grip' | 'sport' | 'drift';
export type TransmissionMode = 'auto' | 'manual';
export type RadioStationId = 'pulse' | 'eurobeat' | 'kyoto' | 'off';
export type RoadId = 'main_loop' | 'touge_drift_cut' | 'daikoku_loop';
export type SkillTier = 'normal' | 'great' | 'awesome' | 'ultimate';
export type WorldEventType = 'race' | 'drift' | 'time_attack';
export type PhotoFilterPreset =
  | 'none'
  | 'tokyo_neon'
  | 'fuji_film'
  | 'cyber_noir'
  | 'sakura_dream'
  | 'golden_hour';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CarStats {
  speed: number;
  handling: number;
  acceleration: number;
  drift: number;
  launch: number;
}

export interface CarSpec {
  id: string;
  name: string;
  nameZh: string;
  subtitle: string;
  brand: string;
  year: number;
  engineType: EngineType;
  drivetrain: Drivetrain;
  massKg: number;
  powerHp: number;
  torqueNm: number;
  redlineRpm: number;
  idleRpm: number;
  maxRpm: number;
  maxSpeedKmh: number;
  /**
   * 8-element gear ratio table:
   * - index 0: Reverse gear (negative ratio, e.g. -3.4)
   * - indices 1..7: Forward gears 1 through 7 (positive ratios)
   */
  gearRatios: [number, number, number, number, number, number, number, number];
  finalDrive: number;
  wheelbase: number;
  trackWidth: number;
  cgHeight: number;
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  dragCoeff: number;
  downforceCoeff: number;
  gripFront: number;
  gripRear: number;
  driftStability: number;
  turboPsiMax: number;
  hasActiveAero: boolean;
  defaultColor: string;
  accentColor: string;
  wheelColor: string;
  bodyStyle: BodyStyle;
  stats: CarStats;
}

export interface PaintPreset {
  id: string;
  name: string;
  nameZh: string;
  color: string;
  secondaryColor: string;
  finish: PaintFinish;
  wheelColor: string;
  underglowColor: string;
}

export interface TuningConfig {
  paintColor: string;
  secondaryColor: string;
  finish: PaintFinish;
  wheelColor: string;
  underglowColor: string;
  underglowEnabled: boolean;
  /** -0.08 (slammed) to +0.08 (lifted) meters */
  rideHeightOffset: number;
  /** 0.6 (soft) to 1.5 (track stiff) */
  suspensionStiffness: number;
  tireCompound: TireCompound;
  /** 0.5 to 1.5 aero multiplier */
  aeroDownforce: number;
  /** 0.8 to 1.5 nitrous thrust multiplier */
  nitroPower: number;
  /** 0 (raw sim) to 1 (strong drift counter-steer assist) */
  driftAssist: number;
  transmission: TransmissionMode;
}

export interface ControlInput {
  throttle: number;
  brake: number;
  /** -1 = left, +1 = right */
  steer: number;
  handbrake: number;
  nitro: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
  rewind: boolean;
  lookBack: boolean;
}

export interface WheelState {
  id: 'fl' | 'fr' | 'rl' | 'rr';
  /** Rest position in vehicle local coordinates */
  localOffset: Vec3;
  /** Current world-space wheel hub/contact position */
  worldPosition: Vec3;
  /** 0 = fully extended, 1 = fully compressed */
  compression: number;
  /** Steering angle in radians */
  steerAngle: number;
  /** Cumulative rolling angle in radians */
  spinAngle: number;
  /** Longitudinal slip ratio */
  slipRatio: number;
  /** Lateral slip angle in radians */
  slipAngle: number;
  grounded: boolean;
  surfaceType: SurfaceType;
  /** 0..1 glowing carbon-ceramic brake rotor intensity */
  brakeGlow: number;
  /** 0..1 tire smoke & skidmark intensity */
  skidIntensity: number;
}

export interface VehicleState {
  position: Vec3;
  velocity: Vec3;
  angularVelocity: Vec3;
  heading: number;
  pitch: number;
  roll: number;
  speedKmh: number;
  rpm: number;
  /** -1 = reverse, 0 = neutral, 1..7 = forward gears */
  gear: number;
  throttle: number;
  brake: number;
  handbrake: number;
  steer: number;
  /** 0..1 active boost output */
  boost: number;
  /** 0..100 remaining nitrous oxide capacity */
  nitrous: number;
  turboPsi: number;
  driftAngleDeg: number;
  isDrifting: boolean;
  driftScoreRate: number;
  airborne: boolean;
  airTime: number;
  gForceLat: number;
  gForceLong: number;
  wheels: [WheelState, WheelState, WheelState, WheelState];
  /** Active rear wing tilt angle in radians (airbrake / DRS) */
  activeWingAngle: number;
  /** 0..1 active rear wing deployment height */
  activeWingHeight: number;
  /** >0 while exhaust backfire flame is flashing */
  backfireTimer: number;
  /** 0..1 screen/chassis collision flash decay */
  damageFlash: number;
  distFromRoad: number;
  currentBiome: BiomeId;
  absActive: boolean;
  tcsActive: boolean;
  revLimiterHit: boolean;
}

/**
 * Exact telemetry contract consumed by `src/audio/AudioEngine.ts`.
 */
export interface AudioTelemetry {
  speedKmh: number;
  rpm: number;
  idleRpm: number;
  redlineRpm: number;
  throttle: number;
  brake: number;
  gear: number;
  engineType: EngineType;
  turboPsi: number;
  turboMaxPsi: number;
  slipIntensity: number;
  surfaceType: SurfaceType;
  isWet: boolean;
  airborne: boolean;
  revLimiter: boolean;
  nitroActive: boolean;
  isUnderBridge: boolean;
  masterMuted: boolean;
}

export interface RewindFrame {
  timestamp: number;
  position: Vec3;
  velocity: Vec3;
  angularVelocity: Vec3;
  heading: number;
  pitch: number;
  roll: number;
  speedKmh: number;
  rpm: number;
  gear: number;
  steer: number;
  nitrous: number;
  turboPsi: number;
  driftAngleDeg: number;
  wheelSpinAngles: [number, number, number, number];
  wheelCompressions: [number, number, number, number];
}

export interface AICarState {
  id: string;
  name: string;
  carId: string;
  color: string;
  state: VehicleState;
  splineT: number;
  laneOffset: number;
  targetSpeed: number;
  lap: number;
  raceProgress: number;
  finished: boolean;
  finishTime: number;
}

export interface SkillEvent {
  id: string;
  label: string;
  labelZh: string;
  points: number;
  tier: SkillTier;
  timestamp: number;
}

export interface SkillChainState {
  activePoints: number;
  multiplier: number;
  timer: number;
  maxTimer: number;
  recentEvents: SkillEvent[];
  totalScore: number;
  bankFlash: number;
  brokenFlash: number;
}

export interface RoadSample {
  index: number;
  roadId: RoadId;
  t: number;
  distAlong: number;
  pos: Vec3;
  tangent: Vec3;
  right: Vec3;
  width: number;
  banking: number;
  biome: BiomeId;
  isBridge: boolean;
}

export interface RoadData {
  id: RoadId;
  name: string;
  nameZh: string;
  closed: boolean;
  totalLength: number;
  sampleSpacing: number;
  samples: RoadSample[];
}

export interface WorldSurfaceQuery {
  groundY: number;
  normal: Vec3;
  surfaceType: SurfaceType;
  biome: BiomeId;
  distToRoadCenter: number;
  /** Signed offset along road `right` vector (meters) */
  signedLateralOffset: number;
  roadWidth: number;
  roadTangent: Vec3;
  roadRight: Vec3;
  roadBanking: number;
  isBridge: boolean;
  isUnderBridge: boolean;
  /** Max safe lateral distance before guardrail/barrier contact (Infinity if open) */
  guardrailLimit: number;
  nearestRoadId: RoadId;
  nearestSplineT: number;
  /** 0..1 vertical launch boost near the crest of a Danger Sign stunt ramp */
  rampBoost: number;
}

export interface CheckpointDef {
  index: number;
  position: Vec3;
  tangent: Vec3;
  width: number;
  splineT: number;
}

export interface WorldEventDef {
  id: string;
  type: WorldEventType;
  name: string;
  nameZh: string;
  subtitle: string;
  biome: BiomeId;
  roadId: RoadId;
  startPos: Vec3;
  startHeading: number;
  laps: number;
  checkpoints: CheckpointDef[];
  targetScore?: number;
  targetTimeSec?: number;
  rewardCredits: number;
  rewardXp: number;
}

export interface SpeedTrapDef {
  id: string;
  name: string;
  nameZh: string;
  biome: BiomeId;
  position: Vec3;
  tangent: Vec3;
  width: number;
  starTargetsKmh: [number, number, number];
}

export interface DriftZoneDef {
  id: string;
  name: string;
  nameZh: string;
  biome: BiomeId;
  roadId: RoadId;
  startPos: Vec3;
  endPos: Vec3;
  startT: number;
  endT: number;
  starTargetsPts: [number, number, number];
}

export interface DangerSignDef {
  id: string;
  name: string;
  nameZh: string;
  biome: BiomeId;
  /** Base entry center of the parabolic ramp */
  position: Vec3;
  /** Launch heading in radians (matching vehicle heading convention) */
  heading: number;
  length: number;
  width: number;
  peakHeight: number;
  launchPitchRad: number;
  starTargetsM: [number, number, number];
}

export interface BonusBoardDef {
  id: string;
  kind: 'xp' | 'fast_travel';
  value: number;
  position: Vec3;
  heading: number;
  biome: BiomeId;
}

export interface FastTravelPointDef {
  id: string;
  name: string;
  nameZh: string;
  biome: BiomeId;
  position: Vec3;
  heading: number;
  description: string;
}

export interface RaceRacerStanding {
  id: string;
  name: string;
  carId: string;
  isPlayer: boolean;
  position: number;
  lap: number;
  progress: number;
  finished: boolean;
  finishTime: number;
  gapSec: number;
}

export interface RaceState {
  active: boolean;
  eventId: string | null;
  eventType: WorldEventType;
  eventName: string;
  eventNameZh: string;
  phase: 'countdown' | 'running' | 'finished';
  countdownTimer: number;
  elapsedTime: number;
  lap: number;
  totalLaps: number;
  currentCheckpoint: number;
  totalCheckpoints: number;
  position: number;
  totalRacers: number;
  standings: RaceRacerStanding[];
  bestLapTime: number | null;
  currentLapTime: number;
  driftScore: number;
  targetScore: number;
  targetTimeSec: number;
  finishPosition: number;
  rewardCredits: number;
  rewardXp: number;
}

export interface PhotoModeState {
  active: boolean;
  cameraPos: Vec3;
  targetPos: Vec3;
  yaw: number;
  pitch: number;
  distance: number;
  heightOffset: number;
  fov: number;
  roll: number;
  exposure: number;
  contrast: number;
  saturation: number;
  vignette: number;
  bloomBoost: number;
  filterPreset: PhotoFilterPreset;
  hideHud: boolean;
  showRuleOfThirds: boolean;
  weatherOverride: WeatherPresetId | null;
  timeOfDayOverride: number | null;
}

export interface PlayerProfile {
  credits: number;
  xp: number;
  level: number;
  ownedCarIds: string[];
  selectedCarId: string;
  tuningByCar: Record<string, TuningConfig>;
  speedTrapRecords: Record<string, number>;
  driftZoneRecords: Record<string, number>;
  dangerSignRecords: Record<string, number>;
  smashedBoardIds: string[];
  eventBestTimes: Record<string, number>;
  eventBestScores: Record<string, number>;
  totalDistanceKm: number;
  topSpeedKmh: number;
  longestJumpM: number;
  bestSkillChain: number;
}

export interface RadioStationInfo {
  id: RadioStationId;
  name: string;
  trackTitle: string;
  artist: string;
  bpm: number;
  accentColor: string;
}

export interface ToastNotification {
  id: string;
  title: string;
  subtitle: string;
  accent: string;
  stars?: number;
  icon?: string;
  durationSec: number;
}

export interface ActiveZoneBanner {
  kind: 'drift_zone' | 'speed_trap' | 'danger_sign';
  name: string;
  nameZh: string;
  currentValue: number;
  targetStars: [number, number, number];
  unit: string;
  progress: number;
}

export interface HUDState {
  mode: GameMode;
  car: CarSpec;
  vehicle: VehicleState;
  tuning: TuningConfig;
  weather: WeatherPresetId;
  cameraMode: CameraMode;
  skillChain: SkillChainState;
  race: RaceState;
  profile: PlayerProfile;
  radio: RadioStationInfo;
  radioBeatPhase: number;
  aiCars: AICarState[];
  isRewinding: boolean;
  rewindCharge: number;
  nearbyEvent: WorldEventDef | null;
  activeZone: ActiveZoneBanner | null;
  toasts: ToastNotification[];
  fps: number;
  muted: boolean;
  photo: PhotoModeState;
  smashedBoardIds: string[];
}

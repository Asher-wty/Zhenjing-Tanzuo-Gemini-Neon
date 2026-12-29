import type {
  ActiveZoneBanner,
  AICarState,
  PlayerProfile,
  RaceRacerStanding,
  RaceState,
  SkillChainState,
  SkillEvent,
  SkillTier,
  ToastNotification,
  TuningConfig,
  Vec3,
  VehicleState,
  WorldEventDef,
} from '../types';
import type { TrafficVehicleInfo } from '../vehicles/TrafficManager';
import { CARS, createDefaultTuningForCar, getCarById } from '../config/cars';
import {
  BONUS_BOARDS,
  DANGER_SIGNS,
  DRIFT_ZONES,
  EVENTS,
  projectOntoMainLoop,
  ROADS,
  SPEED_TRAPS,
} from '../world/worldMath';

const SAVE_KEY = 'horizon_vi_fuji_apex_save_v1';

export interface GameplayCallbacks {
  onSkillCombo(tier: SkillTier): void;
  onSkillBank(): void;
  onCountdownBeep(go: boolean): void;
  onCheckpoint(): void;
  onSpeedTrapFlash(pos: Vec3): void;
  onBoardSmash(boardId: string, pos: Vec3): void;
  onEventFinish(race: RaceState): void;
}

interface ActiveDriftZoneRun {
  zoneIndex: number;
  enteredFromStart: boolean;
  score: number;
  maxRoadDist: number;
}

interface ActiveJumpRun {
  signIndex: number;
  launchPos: Vec3;
  distanceM: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function xpForLevel(level: number): number {
  return Math.floor(1500 * Math.pow(level, 1.35));
}

function calcStars(value: number, targets: [number, number, number]): number {
  if (value >= targets[2]) return 3;
  if (value >= targets[1]) return 2;
  if (value >= targets[0]) return 1;
  return 0;
}

export class GameplayLoop {
  public profile: PlayerProfile;
  public skillChain: SkillChainState;
  public race: RaceState;
  public activeZone: ActiveZoneBanner | null = null;
  public nearbyEvent: WorldEventDef | null = null;
  public toasts: ToastNotification[] = [];

  private readonly callbacks: GameplayCallbacks;
  private activeEvent: WorldEventDef | null = null;
  private lastCountdownInt = 4;

  // Skill chain accumulators
  private driftSustainedSec = 0;
  private driftPillTimer = 0;
  private speedDemonSec = 0;
  private apexCleanSec = 0;
  private prevAirborne = false;
  private peakAirTime = 0;
  private skillEventCounter = 0;

  // Cooldowns & active PR stunt trackers
  private nearMissCooldowns = new Map<string, number>();
  private speedTrapCooldowns = new Map<string, number>();
  private driftZoneCooldowns = new Map<string, number>();
  private activeDriftZone: ActiveDriftZoneRun | null = null;
  private activeJump: ActiveJumpRun | null = null;
  private wasOnRampSignIdx = -1;
  private toastCounter = 0;
  private saveDebounceTimer = 0;
  private dirtySave = false;

  constructor(callbacks: GameplayCallbacks) {
    this.callbacks = callbacks;
    this.profile = this.loadProfile();
    this.skillChain = {
      activePoints: 0,
      multiplier: 1,
      timer: 0,
      maxTimer: 4.5,
      recentEvents: [],
      totalScore: 0,
      bankFlash: 0,
      brokenFlash: 0,
    };
    this.race = this.createIdleRaceState();
  }

  private createDefaultProfile(): PlayerProfile {
    const tuningByCar: Record<string, TuningConfig> = {};
    for (const car of CARS) {
      tuningByCar[car.id] = createDefaultTuningForCar(car);
    }
    return {
      credits: 120000,
      xp: 0,
      level: 1,
      ownedCarIds: CARS.map((c) => c.id),
      selectedCarId: CARS[0].id,
      tuningByCar,
      speedTrapRecords: {},
      driftZoneRecords: {},
      dangerSignRecords: {},
      smashedBoardIds: [],
      eventBestTimes: {},
      eventBestScores: {},
      totalDistanceKm: 0,
      topSpeedKmh: 0,
      longestJumpM: 0,
      bestSkillChain: 0,
    };
  }

  private loadProfile(): PlayerProfile {
    const base = this.createDefaultProfile();
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      const mergedTuning: Record<string, TuningConfig> = { ...base.tuningByCar };
      if (parsed.tuningByCar) {
        for (const car of CARS) {
          if (parsed.tuningByCar[car.id]) {
            mergedTuning[car.id] = {
              ...mergedTuning[car.id],
              ...parsed.tuningByCar[car.id],
            };
          }
        }
      }
      return {
        ...base,
        ...parsed,
        ownedCarIds: CARS.map((c) => c.id),
        selectedCarId: CARS.some((c) => c.id === parsed.selectedCarId)
          ? (parsed.selectedCarId as string)
          : base.selectedCarId,
        tuningByCar: mergedTuning,
        smashedBoardIds: Array.isArray(parsed.smashedBoardIds)
          ? parsed.smashedBoardIds
          : [],
      };
    } catch {
      return base;
    }
  }

  public saveProfileNow(): void {
    this.dirtySave = false;
    this.saveDebounceTimer = 0;
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(this.profile));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  private scheduleSave(): void {
    this.dirtySave = true;
    this.saveDebounceTimer = 1.2;
  }

  public getTuningForCar(carId: string): TuningConfig {
    if (!this.profile.tuningByCar[carId]) {
      this.profile.tuningByCar[carId] = createDefaultTuningForCar(getCarById(carId));
    }
    return this.profile.tuningByCar[carId];
  }

  public setSelectedCar(carId: string): void {
    if (CARS.some((c) => c.id === carId)) {
      this.profile.selectedCarId = carId;
      this.scheduleSave();
    }
  }

  public setCarTuning(carId: string, tuning: TuningConfig): void {
    this.profile.tuningByCar[carId] = { ...tuning };
    this.scheduleSave();
  }

  public pushToast(
    title: string,
    subtitle: string,
    accent = '#ff2e88',
    stars?: number,
    durationSec = 4.0
  ): void {
    const toast: ToastNotification = {
      id: `toast_${++this.toastCounter}`,
      title,
      subtitle,
      accent,
      stars,
      durationSec,
    };

    // Deduplicate rapid consecutive toasts of the same category (weather, fast travel, radio, etc.)
    const categoryKey = this.extractToastCategory(title, subtitle);
    const existingIdx = this.toasts.findIndex(
      (t) => this.extractToastCategory(t.title, t.subtitle) === categoryKey
    );
    if (existingIdx >= 0) {
      this.toasts[existingIdx] = toast;
    } else {
      this.toasts.push(toast);
    }

    // Keep top-right HUD razor-clean: max 2 simultaneous toasts
    while (this.toasts.length > 2) {
      this.toasts.shift();
    }
  }

  private extractToastCategory(title: string, subtitle: string): string {
    if (title.startsWith('FAST TRAVEL')) return 'fast_travel';
    if (title.startsWith('RADIO')) return 'radio';
    if (subtitle.includes('GRIP')) return 'weather';
    if (title.startsWith('BONUS BOARD')) return 'bonus_board';
    return title;
  }

  private createIdleRaceState(): RaceState {
    return {
      active: false,
      eventId: null,
      eventType: 'race',
      eventName: '',
      eventNameZh: '',
      phase: 'countdown',
      countdownTimer: 0,
      elapsedTime: 0,
      lap: 1,
      totalLaps: 1,
      currentCheckpoint: 0,
      totalCheckpoints: 0,
      position: 1,
      totalRacers: 1,
      standings: [],
      bestLapTime: null,
      currentLapTime: 0,
      driftScore: 0,
      targetScore: 0,
      targetTimeSec: 0,
      finishPosition: 1,
      rewardCredits: 0,
      rewardXp: 0,
    };
  }

  public getActiveEvent(): WorldEventDef | null {
    return this.activeEvent;
  }

  public startEvent(eventId: string): WorldEventDef | null {
    const def = EVENTS.find((e) => e.id === eventId) ?? null;
    if (!def) return null;

    this.activeEvent = def;
    this.activeDriftZone = null;
    this.activeJump = null;
    this.activeZone = null;
    this.lastCountdownInt = 4;

    this.race = {
      active: true,
      eventId: def.id,
      eventType: def.type,
      eventName: def.name,
      eventNameZh: def.nameZh,
      phase: 'countdown',
      countdownTimer: 3.2,
      elapsedTime: 0,
      lap: 1,
      totalLaps: def.laps,
      currentCheckpoint: 1 % def.checkpoints.length,
      totalCheckpoints: def.checkpoints.length,
      position: def.type === 'race' ? 8 : 1,
      totalRacers: def.type === 'race' ? 8 : 1,
      standings: [],
      bestLapTime: null,
      currentLapTime: 0,
      driftScore: 0,
      targetScore: def.targetScore ?? 0,
      targetTimeSec: def.targetTimeSec ?? 0,
      finishPosition: 1,
      rewardCredits: def.rewardCredits,
      rewardXp: def.rewardXp,
    };

    return def;
  }

  public abandonEvent(): void {
    this.activeEvent = null;
    this.race = this.createIdleRaceState();
  }

  private awardXpAndCredits(xp: number, credits: number): void {
    this.profile.xp += Math.round(xp);
    this.profile.credits += Math.round(credits);
    while (this.profile.xp >= xpForLevel(this.profile.level)) {
      this.profile.xp -= xpForLevel(this.profile.level);
      this.profile.level++;
      this.pushToast(
        `HORIZON LEVEL ${this.profile.level}!`,
        `地平线等级提升 · +25,000 CR`,
        '#ffb800',
        undefined,
        4.5
      );
      this.profile.credits += 25000;
    }
    this.scheduleSave();
  }

  public addSkillEvent(
    label: string,
    labelZh: string,
    points: number,
    tier: SkillTier
  ): void {
    const ev: SkillEvent = {
      id: `sk_${++this.skillEventCounter}`,
      label,
      labelZh,
      points,
      tier,
      timestamp: performance.now(),
    };
    this.skillChain.activePoints += points;
    this.skillChain.timer = this.skillChain.maxTimer;
    const multBump =
      tier === 'ultimate' ? 0.6 : tier === 'awesome' ? 0.45 : tier === 'great' ? 0.3 : 0.2;
    this.skillChain.multiplier = clamp(
      Math.round((this.skillChain.multiplier + multBump) * 10) / 10,
      1.0,
      10.0
    );
    this.skillChain.recentEvents.push(ev);
    if (this.skillChain.recentEvents.length > 5) {
      this.skillChain.recentEvents.shift();
    }
    this.callbacks.onSkillCombo(tier);
  }

  public handleCollision(intensity: number): void {
    if (intensity > 0.56 && this.skillChain.activePoints > 280) {
      this.skillChain.activePoints = 0;
      this.skillChain.multiplier = 1.0;
      this.skillChain.timer = 0;
      this.skillChain.recentEvents = [];
      this.skillChain.brokenFlash = 1.0;
    }
  }

  public update(
    dt: number,
    state: VehicleState,
    traffic: readonly TrafficVehicleInfo[],
    aiCars: readonly AICarState[],
    isFreeroam: boolean
  ): void {
    // Update toast TTLs
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].durationSec -= dt;
      if (this.toasts[i].durationSec <= 0) {
        this.toasts.splice(i, 1);
      }
    }

    // Debounced save flush
    if (this.dirtySave) {
      this.saveDebounceTimer -= dt;
      if (this.saveDebounceTimer <= 0) {
        this.saveProfileNow();
      }
    }

    // Cooldown map decay
    for (const [k, t] of this.nearMissCooldowns) {
      if (t - dt <= 0) this.nearMissCooldowns.delete(k);
      else this.nearMissCooldowns.set(k, t - dt);
    }
    for (const [k, t] of this.speedTrapCooldowns) {
      if (t - dt <= 0) this.speedTrapCooldowns.delete(k);
      else this.speedTrapCooldowns.set(k, t - dt);
    }
    for (const [k, t] of this.driftZoneCooldowns) {
      if (t - dt <= 0) this.driftZoneCooldowns.delete(k);
      else this.driftZoneCooldowns.set(k, t - dt);
    }

    // Track lifetime profile telemetry
    if (state.speedKmh > 1) {
      this.profile.totalDistanceKm += (state.speedKmh / 3600) * dt;
    }
    if (state.speedKmh > this.profile.topSpeedKmh) {
      this.profile.topSpeedKmh = Math.round(state.speedKmh);
    }

    // Skill Chain updates
    this.updateSkillChain(dt, state, traffic);

    // Event progression OR Freeroam PR stunts + nearby event gate detection
    if (this.activeEvent && this.race.active) {
      this.nearbyEvent = null;
      this.updateActiveEvent(dt, state, aiCars);
    } else if (isFreeroam) {
      this.updateNearbyEvent(state);
      this.updateBonusBoards(state);
      this.updateSpeedTraps(state);
      this.updateDriftZones(dt, state);
      this.updateDangerSigns(dt, state);
    }
  }

  private updateSkillChain(
    dt: number,
    state: VehicleState,
    traffic: readonly TrafficVehicleInfo[]
  ): void {
    this.skillChain.bankFlash = Math.max(0, this.skillChain.bankFlash - dt * 1.4);
    this.skillChain.brokenFlash = Math.max(0, this.skillChain.brokenFlash - dt * 1.6);

    // 1. Continuous Drift accumulation
    if (state.isDrifting && state.speedKmh > 38 && Math.abs(state.driftAngleDeg) > 11) {
      const rate = Math.max(220, state.driftScoreRate || state.speedKmh * 6.5);
      this.skillChain.activePoints += rate * dt;
      this.skillChain.timer = this.skillChain.maxTimer;
      this.driftSustainedSec += dt;
      this.driftPillTimer += dt;

      if (this.driftPillTimer >= 2.0) {
        this.driftPillTimer = 0;
        if (this.driftSustainedSec > 6.5) {
          this.addSkillEvent('ULTIMATE DRIFT', '巅峰漂移', 1500, 'ultimate');
        } else if (this.driftSustainedSec > 4.2) {
          this.addSkillEvent('AWESOME DRIFT', '极限漂移', 1000, 'awesome');
        } else if (this.driftSustainedSec > 2.2) {
          this.addSkillEvent('GREAT DRIFT', '精彩漂移', 600, 'great');
        } else {
          this.addSkillEvent('DRIFT', '漂移过弯', 350, 'normal');
        }
      }
    } else {
      this.driftSustainedSec = Math.max(0, this.driftSustainedSec - dt * 1.8);
      this.driftPillTimer = 0;
    }

    // 2. Speed Demon
    if (state.speedKmh > 235 && !state.airborne) {
      this.speedDemonSec += dt;
      this.skillChain.activePoints += state.speedKmh * 1.4 * dt;
      this.skillChain.timer = this.skillChain.maxTimer;
      if (this.speedDemonSec >= 2.6) {
        this.speedDemonSec = 0;
        if (state.speedKmh > 315) {
          this.addSkillEvent('ULTIMATE SPEED', '音速疾驰', 1400, 'ultimate');
        } else if (state.speedKmh > 275) {
          this.addSkillEvent('AWESOME SPEED', '超速狂飙', 900, 'awesome');
        } else {
          this.addSkillEvent('SPEED DEMON', '极速狂飙', 500, 'great');
        }
      }
    } else {
      this.speedDemonSec = 0;
    }

    // 3. Clean Apex Cornering
    if (
      !state.isDrifting &&
      !state.airborne &&
      state.speedKmh > 135 &&
      Math.abs(state.gForceLat) > 1.05 &&
      state.distFromRoad < 9
    ) {
      this.apexCleanSec += dt;
      if (this.apexCleanSec >= 2.3) {
        this.apexCleanSec = 0;
        this.addSkillEvent('CLEAN APEX', '完美走线', 650, 'great');
      }
    } else {
      this.apexCleanSec = 0;
    }

    // 4. Airborne / Mega Jump landing
    if (state.airborne) {
      this.peakAirTime = Math.max(this.peakAirTime, state.airTime);
    } else if (this.prevAirborne && this.peakAirTime > 0.58) {
      if (this.peakAirTime > 1.75) {
        this.addSkillEvent('ULTIMATE AIR', '天际腾跃', 1600, 'ultimate');
      } else if (this.peakAirTime > 1.15) {
        this.addSkillEvent('AWESOME AIR', '极限飞跃', 1000, 'awesome');
      } else {
        this.addSkillEvent('AIRBORNE', '腾空飞跃', 550, 'great');
      }
      this.peakAirTime = 0;
    } else if (!state.airborne) {
      this.peakAirTime = 0;
    }
    this.prevAirborne = state.airborne;

    // 5. Near Miss past live Japanese traffic
    if (state.speedKmh > 110 && traffic.length > 0) {
      for (let i = 0; i < traffic.length; i++) {
        const tv = traffic[i];
        if (this.nearMissCooldowns.has(tv.id)) continue;
        const dx = state.position.x - tv.position.x;
        const dz = state.position.z - tv.position.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < 25 && distSq > 4.0) {
          this.nearMissCooldowns.set(tv.id, 4.0);
          if (state.speedKmh > 220) {
            this.addSkillEvent('ULTIMATE NEAR MISS', '刀锋擦肩', 1200, 'ultimate');
          } else {
            this.addSkillEvent('NEAR MISS', '擦肩而过', 600, 'great');
          }
        }
      }
    }

    // 6. Bank active Skill Chain when grace timer expires
    if (this.skillChain.activePoints > 0) {
      this.skillChain.timer -= dt;
      if (this.skillChain.timer <= 0) {
        const banked = Math.round(
          this.skillChain.activePoints * this.skillChain.multiplier
        );
        this.skillChain.totalScore += banked;
        this.skillChain.activePoints = 0;
        this.skillChain.multiplier = 1.0;
        this.skillChain.timer = 0;
        this.skillChain.recentEvents = [];
        this.skillChain.bankFlash = 1.0;

        if (banked > this.profile.bestSkillChain) {
          this.profile.bestSkillChain = banked;
        }
        this.awardXpAndCredits(banked * 0.14, banked * 0.22);
        this.callbacks.onSkillBank();
      }
    }
  }

  private updateNearbyEvent(state: VehicleState): void {
    let closest: WorldEventDef | null = null;
    let bestDistSq = 46 * 46;
    for (let i = 0; i < EVENTS.length; i++) {
      const ev = EVENTS[i];
      const dx = state.position.x - ev.startPos.x;
      const dz = state.position.z - ev.startPos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        closest = ev;
      }
    }
    this.nearbyEvent = closest;
  }

  private updateBonusBoards(state: VehicleState): void {
    for (let i = 0; i < BONUS_BOARDS.length; i++) {
      const b = BONUS_BOARDS[i];
      if (this.profile.smashedBoardIds.includes(b.id)) continue;
      const dx = state.position.x - b.position.x;
      const dy = state.position.y - b.position.y;
      const dz = state.position.z - b.position.z;
      if (dx * dx + dz * dz < 4.5 * 4.5 && Math.abs(dy) < 4.0) {
        this.profile.smashedBoardIds.push(b.id);
        this.callbacks.onBoardSmash(b.id, b.position);
        this.addSkillEvent(
          b.kind === 'fast_travel' ? 'FAST TRAVEL BOARD' : 'XP BONUS BOARD',
          '击碎奖励牌',
          b.value,
          'awesome'
        );
        this.awardXpAndCredits(b.value, b.value * 1.5);
        this.pushToast(
          `BONUS BOARD SMASHED (${this.profile.smashedBoardIds.length}/${BONUS_BOARDS.length})`,
          `奖励牌击碎 · +${b.value} XP · +${Math.round(b.value * 1.5)} CR`,
          '#a855f7'
        );
      }
    }
  }

  private updateSpeedTraps(state: VehicleState): void {
    for (let i = 0; i < SPEED_TRAPS.length; i++) {
      const trap = SPEED_TRAPS[i];
      if (this.speedTrapCooldowns.has(trap.id)) continue;
      const dx = state.position.x - trap.position.x;
      const dz = state.position.z - trap.position.z;
      const radius = trap.width * 0.68;
      if (dx * dx + dz * dz <= radius * radius && state.speedKmh > 75) {
        this.speedTrapCooldowns.set(trap.id, 10.0);
        const speed = Math.round(state.speedKmh);
        const stars = calcStars(speed, trap.starTargetsKmh);
        const prevBest = this.profile.speedTrapRecords[trap.id] ?? 0;
        const isPb = speed > prevBest;
        if (isPb) {
          this.profile.speedTrapRecords[trap.id] = speed;
        }
        this.callbacks.onSpeedTrapFlash(trap.position);
        this.awardXpAndCredits(600 + stars * 450, 1500 + stars * 1800);
        this.pushToast(
          `${trap.nameZh} · ${speed} KM/H`,
          isPb ? `新纪录 NEW PB · ${trap.name}` : `${trap.name} · 最高 ${prevBest} KM/H`,
          '#00e5ff',
          stars
        );
      }
    }
  }

  private updateDriftZones(dt: number, state: VehicleState): void {
    if (this.activeDriftZone) {
      const zone = DRIFT_ZONES[this.activeDriftZone.zoneIndex];
      // Accumulate live drift points inside zone
      if (state.isDrifting && state.speedKmh > 30) {
        const rate = Math.max(
          420,
          Math.abs(state.driftAngleDeg) * state.speedKmh * 0.42
        );
        this.activeDriftZone.score += rate * dt;
      }

      const road = ROADS[zone.roadId];
      // Progress calculation from startPos to endPos
      const startP = this.activeDriftZone.enteredFromStart ? zone.startPos : zone.endPos;
      const endP = this.activeDriftZone.enteredFromStart ? zone.endPos : zone.startPos;
      const totalSpan = Math.hypot(endP.x - startP.x, endP.z - startP.z) || 1;
      const remDist = Math.hypot(state.position.x - endP.x, state.position.z - endP.z);
      const progress = clamp(1 - remDist / totalSpan, 0, 1);

      this.activeZone = {
        kind: 'drift_zone',
        name: zone.name,
        nameZh: zone.nameZh,
        currentValue: Math.round(this.activeDriftZone.score),
        targetStars: zone.starTargetsPts,
        unit: 'PTS',
        progress,
      };

      // Finish when crossing exit gate
      if (remDist < 24) {
        const finalScore = Math.round(this.activeDriftZone.score);
        const stars = calcStars(finalScore, zone.starTargetsPts);
        const prevBest = this.profile.driftZoneRecords[zone.id] ?? 0;
        if (finalScore > prevBest) {
          this.profile.driftZoneRecords[zone.id] = finalScore;
        }
        this.driftZoneCooldowns.set(zone.id, 10.0);
        this.activeDriftZone = null;
        this.activeZone = null;
        this.awardXpAndCredits(800 + stars * 600, 2000 + stars * 2200);
        this.callbacks.onSkillBank();
        this.pushToast(
          `${zone.nameZh} · ${finalScore.toLocaleString()} PTS`,
          finalScore > prevBest ? `漂移区新纪录 · ${zone.name}` : zone.name,
          '#ff2e88',
          stars
        );
        return;
      }

      // Cancel if car wanders far off-road
      if (state.distFromRoad > 45 && road) {
        this.activeDriftZone = null;
        this.activeZone = null;
        this.driftZoneCooldowns.set(zone.id, 4.0);
      }
      return;
    }

    // Check zone entry gates (bi-directional!)
    for (let i = 0; i < DRIFT_ZONES.length; i++) {
      const zone = DRIFT_ZONES[i];
      if (this.driftZoneCooldowns.has(zone.id)) continue;
      const dStart = Math.hypot(
        state.position.x - zone.startPos.x,
        state.position.z - zone.startPos.z
      );
      const dEnd = Math.hypot(
        state.position.x - zone.endPos.x,
        state.position.z - zone.endPos.z
      );
      if (dStart < 20 || dEnd < 20) {
        this.activeDriftZone = {
          zoneIndex: i,
          enteredFromStart: dStart <= dEnd,
          score: 0,
          maxRoadDist: 0,
        };
        this.callbacks.onCheckpoint();
        break;
      }
    }
  }

  private updateDangerSigns(_dt: number, state: VehicleState): void {
    // Check if currently on any ramp
    let onSignIdx = -1;
    for (let i = 0; i < DANGER_SIGNS.length; i++) {
      const ds = DANGER_SIGNS[i];
      const dx = state.position.x - ds.position.x;
      const dz = state.position.z - ds.position.z;
      if (dx * dx + dz * dz < (ds.length + 8) * (ds.length + 8)) {
        if (state.wheels.some((w) => w.surfaceType === 'ramp')) {
          onSignIdx = i;
        }
      }
    }

    if (onSignIdx >= 0) {
      this.wasOnRampSignIdx = onSignIdx;
    }

    // Transition from ramp into airborne jump!
    if (!this.activeJump && state.airborne && this.wasOnRampSignIdx >= 0) {
      this.activeJump = {
        signIndex: this.wasOnRampSignIdx,
        launchPos: { ...state.position },
        distanceM: 0,
      };
      this.wasOnRampSignIdx = -1;
      this.callbacks.onCheckpoint();
    }

    if (this.activeJump) {
      const ds = DANGER_SIGNS[this.activeJump.signIndex];
      const dist = Math.hypot(
        state.position.x - this.activeJump.launchPos.x,
        state.position.z - this.activeJump.launchPos.z
      );
      this.activeJump.distanceM = Math.max(this.activeJump.distanceM, dist);

      this.activeZone = {
        kind: 'danger_sign',
        name: ds.name,
        nameZh: ds.nameZh,
        currentValue: Math.round(this.activeJump.distanceM),
        targetStars: ds.starTargetsM,
        unit: 'M',
        progress: clamp(this.activeJump.distanceM / ds.starTargetsM[2], 0, 1),
      };

      if (!state.airborne && this.activeJump.distanceM > 14) {
        const finalM = Math.round(this.activeJump.distanceM);
        const stars = calcStars(finalM, ds.starTargetsM);
        const prevBest = this.profile.dangerSignRecords[ds.id] ?? 0;
        if (finalM > prevBest) {
          this.profile.dangerSignRecords[ds.id] = finalM;
        }
        if (finalM > this.profile.longestJumpM) {
          this.profile.longestJumpM = finalM;
        }
        this.activeJump = null;
        this.activeZone = null;
        this.awardXpAndCredits(700 + stars * 550, 1800 + stars * 2000);
        this.callbacks.onSkillBank();
        this.pushToast(
          `${ds.nameZh} · ${finalM} M!`,
          finalM > prevBest ? `危险标志新纪录 · ${ds.name}` : ds.name,
          '#ffb800',
          stars
        );
      } else if (!state.airborne) {
        this.activeJump = null;
        this.activeZone = null;
      }
    }
  }

  private updateActiveEvent(
    dt: number,
    state: VehicleState,
    aiCars: readonly AICarState[]
  ): void {
    const ev = this.activeEvent;
    if (!ev) return;

    if (this.race.phase === 'countdown') {
      if (ev.type === 'race') {
        this.updateRaceStandings(ev, state, aiCars);
      }
      this.race.countdownTimer -= dt;
      const currentInt = Math.ceil(this.race.countdownTimer);
      if (currentInt < this.lastCountdownInt && currentInt >= 1 && currentInt <= 3) {
        this.lastCountdownInt = currentInt;
        this.callbacks.onCountdownBeep(false);
      }
      if (this.race.countdownTimer <= 0) {
        this.race.countdownTimer = 0;
        this.race.phase = 'running';
        this.callbacks.onCountdownBeep(true);
      }
      return;
    }

    if (this.race.phase === 'finished') {
      return;
    }

    // Running race / drift / time_attack
    this.race.elapsedTime += dt;
    this.race.currentLapTime += dt;

    // Accumulate drift score in Drift Battle events
    if (ev.type === 'drift' && state.isDrifting && state.speedKmh > 30) {
      const rate = Math.max(
        480,
        Math.abs(state.driftAngleDeg) * state.speedKmh * 0.45
      );
      this.race.driftScore += rate * dt;
    }

    // Check active checkpoint gate
    const cp = ev.checkpoints[this.race.currentCheckpoint];
    if (cp) {
      const dx = state.position.x - cp.position.x;
      const dz = state.position.z - cp.position.z;
      const triggerR = cp.width * 0.78;
      if (dx * dx + dz * dz <= triggerR * triggerR) {
        this.callbacks.onCheckpoint();
        const isCircuitLoop = ev.type === 'race' && ROADS[ev.roadId].closed;

        if (isCircuitLoop) {
          const crossedIdx = this.race.currentCheckpoint;
          this.race.currentCheckpoint = (crossedIdx + 1) % ev.checkpoints.length;
          // Completed a full lap when actually crossing Checkpoint 0 (Start/Finish line)
          if (crossedIdx === 0) {
            if (
              this.race.bestLapTime === null ||
              this.race.currentLapTime < this.race.bestLapTime
            ) {
              this.race.bestLapTime = this.race.currentLapTime;
            }
            this.race.currentLapTime = 0;
            if (this.race.lap >= ev.laps) {
              this.finishActiveEvent(ev);
              return;
            } else {
              this.race.lap++;
              this.pushToast(
                `LAP ${this.race.lap} / ${ev.laps}`,
                `最终圈冲刺 · FINAL LAP!`,
                '#00e5ff',
                undefined,
                3.0
              );
            }
          }
        } else {
          // Point-to-point sprint or touge drift battle
          if (this.race.currentCheckpoint >= ev.checkpoints.length - 1) {
            this.finishActiveEvent(ev);
            return;
          } else {
            this.race.currentCheckpoint++;
          }
        }
      }
    }

    // Compute live player & AI standings
    if (ev.type === 'race') {
      this.updateRaceStandings(ev, state, aiCars);
    }
  }

  private updateRaceStandings(
    ev: WorldEventDef,
    state: VehicleState,
    aiCars: readonly AICarState[]
  ): void {
    const proj = projectOntoMainLoop(state.position.x, state.position.z);
    const startOffset = ev.checkpoints[0]?.splineT ?? 0;
    const rawT = ((proj.t - startOffset) % 1 + 1) % 1;

    // Prevent spline wrap-around near the start/finish line from faking 100% or 0% progress
    let lapProgress = rawT;
    if (
      (this.race.currentCheckpoint === 1 || this.race.currentCheckpoint === 2) &&
      rawT > 0.85
    ) {
      lapProgress = 0;
    } else if (
      (this.race.currentCheckpoint === 0 ||
        this.race.currentCheckpoint >= ev.checkpoints.length - 2) &&
      rawT < 0.15
    ) {
      lapProgress = 0.995;
    }

    const playerProgress = (this.race.lap - 1) + lapProgress;

    const standings: RaceRacerStanding[] = [
      {
        id: 'player',
        name: 'YOU (APEX)',
        carId: this.profile.selectedCarId,
        isPlayer: true,
        position: 1,
        lap: this.race.lap,
        progress: playerProgress,
        finished: false,
        finishTime: 0,
        gapSec: 0,
      },
    ];

    for (let i = 0; i < aiCars.length; i++) {
      const ai = aiCars[i];
      standings.push({
        id: ai.id,
        name: ai.name,
        carId: ai.carId,
        isPlayer: false,
        position: 1,
        lap: ai.lap,
        progress: ai.raceProgress,
        finished: ai.finished,
        finishTime: ai.finishTime,
        gapSec: 0,
      });
    }

    standings.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });

    const leaderProg = standings[0]?.progress ?? playerProgress;
    for (let i = 0; i < standings.length; i++) {
      standings[i].position = i + 1;
      standings[i].gapSec = Math.max(0, (leaderProg - standings[i].progress) * 75);
      if (standings[i].isPlayer) {
        this.race.position = i + 1;
      }
    }
    this.race.standings = standings;
    this.race.totalRacers = standings.length;
  }

  private finishActiveEvent(ev: WorldEventDef): void {
    this.race.phase = 'finished';
    this.race.finishPosition = this.race.position;

    let multiplier = 1.0;
    let stars = 3;
    if (ev.type === 'race') {
      multiplier =
        this.race.finishPosition === 1
          ? 1.0
          : this.race.finishPosition === 2
            ? 0.78
            : this.race.finishPosition === 3
              ? 0.62
              : 0.4;
      stars =
        this.race.finishPosition === 1 ? 3 : this.race.finishPosition <= 3 ? 2 : 1;
      const prevTime = this.profile.eventBestTimes[ev.id];
      if (!prevTime || this.race.elapsedTime < prevTime) {
        this.profile.eventBestTimes[ev.id] = this.race.elapsedTime;
      }
    } else if (ev.type === 'drift') {
      const score = Math.round(this.race.driftScore);
      const target = ev.targetScore ?? 45000;
      stars = score >= target ? 3 : score >= target * 0.65 ? 2 : 1;
      multiplier = stars === 3 ? 1.0 : stars === 2 ? 0.7 : 0.45;
      const prevScore = this.profile.eventBestScores[ev.id] ?? 0;
      if (score > prevScore) {
        this.profile.eventBestScores[ev.id] = score;
      }
    } else if (ev.type === 'time_attack') {
      const target = ev.targetTimeSec ?? 48;
      stars =
        this.race.elapsedTime <= target
          ? 3
          : this.race.elapsedTime <= target * 1.18
            ? 2
            : 1;
      multiplier = stars === 3 ? 1.0 : stars === 2 ? 0.72 : 0.45;
      const prevTime = this.profile.eventBestTimes[ev.id];
      if (!prevTime || this.race.elapsedTime < prevTime) {
        this.profile.eventBestTimes[ev.id] = this.race.elapsedTime;
      }
    }

    this.race.rewardCredits = Math.round(ev.rewardCredits * multiplier);
    this.race.rewardXp = Math.round(ev.rewardXp * multiplier);
    this.awardXpAndCredits(this.race.rewardXp, this.race.rewardCredits);
    this.saveProfileNow();

    this.pushToast(
      `${ev.nameZh} COMPLETE!`,
      `+${this.race.rewardCredits.toLocaleString()} CR · +${this.race.rewardXp.toLocaleString()} XP`,
      '#ffb800',
      stars,
      5.5
    );
    this.callbacks.onEventFinish(this.race);
  }
}

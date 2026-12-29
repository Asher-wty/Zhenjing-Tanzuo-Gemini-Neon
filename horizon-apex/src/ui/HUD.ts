import './styles.css';
import type {
  ActiveZoneBanner,
  BiomeId,
  CameraMode,
  HUDState,
  PhotoModeState,
  RaceState,
  TuningConfig,
  WeatherPresetId,
  WorldEventDef,
} from '../types';
import { Minimap } from './Minimap';
import { HorizonMenus } from './Menus';
import { PhotoModeUI, type UILang } from './PhotoModeUI';

export interface UICallbacks {
  onStartGame(): void;
  onSelectCar(carId: string): void;
  onUpdateTuning(tuning: TuningConfig): void;
  onSetWeather(preset: WeatherPresetId): void;
  onCycleCamera(): void;
  onCycleRadio(): void;
  onToggleMute(): void;
  onStartEvent(eventId: string): void;
  onAbandonEvent(): void;
  onFastTravel(pointId: string): void;
  onCloseOverlay(): void;
  onOpenGarage(): void;
  onOpenMap(): void;
  onOpenPhotoMode(): void;
  onUpdatePhotoState(patch: Partial<PhotoModeState>): void;
  onCapturePhoto(): void;
  onResetCar(): void;
}

const WEATHER_ORDER: WeatherPresetId[] = [
  'sakura_sunset',
  'midnight_rain',
  'fuji_dawn',
  'alpine_noon',
  'cyber_typhoon',
];

const WEATHER_META: Record<WeatherPresetId, { icon: string; zh: string; en: string }> = {
  sakura_sunset: { icon: '🌸', zh: '樱花日落', en: 'Sakura Sunset' },
  midnight_rain: { icon: '🌧', zh: '午夜暴雨', en: 'Midnight Rain' },
  fuji_dawn: { icon: '🌅', zh: '富士破晓', en: 'Fuji Dawn' },
  alpine_noon: { icon: '☀️', zh: '晴空正午', en: 'Alpine Noon' },
  cyber_typhoon: { icon: '⚡', zh: '赛博台风', en: 'Cyber Typhoon' },
};

const BIOME_META: Record<BiomeId, { zh: string; en: string; roadZh: string; roadEn: string; color: string }> = {
  festival: {
    zh: '地平线嘉年华主场',
    en: 'HORIZON FESTIVAL ARENA',
    roadZh: '富士地平线主直道',
    roadEn: 'FUJI GRAND STRAIGHT',
    color: '#ff2e88',
  },
  wangan: {
    zh: '首都高湾岸跨海线',
    en: 'SHUTO WANGAN EXPRESSWAY',
    roadZh: '东京湾跨海悬索桥',
    roadEn: 'TOKYO BAY BRIDGE',
    color: '#00e5ff',
  },
  hakone: {
    zh: '箱根樱花山道',
    en: 'HAKONE SAKURA TOUGE',
    roadZh: '富士五连发夹弯',
    roadEn: 'MT. FUJI HAIRPINS',
    color: '#ff7eb8',
  },
  kyoto: {
    zh: '京都竹林鸟居谷',
    en: 'KYOTO TORII VALLEY',
    roadZh: '千本鸟居竹林S弯',
    roadEn: 'BAMBOO CORRIDOR',
    color: '#1ef29b',
  },
};

const CAMERA_LABELS: Record<CameraMode, { zh: string; en: string }> = {
  chase_far: { zh: '远距追尾', en: 'CHASE FAR' },
  chase_close: { zh: '近距追尾', en: 'CHASE CLOSE' },
  hood: { zh: '引擎盖', en: 'HOOD CAM' },
  bumper: { zh: '前杠低空', en: 'BUMPER' },
  cockpit: { zh: '驾驶舱', en: 'COCKPIT' },
};

const INTRO_TAGLINES: Array<{ zh: string; en: string }> = [
  {
    zh: '箱根樱花五连发夹弯 · 360° 富士山绝景开放世界',
    en: 'HAKONE SAKURA HAIRPINS · PANORAMIC MT. FUJI OPEN WORLD',
  },
  {
    zh: '首都高湾岸跨海悬索桥 · 突破 380 KM/H 氮气极速',
    en: 'SHUTO WANGAN BAY BRIDGE · 380 KM/H NITROUS EXPRESSWAY',
  },
  {
    zh: '五台传奇 JDM 战神与超跑 · 实时 3D 涂装与姿态调校',
    en: '5 ICONIC JDM LEGENDS & HYPERCARS · LIVE 3D TUNING SHOWCASE',
  },
  {
    zh: '动态五重气象光影 · 樱花飘落与午夜暴雨赛博霓虹',
    en: '5 DYNAMIC WEATHER PRESETS · FALLING SAKURA TO CYBER TYPHOON',
  },
];

function ordinal(n: number): string {
  const s = ['TH', 'ST', 'ND', 'RD'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(2)}`;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class HorizonHUD {
  private readonly root: HTMLElement;
  private readonly container: HTMLElement;
  private readonly callbacks: UICallbacks;

  private lang: UILang = 'zh';
  private telemetryOpen = false;
  private currentMode: HUDState['mode'] = 'intro';
  private lastWeather: WeatherPresetId = 'sakura_sunset';
  private lastNearbyEvent: WorldEventDef | null = null;
  private lastFinishedEventId: string | null = null;

  // Sub-views
  private readonly minimap: Minimap;
  private readonly menus: HorizonMenus;
  private readonly photoUI: PhotoModeUI;

  // --- Intro DOM ---
  private readonly introEl: HTMLElement;
  private readonly introKickerEl: HTMLElement;
  private readonly introZhEl: HTMLElement;
  private readonly introTaglineEl: HTMLElement;
  private readonly introWeatherBtn: HTMLButtonElement;
  private readonly introLangBtn: HTMLButtonElement;
  private readonly introCarKicker: HTMLElement;
  private readonly introCarName: HTMLElement;
  private readonly introCarSub: HTMLElement;
  private readonly introCarSpecs: HTMLElement;
  private readonly introEnterLabel: HTMLElement;
  private readonly introEnterSub: HTMLElement;
  private readonly introControlsEl: HTMLElement;
  private introTaglineIdx = 0;
  private introTaglineTimer = 0;

  // --- Driving HUD DOM ---
  private readonly hudEl: HTMLElement;
  private readonly biomeCardEl: HTMLElement;
  private readonly biomeDotEl: HTMLElement;
  private readonly biomeMainEl: HTMLElement;
  private readonly biomeSubEl: HTMLElement;
  private readonly weatherPillBtn: HTMLButtonElement;
  private readonly langPillBtn: HTMLButtonElement;
  private readonly levelEl: HTMLElement;
  private readonly xpFillEl: HTMLElement;
  private readonly creditsEl: HTMLElement;
  private readonly fpsEl: HTMLElement;

  // Radio DOM
  private readonly radioEl: HTMLElement;
  private readonly radioBars: HTMLElement[] = [];
  private readonly radioStationEl: HTMLElement;
  private readonly radioTrackEl: HTMLElement;
  private readonly radioArtistEl: HTMLElement;
  private readonly radioMuteBtn: HTMLButtonElement;

  // Event & Skill Chain DOM
  private readonly eventStripEl: HTMLElement;
  private readonly evLeftLbl: HTMLElement;
  private readonly evLeftVal: HTMLElement;
  private readonly evCenterTitle: HTMLElement;
  private readonly evProgressFill: HTMLElement;
  private readonly evCenterSub: HTMLElement;
  private readonly evRightLbl: HTMLElement;
  private readonly evRightVal: HTMLElement;
  private readonly evAbandonBtn: HTMLButtonElement;

  private readonly skillWrapEl: HTMLElement;
  private readonly skillMultEl: HTMLElement;
  private readonly skillMultSpan: HTMLElement;
  private readonly skillPointsEl: HTMLElement;
  private readonly skillStatusEl: HTMLElement;
  private readonly skillTimerFill: HTMLElement;
  private readonly skillPillsEl: HTMLElement;

  private readonly zoneBannerEl: HTMLElement;
  private readonly zoneNameEl: HTMLElement;
  private readonly zoneValEl: HTMLElement;
  private readonly zoneFillEl: HTMLElement;
  private readonly zoneStarsEl: HTMLElement;

  private readonly countdownEl: HTMLElement;
  private readonly countdownNumEl: HTMLElement;
  private readonly countdownSubEl: HTMLElement;
  private goBannerTimer = 0;
  private prevRacePhase: RaceState['phase'] | null = null;

  private readonly podiumBackdropEl: HTMLElement;
  private readonly podiumKickerEl: HTMLElement;
  private readonly podiumTitleEl: HTMLElement;
  private readonly podiumRankEl: HTMLElement;
  private readonly podiumMetricsEl: HTMLElement;
  private readonly podiumStandingsEl: HTMLElement;
  private readonly podiumRetryBtn: HTMLButtonElement;
  private readonly podiumFreeRoamBtn: HTMLButtonElement;

  private readonly toastStackEl: HTMLElement;
  private readonly minimapRoadEl: HTMLElement;
  private readonly minimapElevEl: HTMLElement;

  private readonly eventPromptEl: HTMLElement;
  private readonly eventPromptTextEl: HTMLElement;
  private readonly dockButtons: Map<string, HTMLButtonElement> = new Map();

  private readonly rewindOverlayEl: HTMLElement;
  private readonly rewindTextEl: HTMLElement;

  // Telemetry Drawer DOM
  private readonly telemetryEl: HTMLElement;
  private readonly telemTitleEl: HTMLElement;
  private readonly wheelCells: Array<{
    surf: HTMLElement;
    compFill: HTMLElement;
    slipFill: HTMLElement;
    heatFill: HTMLElement;
  }> = [];
  private readonly telemVals = new Map<string, HTMLElement>();

  // --- Tachometer 60fps Canvas ---
  private readonly tachoCanvas: HTMLCanvasElement;
  private readonly tachoCtx: CanvasRenderingContext2D;
  private readonly tachoW = 280;
  private readonly tachoH = 224;
  private tachoDpr = 1;
  private smoothRpm = 900;
  private smoothSpeed = 0;
  private smoothTurbo = 0;
  private smoothNitro = 100;
  private smoothLatG = 0;
  private smoothLongG = 0;
  private readonly gTrailX = new Float32Array(18);
  private readonly gTrailY = new Float32Array(18);
  private gTrailHead = 0;
  private displaySkillPts = 0;

  // --- Diff caches to prevent DOM thrashing ---
  private readonly textCache = new Map<HTMLElement, string>();
  private lastSkillPillsSig = '';
  private lastToastSig = '';
  private lastPodiumSig = '';
  private lastCountdownKey = '';
  private lastRadioColor = '';
  private lastBiome: BiomeId | null = null;
  private lastIntroCarId = '';
  private lastCameraMode: CameraMode | null = null;
  private lastMuted: boolean | null = null;

  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private readonly onResize: () => void;

  constructor(root: HTMLElement, callbacks: UICallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    this.container = document.createElement('div');
    this.container.className = 'hz-root';

    // ======================================================================
    // 1. CINEMATIC INTRO OVERLAY
    // ======================================================================
    this.introEl = document.createElement('section');
    this.introEl.className = 'hz-intro';

    const introTop = document.createElement('div');
    introTop.className = 'hz-intro-top';

    const introBrand = document.createElement('div');
    introBrand.className = 'hz-intro-brand';

    this.introKickerEl = document.createElement('div');
    this.introKickerEl.className = 'hz-intro-kicker';

    const introTitle = document.createElement('h1');
    introTitle.className = 'hz-intro-title';
    introTitle.textContent = 'HORIZON VI: FUJI APEX';

    this.introZhEl = document.createElement('div');
    this.introZhEl.className = 'hz-intro-zh';

    const introBar = document.createElement('div');
    introBar.className = 'hz-intro-bar';

    this.introTaglineEl = document.createElement('div');
    this.introTaglineEl.className = 'hz-intro-tagline';

    introBrand.append(
      this.introKickerEl,
      introTitle,
      this.introZhEl,
      introBar,
      this.introTaglineEl
    );

    const introRight = document.createElement('div');
    introRight.className = 'hz-intro-right';

    const introTopActions = document.createElement('div');
    introTopActions.className = 'hz-intro-top-actions';

    this.introWeatherBtn = document.createElement('button');
    this.introWeatherBtn.className = 'hz-pill-btn';
    this.introWeatherBtn.addEventListener('click', () => this.cycleWeather());

    this.introLangBtn = document.createElement('button');
    this.introLangBtn.className = 'hz-pill-btn';
    this.introLangBtn.addEventListener('click', () => this.toggleLanguage());

    introTopActions.append(this.introWeatherBtn, this.introLangBtn);

    const introCarBadge = document.createElement('div');
    introCarBadge.className = 'hz-intro-car-badge hz-glass';
    this.introCarKicker = document.createElement('div');
    this.introCarKicker.className = 'hz-intro-car-kicker';
    this.introCarName = document.createElement('div');
    this.introCarName.className = 'hz-intro-car-name';
    this.introCarSub = document.createElement('div');
    this.introCarSub.className = 'hz-intro-car-sub';
    this.introCarSpecs = document.createElement('div');
    this.introCarSpecs.className = 'hz-intro-car-specs hz-tabular';
    introCarBadge.append(
      this.introCarKicker,
      this.introCarName,
      this.introCarSub,
      this.introCarSpecs
    );

    introRight.append(introTopActions, introCarBadge);
    introTop.append(introBrand, introRight);

    const introBottom = document.createElement('div');
    introBottom.className = 'hz-intro-bottom';

    const enterBtn = document.createElement('button');
    enterBtn.className = 'hz-enter-btn';
    const enterInner = document.createElement('span');
    enterInner.className = 'hz-enter-btn-inner';
    this.introEnterLabel = document.createElement('span');
    this.introEnterSub = document.createElement('span');
    this.introEnterSub.className = 'hz-enter-btn-sub';
    enterInner.append(this.introEnterLabel, this.introEnterSub);
    enterBtn.appendChild(enterInner);
    enterBtn.addEventListener('click', () => this.callbacks.onStartGame());

    this.introControlsEl = document.createElement('div');
    this.introControlsEl.className = 'hz-intro-controls hz-glass';

    introBottom.append(enterBtn, this.introControlsEl);
    this.introEl.append(introTop, introBottom);

    // ======================================================================
    // 2. IN-GAME DRIVING HUD
    // ======================================================================
    this.hudEl = document.createElement('div');
    this.hudEl.className = 'hz-hud hz-hidden';

    // --- Top-Left Status Cluster ---
    const topLeft = document.createElement('div');
    topLeft.className = 'hz-top-left';

    const statusRow1 = document.createElement('div');
    statusRow1.className = 'hz-status-row';

    this.biomeCardEl = document.createElement('div');
    this.biomeCardEl.className = 'hz-biome-card hz-glass';
    this.biomeDotEl = document.createElement('span');
    this.biomeDotEl.className = 'hz-biome-dot';
    const biomeText = document.createElement('div');
    biomeText.className = 'hz-biome-text';
    this.biomeMainEl = document.createElement('span');
    this.biomeMainEl.className = 'hz-biome-main';
    this.biomeSubEl = document.createElement('span');
    this.biomeSubEl.className = 'hz-biome-sub';
    biomeText.append(this.biomeMainEl, this.biomeSubEl);
    this.biomeCardEl.append(this.biomeDotEl, biomeText);

    this.weatherPillBtn = document.createElement('button');
    this.weatherPillBtn.className = 'hz-pill-btn';
    this.weatherPillBtn.addEventListener('click', () => this.cycleWeather());

    this.langPillBtn = document.createElement('button');
    this.langPillBtn.className = 'hz-pill-btn';
    this.langPillBtn.addEventListener('click', () => this.toggleLanguage());

    statusRow1.append(this.biomeCardEl, this.weatherPillBtn, this.langPillBtn);

    const profileStrip = document.createElement('div');
    profileStrip.className = 'hz-profile-strip hz-glass';
    this.levelEl = document.createElement('span');
    this.levelEl.className = 'hz-level-badge hz-tabular';
    const xpTrack = document.createElement('div');
    xpTrack.className = 'hz-xp-track';
    this.xpFillEl = document.createElement('div');
    this.xpFillEl.className = 'hz-xp-fill';
    xpTrack.appendChild(this.xpFillEl);
    this.creditsEl = document.createElement('span');
    this.creditsEl.className = 'hz-credits hz-tabular';
    this.fpsEl = document.createElement('span');
    this.fpsEl.className = 'hz-fps-pill hz-tabular';
    profileStrip.append(this.levelEl, xpTrack, this.creditsEl, this.fpsEl);

    topLeft.append(statusRow1, profileStrip);
    this.hudEl.appendChild(topLeft);

    // --- Top-Right Radio Pill ---
    this.radioEl = document.createElement('div');
    this.radioEl.className = 'hz-radio-pill hz-glass';

    const eq = document.createElement('div');
    eq.className = 'hz-radio-eq';
    for (let i = 0; i < 7; i++) {
      const bar = document.createElement('div');
      bar.className = 'hz-radio-bar';
      this.radioBars.push(bar);
      eq.appendChild(bar);
    }

    const rMeta = document.createElement('div');
    rMeta.className = 'hz-radio-meta';
    this.radioStationEl = document.createElement('span');
    this.radioStationEl.className = 'hz-radio-station';
    this.radioTrackEl = document.createElement('span');
    this.radioTrackEl.className = 'hz-radio-track';
    this.radioArtistEl = document.createElement('span');
    this.radioArtistEl.className = 'hz-radio-artist';
    rMeta.append(this.radioStationEl, this.radioTrackEl, this.radioArtistEl);

    const rBtns = document.createElement('div');
    rBtns.className = 'hz-radio-btns';
    const nextStationBtn = document.createElement('button');
    nextStationBtn.className = 'hz-icon-btn';
    nextStationBtn.title = 'Next Radio Station (N)';
    nextStationBtn.textContent = '⏭';
    nextStationBtn.addEventListener('click', () => this.callbacks.onCycleRadio());

    this.radioMuteBtn = document.createElement('button');
    this.radioMuteBtn.className = 'hz-icon-btn';
    this.radioMuteBtn.title = 'Mute Audio (X)';
    this.radioMuteBtn.textContent = '🔊';
    this.radioMuteBtn.addEventListener('click', () => this.callbacks.onToggleMute());

    rBtns.append(nextStationBtn, this.radioMuteBtn);
    this.radioEl.append(eq, rMeta, rBtns);
    this.hudEl.appendChild(this.radioEl);

    // --- Top-Center Stack (Event Header + Skill Chain + Active Zone) ---
    const topCenter = document.createElement('div');
    topCenter.className = 'hz-top-center';

    // Active Race / Drift / Time Attack Strip
    this.eventStripEl = document.createElement('div');
    this.eventStripEl.className = 'hz-event-strip hz-glass hz-hidden';

    const evLeft = document.createElement('div');
    evLeft.className = 'hz-event-stat';
    this.evLeftLbl = document.createElement('span');
    this.evLeftLbl.className = 'hz-event-stat-label';
    this.evLeftVal = document.createElement('span');
    this.evLeftVal.className = 'hz-event-stat-val accent hz-tabular';
    evLeft.append(this.evLeftLbl, this.evLeftVal);

    const evCenter = document.createElement('div');
    evCenter.className = 'hz-event-center-col';
    this.evCenterTitle = document.createElement('span');
    this.evCenterTitle.className = 'hz-event-title';
    const evTrack = document.createElement('div');
    evTrack.className = 'hz-event-progress-track';
    this.evProgressFill = document.createElement('div');
    this.evProgressFill.className = 'hz-event-progress-fill';
    evTrack.appendChild(this.evProgressFill);
    this.evCenterSub = document.createElement('span');
    this.evCenterSub.className = 'hz-event-stat-label hz-tabular';
    evCenter.append(this.evCenterTitle, evTrack, this.evCenterSub);

    const evRight = document.createElement('div');
    evRight.className = 'hz-event-stat';
    this.evRightLbl = document.createElement('span');
    this.evRightLbl.className = 'hz-event-stat-label';
    this.evRightVal = document.createElement('span');
    this.evRightVal.className = 'hz-event-stat-val cyan hz-tabular';
    evRight.append(this.evRightLbl, this.evRightVal);

    this.evAbandonBtn = document.createElement('button');
    this.evAbandonBtn.className = 'hz-event-abandon';
    this.evAbandonBtn.addEventListener('click', () => this.callbacks.onAbandonEvent());

    this.eventStripEl.append(evLeft, evCenter, evRight, this.evAbandonBtn);
    topCenter.appendChild(this.eventStripEl);

    // Skill Chain Widget
    this.skillWrapEl = document.createElement('div');
    this.skillWrapEl.className = 'hz-skill-wrap idle';

    const skillCore = document.createElement('div');
    skillCore.className = 'hz-skill-core hz-glass';

    this.skillMultEl = document.createElement('div');
    this.skillMultEl.className = 'hz-skill-mult hz-tabular';
    this.skillMultSpan = document.createElement('span');
    this.skillMultSpan.textContent = 'x1.0';
    this.skillMultEl.appendChild(this.skillMultSpan);

    const skillCol = document.createElement('div');
    skillCol.className = 'hz-skill-points-col';
    const ptsRow = document.createElement('div');
    ptsRow.className = 'hz-skill-pts-row';
    this.skillPointsEl = document.createElement('span');
    this.skillPointsEl.className = 'hz-skill-points hz-tabular';
    this.skillPointsEl.textContent = '0';
    this.skillStatusEl = document.createElement('span');
    this.skillStatusEl.className = 'hz-skill-status';
    ptsRow.append(this.skillPointsEl, this.skillStatusEl);

    const skillTimerTrack = document.createElement('div');
    skillTimerTrack.className = 'hz-skill-timer-track';
    this.skillTimerFill = document.createElement('div');
    this.skillTimerFill.className = 'hz-skill-timer-fill';
    skillTimerTrack.appendChild(this.skillTimerFill);
    skillCol.append(ptsRow, skillTimerTrack);

    skillCore.append(this.skillMultEl, skillCol);

    this.skillPillsEl = document.createElement('div');
    this.skillPillsEl.className = 'hz-skill-pills';

    this.skillWrapEl.append(skillCore, this.skillPillsEl);
    topCenter.appendChild(this.skillWrapEl);

    // Active PR Zone Banner
    this.zoneBannerEl = document.createElement('div');
    this.zoneBannerEl.className = 'hz-zone-banner hz-glass hz-hidden';
    const zoneTop = document.createElement('div');
    zoneTop.className = 'hz-zone-top';
    this.zoneNameEl = document.createElement('span');
    this.zoneNameEl.className = 'hz-zone-name';
    this.zoneValEl = document.createElement('span');
    this.zoneValEl.className = 'hz-zone-val hz-tabular';
    zoneTop.append(this.zoneNameEl, this.zoneValEl);

    const zoneBarRow = document.createElement('div');
    zoneBarRow.className = 'hz-zone-bar-row';
    const zoneTrack = document.createElement('div');
    zoneTrack.className = 'hz-zone-track';
    this.zoneFillEl = document.createElement('div');
    this.zoneFillEl.className = 'hz-zone-fill';
    zoneTrack.appendChild(this.zoneFillEl);
    this.zoneStarsEl = document.createElement('div');
    this.zoneStarsEl.className = 'hz-zone-stars';
    zoneBarRow.append(zoneTrack, this.zoneStarsEl);

    this.zoneBannerEl.append(zoneTop, zoneBarRow);
    topCenter.appendChild(this.zoneBannerEl);
    this.hudEl.appendChild(topCenter);

    // --- Toast Stack ---
    this.toastStackEl = document.createElement('div');
    this.toastStackEl.className = 'hz-toast-stack';
    this.hudEl.appendChild(this.toastStackEl);

    // --- Countdown Overlay ---
    this.countdownEl = document.createElement('div');
    this.countdownEl.className = 'hz-countdown hz-hidden';
    this.countdownNumEl = document.createElement('div');
    this.countdownNumEl.className = 'hz-countdown-num';
    this.countdownSubEl = document.createElement('div');
    this.countdownSubEl.className = 'hz-countdown-sub';
    this.countdownEl.append(this.countdownNumEl, this.countdownSubEl);
    this.hudEl.appendChild(this.countdownEl);

    // --- Post-Race Podium Modal ---
    this.podiumBackdropEl = document.createElement('div');
    this.podiumBackdropEl.className = 'hz-podium-backdrop hz-hidden';
    const podiumCard = document.createElement('div');
    podiumCard.className = 'hz-podium-card hz-glass-deep';

    const pHead = document.createElement('div');
    pHead.className = 'hz-podium-header';
    const pHeadLeft = document.createElement('div');
    this.podiumKickerEl = document.createElement('div');
    this.podiumKickerEl.className = 'hz-podium-kicker';
    this.podiumTitleEl = document.createElement('div');
    this.podiumTitleEl.className = 'hz-podium-title';
    pHeadLeft.append(this.podiumKickerEl, this.podiumTitleEl);
    this.podiumRankEl = document.createElement('div');
    this.podiumRankEl.className = 'hz-podium-rank hz-tabular';
    pHead.append(pHeadLeft, this.podiumRankEl);

    this.podiumMetricsEl = document.createElement('div');
    this.podiumMetricsEl.className = 'hz-podium-metrics';

    this.podiumStandingsEl = document.createElement('div');
    this.podiumStandingsEl.className = 'hz-podium-standings';

    const pActions = document.createElement('div');
    pActions.className = 'hz-podium-actions';
    this.podiumRetryBtn = document.createElement('button');
    this.podiumRetryBtn.className = 'hz-btn-primary';
    this.podiumRetryBtn.style.flex = '1';
    this.podiumRetryBtn.addEventListener('click', () => {
      if (this.lastFinishedEventId) {
        this.callbacks.onStartEvent(this.lastFinishedEventId);
      }
    });
    this.podiumFreeRoamBtn = document.createElement('button');
    this.podiumFreeRoamBtn.className = 'hz-btn-secondary';
    this.podiumFreeRoamBtn.style.flex = '1';
    this.podiumFreeRoamBtn.addEventListener('click', () => this.callbacks.onAbandonEvent());
    pActions.append(this.podiumRetryBtn, this.podiumFreeRoamBtn);

    podiumCard.append(pHead, this.podiumMetricsEl, this.podiumStandingsEl, pActions);
    this.podiumBackdropEl.appendChild(podiumCard);
    this.hudEl.appendChild(this.podiumBackdropEl);

    // --- Bottom-Left Minimap ---
    const minimapWrap = document.createElement('div');
    minimapWrap.className = 'hz-minimap-wrap';

    const minimapFrame = document.createElement('div');
    minimapFrame.className = 'hz-minimap-frame';
    minimapFrame.title = 'Open World Map (M)';
    minimapFrame.addEventListener('click', () => this.callbacks.onOpenMap());

    const minimapCanvas = document.createElement('canvas');
    minimapCanvas.className = 'hz-minimap-canvas';
    minimapFrame.appendChild(minimapCanvas);
    this.minimap = new Minimap(minimapCanvas);

    const minimapMeta = document.createElement('div');
    minimapMeta.className = 'hz-minimap-meta hz-glass';
    this.minimapRoadEl = document.createElement('span');
    this.minimapElevEl = document.createElement('span');
    this.minimapElevEl.className = 'hz-minimap-elev hz-tabular';
    minimapMeta.append(this.minimapRoadEl, this.minimapElevEl);

    minimapWrap.append(minimapFrame, minimapMeta);
    this.hudEl.appendChild(minimapWrap);

    // --- Bottom-Right Tachometer Canvas ---
    const tachoWrap = document.createElement('div');
    tachoWrap.className = 'hz-tacho-wrap';
    this.tachoCanvas = document.createElement('canvas');
    this.tachoCanvas.className = 'hz-tacho-canvas';
    const tCtx = this.tachoCanvas.getContext('2d');
    if (!tCtx) throw new Error('Failed to create 2D context for Tachometer');
    this.tachoCtx = tCtx;
    tachoWrap.appendChild(this.tachoCanvas);
    this.hudEl.appendChild(tachoWrap);
    this.resizeTachoCanvas();

    // --- Bottom-Center Event Prompt & Quick Action Dock ---
    const bottomCenter = document.createElement('div');
    bottomCenter.className = 'hz-bottom-center';

    this.eventPromptEl = document.createElement('button');
    this.eventPromptEl.className = 'hz-event-prompt hz-hidden';
    const promptInner = document.createElement('span');
    promptInner.className = 'hz-event-prompt-inner';
    const promptKey = document.createElement('span');
    promptKey.className = 'hz-keycap';
    promptKey.textContent = 'ENTER';
    this.eventPromptTextEl = document.createElement('span');
    promptInner.append(promptKey, this.eventPromptTextEl);
    this.eventPromptEl.appendChild(promptInner);
    this.eventPromptEl.addEventListener('click', () => {
      if (this.lastNearbyEvent) {
        this.callbacks.onStartEvent(this.lastNearbyEvent.id);
      }
    });

    const quickDock = document.createElement('div');
    quickDock.className = 'hz-quick-dock hz-glass';
    const dockSpecs: Array<{
      id: string;
      key: string;
      onClick?: () => void;
      holdKeyCode?: string;
    }> = [
      { id: 'garage', key: 'G', onClick: () => this.callbacks.onOpenGarage() },
      { id: 'map', key: 'M', onClick: () => this.callbacks.onOpenMap() },
      { id: 'photo', key: 'P', onClick: () => this.callbacks.onOpenPhotoMode() },
      { id: 'weather', key: 'T', onClick: () => this.cycleWeather() },
      { id: 'camera', key: 'C', onClick: () => this.callbacks.onCycleCamera() },
      { id: 'radio', key: 'N', onClick: () => this.callbacks.onCycleRadio() },
      { id: 'telem', key: 'U', onClick: () => this.toggleTelemetry() },
      { id: 'rewind', key: 'R', holdKeyCode: 'KeyR' },
      { id: 'reset', key: '⌫', onClick: () => this.callbacks.onResetCar() },
    ];
    for (const d of dockSpecs) {
      const btn = document.createElement('button');
      btn.className = 'hz-dock-btn';
      btn.innerHTML = `<span class="hz-keycap">${d.key}</span><span class="hz-dock-lbl"></span>`;
      if (d.onClick) {
        btn.addEventListener('click', d.onClick);
      } else if (d.holdKeyCode) {
        const code = d.holdKeyCode;
        const press = () =>
          window.dispatchEvent(new KeyboardEvent('keydown', { code, key: 'r', bubbles: true }));
        const release = () =>
          window.dispatchEvent(new KeyboardEvent('keyup', { code, key: 'r', bubbles: true }));
        btn.addEventListener('pointerdown', press);
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointerleave', release);
      }
      this.dockButtons.set(d.id, btn);
      quickDock.appendChild(btn);
    }

    bottomCenter.append(this.eventPromptEl, quickDock);
    this.hudEl.appendChild(bottomCenter);

    // --- Rewind Vignette Overlay ---
    this.rewindOverlayEl = document.createElement('div');
    this.rewindOverlayEl.className = 'hz-rewind-overlay hz-hidden';
    const rwBadge = document.createElement('div');
    rwBadge.className = 'hz-rewind-badge';
    const rwInner = document.createElement('div');
    rwInner.className = 'hz-rewind-badge-inner';
    const rwArrows = document.createElement('span');
    rwArrows.className = 'hz-rewind-arrows';
    rwArrows.textContent = '◀◀';
    this.rewindTextEl = document.createElement('span');
    rwInner.append(rwArrows, this.rewindTextEl);
    rwBadge.appendChild(rwInner);
    this.rewindOverlayEl.appendChild(rwBadge);
    this.hudEl.appendChild(this.rewindOverlayEl);

    // --- Forza Telemetry Drawer ---
    this.telemetryEl = document.createElement('aside');
    this.telemetryEl.className = 'hz-telemetry hz-glass-deep hz-hidden';

    const tHead = document.createElement('div');
    tHead.className = 'hz-telem-head';
    this.telemTitleEl = document.createElement('span');
    const tClose = document.createElement('button');
    tClose.className = 'hz-icon-btn';
    tClose.style.width = '20px';
    tClose.style.height = '20px';
    tClose.style.fontSize = '10px';
    tClose.textContent = '✕';
    tClose.addEventListener('click', () => this.toggleTelemetry());
    tHead.append(this.telemTitleEl, tClose);

    const wheelsGrid = document.createElement('div');
    wheelsGrid.className = 'hz-telem-wheels';
    const wheelNames = ['FL', 'FR', 'RL', 'RR'];
    for (const wn of wheelNames) {
      const cell = document.createElement('div');
      cell.className = 'hz-wheel-cell';
      const wTop = document.createElement('div');
      wTop.className = 'hz-wheel-top';
      const wId = document.createElement('span');
      wId.textContent = wn;
      const wSurf = document.createElement('span');
      wSurf.textContent = 'ASPH';
      wTop.append(wId, wSurf);

      const bars = document.createElement('div');
      bars.className = 'hz-wheel-bars';
      const mkBar = (color: string): HTMLElement => {
        const track = document.createElement('div');
        track.className = 'hz-mini-bar';
        const fill = document.createElement('div');
        fill.className = 'hz-mini-fill';
        fill.style.background = color;
        fill.style.width = '0%';
        track.appendChild(fill);
        bars.appendChild(track);
        return fill;
      };
      const compFill = mkBar('#00e5ff');
      const slipFill = mkBar('#ff2e88');
      const heatFill = mkBar('#ff6b00');

      cell.append(wTop, bars);
      wheelsGrid.appendChild(cell);
      this.wheelCells.push({ surf: wSurf, compFill, slipFill, heatFill });
    }

    const telemGrid = document.createElement('div');
    telemGrid.className = 'hz-telem-grid hz-tabular';
    const kvKeys: Array<[string, string]> = [
      ['power', 'PWR'],
      ['torque', 'TRQ'],
      ['rpm', 'RPM'],
      ['boost', 'BOOST'],
      ['drift', 'DRIFT'],
      ['gforce', 'G-LAT/LON'],
      ['aero', 'AERO'],
      ['road', 'OFF-RD'],
    ];
    for (const [k, label] of kvKeys) {
      const row = document.createElement('div');
      row.className = 'hz-telem-kv';
      const kEl = document.createElement('span');
      kEl.className = 'hz-telem-k';
      kEl.textContent = label;
      const vEl = document.createElement('span');
      vEl.className = 'hz-telem-v';
      vEl.textContent = '--';
      row.append(kEl, vEl);
      telemGrid.appendChild(row);
      this.telemVals.set(k, vEl);
    }

    this.telemetryEl.append(tHead, wheelsGrid, telemGrid);
    this.hudEl.appendChild(this.telemetryEl);

    // ======================================================================
    // 3. GARAGE, MAP & PHOTO STUDIO OVERLAYS
    // ======================================================================
    this.menus = new HorizonMenus(callbacks);
    this.photoUI = new PhotoModeUI(callbacks);

    this.container.append(
      this.introEl,
      this.hudEl,
      this.menus.garageEl,
      this.menus.mapEl,
      this.photoUI.el
    );
    this.root.appendChild(this.container);

    // Keyboard shortcuts strictly scoped to Intro CTA (idempotent, respects engine preventDefault)
    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.defaultPrevented) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (this.currentMode === 'intro' && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        this.callbacks.onStartGame();
      }
    };
    this.onResize = () => {
      this.resizeTachoCanvas();
      this.minimap.resize();
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('resize', this.onResize);

    this.applyLanguage();
  }

  public setLanguage(lang: 'zh' | 'en'): void {
    if (this.lang === lang) return;
    this.lang = lang;
    this.menus.setLanguage(lang);
    this.photoUI.setLanguage(lang);
    this.applyLanguage();
  }

  public toggleLanguage(): void {
    this.setLanguage(this.lang === 'zh' ? 'en' : 'zh');
  }

  public toggleTelemetry(): void {
    this.telemetryOpen = !this.telemetryOpen;
    this.telemetryEl.classList.toggle('hz-hidden', !this.telemetryOpen);
    this.dockButtons.get('telem')?.classList.toggle('active', this.telemetryOpen);
  }

  private cycleWeather(): void {
    const idx = WEATHER_ORDER.indexOf(this.lastWeather);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    this.callbacks.onSetWeather(next);
  }

  private setText(el: HTMLElement, text: string): void {
    if (this.textCache.get(el) === text) return;
    this.textCache.set(el, text);
    el.textContent = text;
  }

  private applyLanguage(): void {
    const zh = this.lang === 'zh';

    // Intro copy
    this.setText(
      this.introKickerEl,
      zh ? '日本富士开放世界竞速嘉年华 · JAPAN OPEN WORLD' : 'JAPAN OPEN-WORLD RACING FESTIVAL'
    );
    this.setText(this.introZhEl, zh ? '地平线 VI · 富士巅峰' : 'MT. FUJI · HAKONE · WANGAN · KYOTO');
    this.setText(
      this.introTaglineEl,
      zh ? INTRO_TAGLINES[this.introTaglineIdx].zh : INTRO_TAGLINES[this.introTaglineIdx].en
    );
    this.setText(this.introLangBtn, zh ? '🌐 中 / EN' : '🌐 EN / 中');
    this.setText(this.langPillBtn, zh ? '中/EN' : 'EN/中');
    this.setText(this.introCarKicker, zh ? '当前展示座驾 · HERO VEHICLE' : 'FEATURED VEHICLE');
    this.setText(this.introEnterLabel, zh ? '进入地平线嘉年华' : 'ENTER HORIZON FESTIVAL');
    this.setText(this.introEnterSub, zh ? 'ENTER FESTIVAL' : 'PRESS SPACE / ENTER');

    this.introControlsEl.innerHTML = zh
      ? `
        <span class="hz-ctrl-hint"><span class="hz-keycap">WASD</span> 驾驶操控</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">SPACE</span> 手刹漂移</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">SHIFT</span> 氮气加速</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">R</span> 时光倒流</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">C</span> 切换视角</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">G</span> 3D 车库</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">M</span> 世界地图</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">P</span> 照片模式</span>
      `
      : `
        <span class="hz-ctrl-hint"><span class="hz-keycap">WASD</span> Drive</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">SPACE</span> Drift</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">SHIFT</span> Nitrous</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">R</span> Rewind</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">C</span> Camera</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">G</span> Garage</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">M</span> Map</span>
        <span class="hz-ctrl-hint"><span class="hz-keycap">P</span> Photo</span>
      `;

    // Dock labels
    const dockLabels: Record<string, [string, string]> = {
      garage: ['车库', 'Garage'],
      map: ['地图', 'Map'],
      photo: ['摄影', 'Photo'],
      weather: ['天气', 'Weather'],
      camera: ['视角', 'Cam'],
      radio: ['电台', 'Radio'],
      telem: ['遥测', 'Telem'],
      rewind: ['倒流', 'Rewind'],
      reset: ['重置', 'Reset'],
    };
    for (const [id, btn] of this.dockButtons) {
      const lbl = btn.querySelector('.hz-dock-lbl');
      const pair = dockLabels[id];
      if (lbl && pair) lbl.textContent = zh ? pair[0] : pair[1];
    }

    this.setText(this.evAbandonBtn, zh ? '退出' : 'QUIT');
    this.setText(this.telemTitleEl, zh ? '实时车辆遥测 TELEMETRY' : 'LIVE TELEMETRY');
    this.setText(this.podiumRetryBtn, zh ? '再战一局 · RETRY' : 'RETRY EVENT');
    this.setText(this.podiumFreeRoamBtn, zh ? '返回自由漫游 · FREE ROAM' : 'RETURN TO FREE ROAM');

    // Reset cached biome/weather/intro car so labels refresh immediately
    this.lastBiome = null;
    this.lastIntroCarId = '';
    this.lastCameraMode = null;
    this.lastPodiumSig = '';
    this.lastSkillPillsSig = '';
  }

  public update(state: HUDState, dt: number): void {
    const nowMs = performance.now();
    this.currentMode = state.mode;
    this.lastWeather = state.weather;

    const isIntro = state.mode === 'intro';
    const isDriving =
      state.mode === 'freeroam' ||
      state.mode === 'race' ||
      state.mode === 'drift' ||
      state.mode === 'time_attack';

    this.introEl.classList.toggle('hz-hidden', !isIntro);
    this.hudEl.classList.toggle('hz-hidden', !isDriving);

    if (isIntro) {
      this.updateIntro(state, dt);
    } else if (isDriving) {
      this.updateDrivingHUD(state, dt, nowMs);
    }

    this.menus.update(state, nowMs);
    this.photoUI.update(state);
  }

  // ========================================================================
  // INTRO UPDATE
  // ========================================================================

  private updateIntro(state: HUDState, dt: number): void {
    const zh = this.lang === 'zh';
    this.introTaglineTimer += dt;
    if (this.introTaglineTimer >= 3.8) {
      this.introTaglineTimer = 0;
      this.introTaglineIdx = (this.introTaglineIdx + 1) % INTRO_TAGLINES.length;
      const line = INTRO_TAGLINES[this.introTaglineIdx];
      this.setText(this.introTaglineEl, zh ? line.zh : line.en);
    }

    const wMeta = WEATHER_META[state.weather];
    this.setText(this.introWeatherBtn, `${wMeta.icon} ${zh ? wMeta.zh : wMeta.en}`);

    if (this.lastIntroCarId !== state.car.id) {
      this.lastIntroCarId = state.car.id;
      this.setText(this.introCarName, zh ? state.car.nameZh : state.car.name);
      this.setText(this.introCarSub, state.car.subtitle);
      this.setText(
        this.introCarSpecs,
        `${state.car.drivetrain} · ${state.car.powerHp} HP · ${state.car.maxSpeedKmh} KM/H`
      );
    }
  }

  // ========================================================================
  // DRIVING HUD UPDATE
  // ========================================================================

  private updateDrivingHUD(state: HUDState, dt: number, nowMs: number): void {
    const zh = this.lang === 'zh';
    const { vehicle, profile, radio, race, skillChain } = state;

    // 1. Top-Left Biome, Weather, Level, XP, Credits, FPS
    if (this.lastBiome !== vehicle.currentBiome) {
      this.lastBiome = vehicle.currentBiome;
      const bm = BIOME_META[vehicle.currentBiome] ?? BIOME_META.festival;
      this.biomeCardEl.style.borderLeftColor = bm.color;
      this.biomeDotEl.style.background = bm.color;
      this.biomeDotEl.style.color = bm.color;
      this.setText(this.biomeMainEl, zh ? bm.zh : bm.en);
      this.setText(this.biomeSubEl, zh ? bm.en : bm.roadEn);
      this.setText(this.minimapRoadEl, zh ? bm.roadZh : bm.roadEn);
    }

    const wMeta = WEATHER_META[state.weather];
    this.setText(this.weatherPillBtn, `${wMeta.icon} ${zh ? wMeta.zh : wMeta.en}`);

    this.setText(this.levelEl, `LV ${profile.level}`);
    const xpFrac = ((profile.xp % 2500) / 2500) * 100;
    this.xpFillEl.style.width = `${clamp(xpFrac, 4, 100).toFixed(1)}%`;
    this.setText(this.creditsEl, `CR ${Math.round(profile.credits).toLocaleString()}`);
    this.setText(this.fpsEl, `${Math.round(state.fps)} FPS`);

    if (this.lastCameraMode !== state.cameraMode) {
      this.lastCameraMode = state.cameraMode;
      const camLbl = CAMERA_LABELS[state.cameraMode];
      const camBtn = this.dockButtons.get('camera')?.querySelector('.hz-dock-lbl');
      if (camBtn) camBtn.textContent = zh ? camLbl.zh : camLbl.en;
    }

    // Minimap altitude & radar update
    this.setText(this.minimapElevEl, `${Math.max(0, Math.round(vehicle.position.y))}M`);
    this.minimap.update(state, nowMs);

    // 2. Top-Right Radio Pill & Equalizer Bars
    if (this.lastRadioColor !== radio.accentColor) {
      this.lastRadioColor = radio.accentColor;
      this.radioEl.style.borderRightColor = radio.accentColor;
      this.radioStationEl.style.color = radio.accentColor;
      for (const b of this.radioBars) {
        b.style.background = radio.accentColor;
      }
    }
    this.setText(this.radioStationEl, radio.name);
    this.setText(this.radioTrackEl, radio.trackTitle);
    this.setText(this.radioArtistEl, radio.artist);

    if (this.lastMuted !== state.muted) {
      this.lastMuted = state.muted;
      this.radioMuteBtn.classList.toggle('muted', state.muted);
      this.radioMuteBtn.textContent = state.muted ? '🔇' : '🔊';
    }

    const isRadioPlaying = radio.id !== 'off' && !state.muted;
    const phase = state.radioBeatPhase;
    for (let i = 0; i < this.radioBars.length; i++) {
      const amp = isRadioPlaying
        ? 0.22 +
          0.78 *
            Math.abs(Math.sin(phase * Math.PI * 2 + i * 0.85)) *
            (0.65 + 0.35 * Math.cos(nowMs * 0.004 + i * 1.3))
        : 0.14;
      this.radioBars[i].style.transform = `scaleY(${amp.toFixed(2)})`;
    }

    // 3. Active Event Header, Countdown & Post-Race Podium
    this.updateRaceAndCountdown(race, dt, zh);

    // 4. Skill Chain
    this.updateSkillChain(skillChain, dt, zh);

    // 5. Active PR Zone Banner
    this.updateZoneBanner(state.activeZone, zh);

    // 6. Toasts
    this.updateToasts(state);

    // 7. Nearby Event Prompt
    this.lastNearbyEvent = state.nearbyEvent;
    const showPrompt = state.nearbyEvent !== null && !race.active;
    this.eventPromptEl.classList.toggle('hz-hidden', !showPrompt);
    if (showPrompt && state.nearbyEvent) {
      this.setText(
        this.eventPromptTextEl,
        zh
          ? `启动赛事：${state.nearbyEvent.nameZh}`
          : `START EVENT: ${state.nearbyEvent.name}`
      );
    }

    // 8. Rewind Overlay
    this.rewindOverlayEl.classList.toggle('hz-hidden', !state.isRewinding);
    if (state.isRewinding) {
      const pct = Math.round(clamp(state.rewindCharge, 0, 1) * 100);
      this.setText(
        this.rewindTextEl,
        zh ? `时光倒流 REWINDING · ${pct}%` : `REWINDING · ${pct}%`
      );
    }

    // 9. Forza Telemetry Drawer
    if (this.telemetryOpen) {
      this.updateTelemetry(state);
    }

    // 10. 60fps Precision Tachometer Canvas
    this.drawTachometer(state, dt, nowMs);
  }

  private updateRaceAndCountdown(race: RaceState, dt: number, zh: boolean): void {
    const showStrip = race.active && race.phase !== 'finished';
    this.eventStripEl.classList.toggle('hz-hidden', !showStrip);

    if (showStrip) {
      this.setText(this.evCenterTitle, zh ? race.eventNameZh : race.eventName);
      const cpFrac =
        race.totalCheckpoints > 0
          ? ((race.lap - 1) * race.totalCheckpoints + race.currentCheckpoint) /
            Math.max(1, race.totalLaps * race.totalCheckpoints)
          : 0;
      this.evProgressFill.style.width = `${clamp(cpFrac * 100, 0, 100).toFixed(1)}%`;

      if (race.eventType === 'race') {
        this.setText(this.evLeftLbl, zh ? '名次 POS' : 'POSITION');
        this.setText(this.evLeftVal, `${ordinal(race.position)}/${race.totalRacers}`);
        this.setText(
          this.evCenterSub,
          `${zh ? '圈数' : 'LAP'} ${race.lap}/${race.totalLaps} · CP ${race.currentCheckpoint}/${race.totalCheckpoints}`
        );
        this.setText(this.evRightLbl, zh ? '用时 TIME' : 'TIME');
        this.setText(this.evRightVal, formatClock(race.elapsedTime));
      } else if (race.eventType === 'drift') {
        this.setText(this.evLeftLbl, zh ? '漂移得分' : 'DRIFT PTS');
        this.setText(this.evLeftVal, Math.round(race.driftScore).toLocaleString());
        const targetPct = Math.min(100, (race.driftScore / Math.max(1, race.targetScore)) * 100);
        this.evProgressFill.style.width = `${targetPct.toFixed(1)}%`;
        this.setText(
          this.evCenterSub,
          `${zh ? '目标' : 'TARGET'} ${race.targetScore.toLocaleString()} · CP ${race.currentCheckpoint}/${race.totalCheckpoints}`
        );
        this.setText(this.evRightLbl, zh ? '用时 TIME' : 'TIME');
        this.setText(this.evRightVal, formatClock(race.elapsedTime));
      } else {
        this.setText(this.evLeftLbl, zh ? '目标 TARGET' : 'TARGET');
        this.setText(this.evLeftVal, formatClock(race.targetTimeSec));
        this.setText(
          this.evCenterSub,
          `CP ${race.currentCheckpoint}/${race.totalCheckpoints}`
        );
        this.setText(this.evRightLbl, zh ? '当前 TIME' : 'ELAPSED');
        this.setText(this.evRightVal, formatClock(race.elapsedTime));
      }
    }

    // Countdown 3-2-1-GO!
    if (this.prevRacePhase === 'countdown' && race.phase === 'running') {
      this.goBannerTimer = 0.85;
    }
    this.prevRacePhase = race.active ? race.phase : null;

    if (this.goBannerTimer > 0) {
      this.goBannerTimer = Math.max(0, this.goBannerTimer - dt);
    }

    if (race.active && race.phase === 'countdown') {
      const count = Math.max(1, Math.ceil(race.countdownTimer));
      const key = `c:${count}`;
      this.countdownEl.classList.remove('hz-hidden');
      if (this.lastCountdownKey !== key) {
        this.lastCountdownKey = key;
        this.countdownNumEl.classList.remove('go');
        this.countdownNumEl.textContent = String(count);
        this.countdownNumEl.style.animation = 'none';
        void this.countdownNumEl.offsetWidth;
        this.countdownNumEl.style.animation = '';
        this.setText(this.countdownSubEl, zh ? '全神贯注 · GET READY' : 'GET READY');
      }
    } else if (race.active && this.goBannerTimer > 0) {
      const key = 'go';
      this.countdownEl.classList.remove('hz-hidden');
      if (this.lastCountdownKey !== key) {
        this.lastCountdownKey = key;
        this.countdownNumEl.classList.add('go');
        this.countdownNumEl.textContent = 'GO!';
        this.countdownNumEl.style.animation = 'none';
        void this.countdownNumEl.offsetWidth;
        this.countdownNumEl.style.animation = '';
        this.setText(this.countdownSubEl, zh ? '全油门出发!' : 'FULL THROTTLE!');
      }
    } else {
      this.countdownEl.classList.add('hz-hidden');
      this.lastCountdownKey = '';
    }

    // Post-Race Podium Modal
    const showPodium = race.active && race.phase === 'finished';
    this.podiumBackdropEl.classList.toggle('hz-hidden', !showPodium);
    if (showPodium) {
      this.lastFinishedEventId = race.eventId;
      const sig = `${race.eventId}|${race.finishPosition}|${Math.round(race.elapsedTime * 10)}|${Math.round(race.driftScore)}|${race.standings.length}|${this.lang}`;
      if (sig !== this.lastPodiumSig) {
        this.lastPodiumSig = sig;
        this.renderPodium(race, zh);
      }
    }
  }

  private renderPodium(race: RaceState, zh: boolean): void {
    this.setText(this.podiumKickerEl, zh ? '赛事完赛结算 · EVENT COMPLETE' : 'EVENT COMPLETE');
    this.setText(this.podiumTitleEl, zh ? race.eventNameZh : race.eventName);

    const rankText =
      race.eventType === 'race'
        ? ordinal(race.finishPosition || race.position)
        : race.eventType === 'drift'
          ? race.driftScore >= race.targetScore
            ? '★ WIN'
            : 'DONE'
          : race.elapsedTime <= race.targetTimeSec
            ? '★ GOLD'
            : 'DONE';
    this.setText(this.podiumRankEl, rankText);

    const primaryMetricLbl =
      race.eventType === 'drift'
        ? zh
          ? '最终漂移得分'
          : 'DRIFT SCORE'
        : zh
          ? '总完赛用时'
          : 'TOTAL TIME';
    const primaryMetricVal =
      race.eventType === 'drift'
        ? Math.round(race.driftScore).toLocaleString()
        : formatClock(race.elapsedTime);

    this.podiumMetricsEl.innerHTML = `
      <div class="hz-podium-metric">
        <span class="hz-podium-metric-lbl">${primaryMetricLbl}</span>
        <span class="hz-podium-metric-val hz-tabular" style="color:var(--hz-cyan)">${primaryMetricVal}</span>
      </div>
      <div class="hz-podium-metric">
        <span class="hz-podium-metric-lbl">${zh ? '奖金 CREDITS' : 'CREDITS EARNED'}</span>
        <span class="hz-podium-metric-val hz-tabular" style="color:var(--hz-amber)">+${race.rewardCredits.toLocaleString()}</span>
      </div>
      <div class="hz-podium-metric">
        <span class="hz-podium-metric-lbl">${zh ? '声望 XP' : 'XP EARNED'}</span>
        <span class="hz-podium-metric-val hz-tabular" style="color:var(--hz-sakura-soft)">+${race.rewardXp.toLocaleString()}</span>
      </div>
    `;

    if (race.standings.length > 0) {
      this.podiumStandingsEl.classList.remove('hz-hidden');
      this.podiumStandingsEl.innerHTML = race.standings
        .slice(0, 8)
        .map(
          (r) => `
          <div class="hz-standing-row ${r.isPlayer ? 'is-player' : ''}">
            <span class="hz-standing-pos">${r.position}</span>
            <span class="hz-standing-name">${r.name}</span>
            <span class="hz-standing-gap hz-tabular">${
              r.position === 1
                ? formatClock(r.finishTime || race.elapsedTime)
                : `+${r.gapSec.toFixed(2)}s`
            }</span>
          </div>`
        )
        .join('');
    } else {
      this.podiumStandingsEl.classList.add('hz-hidden');
    }
  }

  private updateSkillChain(skill: HUDState['skillChain'], dt: number, zh: boolean): void {
    const active =
      skill.activePoints > 0 || skill.bankFlash > 0.01 || skill.brokenFlash > 0.01;
    this.skillWrapEl.classList.toggle('idle', !active);
    this.skillWrapEl.classList.toggle('bank-flash', skill.bankFlash > 0.02);
    this.skillWrapEl.classList.toggle('broken-flash', skill.brokenFlash > 0.02);

    if (!active) {
      this.displaySkillPts = 0;
      return;
    }

    // Smooth rolling points animation
    const targetPts = skill.activePoints;
    const lerpRate = Math.min(1, dt * 14);
    this.displaySkillPts += (targetPts - this.displaySkillPts) * lerpRate;
    if (Math.abs(targetPts - this.displaySkillPts) < 2) {
      this.displaySkillPts = targetPts;
    }

    const mult = skill.multiplier;
    this.setText(this.skillMultSpan, `x${mult.toFixed(1)}`);
    this.skillMultEl.classList.toggle('tier-high', mult >= 3 && mult < 6);
    this.skillMultEl.classList.toggle('tier-max', mult >= 6);

    const shownPts = Math.round(this.displaySkillPts);
    this.setText(this.skillPointsEl, shownPts.toLocaleString());

    if (skill.bankFlash > 0.05) {
      this.setText(this.skillStatusEl, zh ? '入账 BANKED!' : 'BANKED!');
      this.skillStatusEl.style.color = '#ffb800';
    } else if (skill.brokenFlash > 0.05) {
      this.setText(this.skillStatusEl, zh ? '中断 BROKEN!' : 'CHAIN BROKEN!');
      this.skillStatusEl.style.color = '#ff2244';
    } else {
      const totalPreview = Math.round(skill.activePoints * mult);
      this.setText(this.skillStatusEl, `= ${totalPreview.toLocaleString()}`);
      this.skillStatusEl.style.color = '#00e5ff';
    }

    const timerFrac = skill.maxTimer > 0 ? clamp(skill.timer / skill.maxTimer, 0, 1) : 0;
    this.skillTimerFill.style.transform = `scaleX(${timerFrac.toFixed(3)})`;

    // Diff recent skill pills
    const recent = skill.recentEvents.slice(-4);
    const sig = recent.map((e) => `${e.id}:${e.points}`).join('|') + `|${this.lang}`;
    if (sig !== this.lastSkillPillsSig) {
      this.lastSkillPillsSig = sig;
      this.skillPillsEl.innerHTML = recent
        .map(
          (ev) => `
          <div class="hz-skill-pill tier-${ev.tier}">
            <span>${zh ? ev.labelZh : ev.label} +${Math.round(ev.points)}</span>
          </div>`
        )
        .join('');
    }
  }

  private updateZoneBanner(zone: ActiveZoneBanner | null, zh: boolean): void {
    this.zoneBannerEl.classList.toggle('hz-hidden', !zone);
    if (!zone) return;

    this.setText(this.zoneNameEl, zh ? zone.nameZh : zone.name);
    const formatted =
      zone.unit === 'PTS'
        ? `${Math.round(zone.currentValue).toLocaleString()} PTS`
        : `${zone.currentValue.toFixed(zone.unit === 'M' ? 1 : 0)} ${zone.unit}`;
    this.setText(this.zoneValEl, formatted);
    this.zoneFillEl.style.width = `${clamp(zone.progress * 100, 0, 100).toFixed(1)}%`;

    let lit = 0;
    if (zone.currentValue >= zone.targetStars[2]) lit = 3;
    else if (zone.currentValue >= zone.targetStars[1]) lit = 2;
    else if (zone.currentValue >= zone.targetStars[0]) lit = 1;

    const starHtml = [1, 2, 3]
      .map((i) => `<span class="${i <= lit ? 'lit' : ''}">★</span>`)
      .join('');
    if (this.zoneStarsEl.innerHTML !== starHtml) {
      this.zoneStarsEl.innerHTML = starHtml;
    }
  }

  private updateToasts(state: HUDState): void {
    // Deduplicate by title (keeping newest) and cap visible toasts at 2 for razor-clean top-right
    const deduped: typeof state.toasts = [];
    const seen = new Set<string>();
    for (let i = state.toasts.length - 1; i >= 0 && deduped.length < 2; i--) {
      const t = state.toasts[i];
      if (seen.has(t.title)) continue;
      seen.add(t.title);
      deduped.unshift(t);
    }

    const sig = deduped.map((t) => `${t.id}:${t.title}`).join('|');
    if (sig === this.lastToastSig) return;
    this.lastToastSig = sig;

    this.toastStackEl.innerHTML = deduped
      .map((t) => {
        const stars =
          t.stars && t.stars > 0
            ? `<span class="hz-toast-stars">${'★'.repeat(t.stars)}${'☆'.repeat(Math.max(0, 3 - t.stars))}</span>`
            : '';
        return `
          <div class="hz-toast hz-glass-deep" style="border-right-color:${t.accent || '#ff2e88'}">
            <div class="hz-toast-head">
              <span class="hz-toast-title">${t.icon ? `${t.icon} ` : ''}${t.title}</span>
              ${stars}
            </div>
            <span class="hz-toast-sub">${t.subtitle}</span>
          </div>`;
      })
      .join('');
  }

  private updateTelemetry(state: HUDState): void {
    const { vehicle, car } = state;
    for (let i = 0; i < 4; i++) {
      const w = vehicle.wheels[i];
      const cell = this.wheelCells[i];
      if (!w || !cell) continue;
      this.setText(cell.surf, w.grounded ? w.surfaceType.slice(0, 4).toUpperCase() : 'AIR');
      cell.compFill.style.width = `${clamp(w.compression * 100, 0, 100).toFixed(0)}%`;
      cell.slipFill.style.width = `${clamp(w.skidIntensity * 100, 0, 100).toFixed(0)}%`;
      cell.heatFill.style.width = `${clamp(w.brakeGlow * 100, 0, 100).toFixed(0)}%`;
    }

    const rpmRatio = clamp(vehicle.rpm / Math.max(1, car.redlineRpm), 0, 1.05);
    const liveHp = Math.round(car.powerHp * vehicle.throttle * (0.35 + 0.65 * rpmRatio));
    const liveTrq = Math.round(car.torqueNm * (0.4 + 0.6 * Math.sin(rpmRatio * Math.PI * 0.85)) * vehicle.throttle);

    this.setText(this.telemVals.get('power')!, `${liveHp} HP`);
    this.setText(this.telemVals.get('torque')!, `${liveTrq} NM`);
    this.setText(this.telemVals.get('rpm')!, `${Math.round(vehicle.rpm)}`);
    this.setText(
      this.telemVals.get('boost')!,
      car.turboPsiMax > 0 ? `${vehicle.turboPsi.toFixed(1)} PSI` : 'NA'
    );
    this.setText(this.telemVals.get('drift')!, `${Math.round(Math.abs(vehicle.driftAngleDeg))}°`);
    this.setText(
      this.telemVals.get('gforce')!,
      `${vehicle.gForceLat.toFixed(1)} / ${vehicle.gForceLong.toFixed(1)}G`
    );
    this.setText(
      this.telemVals.get('aero')!,
      `${Math.round((vehicle.activeWingAngle * 180) / Math.PI)}° · ${Math.round(vehicle.activeWingHeight * 100)}%`
    );
    this.setText(this.telemVals.get('road')!, `${vehicle.distFromRoad.toFixed(1)}M`);
  }

  // ========================================================================
  // 60FPS PRECISION MOTORSPORT TACHOMETER CANVAS
  // ========================================================================

  private resizeTachoCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.tachoDpr = dpr;
    this.tachoCanvas.width = Math.round(this.tachoW * dpr);
    this.tachoCanvas.height = Math.round(this.tachoH * dpr);
  }

  private drawTachometer(state: HUDState, dt: number, nowMs: number): void {
    const { vehicle, car } = state;
    const k = Math.min(1, dt * 18);
    this.smoothRpm += (vehicle.rpm - this.smoothRpm) * k;
    this.smoothSpeed += (vehicle.speedKmh - this.smoothSpeed) * Math.min(1, dt * 22);
    this.smoothTurbo += (vehicle.turboPsi - this.smoothTurbo) * k;
    this.smoothNitro += (vehicle.nitrous - this.smoothNitro) * Math.min(1, dt * 14);
    this.smoothLatG += (vehicle.gForceLat - this.smoothLatG) * Math.min(1, dt * 15);
    this.smoothLongG += (vehicle.gForceLong - this.smoothLongG) * Math.min(1, dt * 15);

    this.gTrailHead = (this.gTrailHead + 1) % this.gTrailX.length;
    this.gTrailX[this.gTrailHead] = clamp(this.smoothLatG / 2.2, -1, 1);
    this.gTrailY[this.gTrailHead] = clamp(this.smoothLongG / 2.2, -1, 1);

    const ctx = this.tachoCtx;
    ctx.save();
    ctx.setTransform(this.tachoDpr, 0, 0, this.tachoDpr, 0, 0);
    ctx.clearRect(0, 0, this.tachoW, this.tachoH);

    // Dial center & radii
    const cx = 174;
    const cy = 122;
    const outerR = 90;
    const startAngle = Math.PI * 0.72; // 130° (bottom-left)
    const endAngle = Math.PI * 2.18; // 392° (right-down)
    const sweep = endAngle - startAngle;

    const maxRpm = Math.max(car.maxRpm, car.redlineRpm + 300);
    const redlineFrac = clamp(car.redlineRpm / maxRpm, 0.7, 0.96);
    const rpmFrac = clamp(this.smoothRpm / maxRpm, 0, 1);
    const isRedline = this.smoothRpm >= car.redlineRpm * 0.91 || vehicle.revLimiterHit;
    const redPulse = isRedline ? 0.55 + 0.45 * Math.sin(nowMs * 0.032) : 0;

    // 1. Dark obsidian radial dial backdrop
    const bgGrad = ctx.createRadialGradient(cx, cy, 18, cx, cy, outerR + 14);
    bgGrad.addColorStop(0, 'rgba(10, 16, 28, 0.84)');
    bgGrad.addColorStop(0.76, 'rgba(6, 10, 18, 0.78)');
    bgGrad.addColorStop(1, 'rgba(6, 10, 18, 0)');
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + 14, 0, Math.PI * 2);
    ctx.fill();

    // 2. Base RPM Arc Track
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, startAngle, endAngle);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = 11;
    ctx.stroke();

    // Redline Zone Segment
    const redStart = startAngle + sweep * redlineFrac;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, redStart, endAngle);
    ctx.strokeStyle = `rgba(255, 34, 68, ${0.42 + redPulse * 0.5})`;
    ctx.lineWidth = 11;
    ctx.stroke();

    // 3. Active Sweeping RPM Arc
    if (rpmFrac > 0.005) {
      const curAngle = startAngle + sweep * rpmFrac;
      const arcGrad = ctx.createLinearGradient(cx - outerR, cy + 40, cx + outerR, cy - 40);
      arcGrad.addColorStop(0, '#00e5ff');
      arcGrad.addColorStop(0.55, '#ffb800');
      arcGrad.addColorStop(0.84, '#ff2e88');
      arcGrad.addColorStop(1, '#ff1e42');

      ctx.save();
      ctx.shadowColor = isRedline ? '#ff1e42' : rpmFrac > 0.65 ? '#ffb800' : '#00e5ff';
      ctx.shadowBlur = isRedline ? 18 : 10;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, curAngle);
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.restore();

      // Glowing leading needle marker
      const tipX = cx + Math.cos(curAngle) * outerR;
      const tipY = cy + Math.sin(curAngle) * outerR;
      ctx.beginPath();
      ctx.arc(tipX, tipY, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    // 4. Precision RPM Tick Marks & Numerals (x1000)
    const maxK = Math.ceil(maxRpm / 1000);
    ctx.font = '700 10px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let kTick = 0; kTick <= maxK; kTick++) {
      const frac = (kTick * 1000) / maxRpm;
      if (frac > 1.01) break;
      const a = startAngle + sweep * frac;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const inRed = kTick * 1000 >= car.redlineRpm;

      ctx.beginPath();
      ctx.moveTo(cx + cos * (outerR - 8), cy + sin * (outerR - 8));
      ctx.lineTo(cx + cos * (outerR + 5), cy + sin * (outerR + 5));
      ctx.strokeStyle = inRed ? '#ff3355' : 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = inRed ? '#ff5570' : 'rgba(225, 236, 255, 0.78)';
      ctx.fillText(String(kTick), cx + cos * (outerR - 18), cy + sin * (outerR - 18));
    }

    // 5. Shift-Light LED Strip (top arc pips)
    const ledCount = 7;
    for (let i = 0; i < ledCount; i++) {
      const thresh = 0.68 + (i / (ledCount - 1)) * 0.28;
      const lit = rpmFrac >= thresh;
      const lx = cx - 42 + i * 14;
      const ly = 21;
      ctx.fillStyle = !lit
        ? 'rgba(255, 255, 255, 0.14)'
        : i < 3
          ? '#00e5ff'
          : i < 5
            ? '#ffb800'
            : '#ff1e42';
      ctx.beginPath();
      ctx.roundRect(lx - 4.5, ly - 2.2, 9, 4.4, 2);
      ctx.fill();
    }

    // 6. Inner Turbo PSI / Active Aero Arc
    const innerR = 62;
    const subStart = Math.PI * 0.78;
    const subEnd = Math.PI * 1.32;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, subStart, subEnd);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    const subFrac =
      car.turboPsiMax > 0
        ? clamp(this.smoothTurbo / car.turboPsiMax, 0, 1)
        : clamp(vehicle.activeWingHeight, 0, 1);
    if (subFrac > 0.01) {
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, subStart, subStart + (subEnd - subStart) * subFrac);
      ctx.strokeStyle = car.turboPsiMax > 0 ? '#00e5ff' : '#ff2e88';
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }

    ctx.font = '700 8.5px Orbitron, sans-serif';
    ctx.fillStyle = car.turboPsiMax > 0 ? 'rgba(0, 229, 255, 0.85)' : 'rgba(255, 126, 184, 0.85)';
    ctx.textAlign = 'center';
    ctx.fillText(
      car.turboPsiMax > 0 ? `${this.smoothTurbo.toFixed(1)} PSI` : 'AERO',
      cx + 2,
      cy + 40
    );

    // 7. Huge Italic Digital Speed Readout
    const spdStr = String(Math.max(0, Math.round(this.smoothSpeed)));
    ctx.save();
    ctx.font = 'italic 900 44px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = vehicle.boost > 0.15 ? '#7ef6ff' : '#ffffff';
    ctx.shadowColor = vehicle.boost > 0.15 ? 'rgba(0, 229, 255, 0.75)' : 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = vehicle.boost > 0.15 ? 16 : 8;
    ctx.fillText(spdStr, cx + 2, cy - 2);
    ctx.restore();

    ctx.font = '700 10px Orbitron, sans-serif';
    ctx.fillStyle = 'rgba(200, 215, 240, 0.62)';
    ctx.textAlign = 'center';
    ctx.fillText('KM/H', cx + 2, cy + 25);

    // 8. Slanted Glowing GEAR Badge
    const gearStr =
      vehicle.gear < 0 ? 'R' : vehicle.gear === 0 ? 'N' : String(vehicle.gear);
    const gx = cx + 48;
    const gy = cy + 44;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.transform(1, 0, -0.16, 1, 0, 0);
    ctx.fillStyle = isRedline
      ? `rgba(255, 34, 68, ${0.82 + redPulse * 0.18})`
      : 'rgba(255, 46, 136, 0.9)';
    ctx.shadowColor = isRedline ? '#ff1e42' : '#ff2e88';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.roundRect(-18, -16, 36, 32, 6);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = '900 21px Orbitron, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gearStr, 0, 1);
    ctx.restore();

    // 9. Indicator Pips (ABS / TCS / DRF)
    const pips: Array<{ lbl: string; on: boolean; col: string }> = [
      { lbl: 'ABS', on: vehicle.absActive, col: '#ffb800' },
      { lbl: 'TCS', on: vehicle.tcsActive, col: '#00e5ff' },
      { lbl: 'DRF', on: vehicle.isDrifting, col: '#ff2e88' },
    ];
    for (let i = 0; i < pips.length; i++) {
      const p = pips[i];
      const px = cx - 42 + i * 31;
      const py = cy + 68;
      ctx.fillStyle = p.on ? p.col : 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.roundRect(px - 13, py - 7, 26, 14, 3);
      ctx.fill();
      ctx.font = '800 8px Orbitron, sans-serif';
      ctx.fillStyle = p.on ? '#060a12' : 'rgba(255, 255, 255, 0.34)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.lbl, px, py + 0.5);
    }

    // 10. Nitrous Oxide Vertical Plasma Bar (left of dial, clear of RPM ticks)
    const nx = 60;
    const ny = 60;
    const nw = 10;
    const nh = 114;
    const nFrac = clamp(this.smoothNitro / 100, 0, 1);

    ctx.fillStyle = 'rgba(8, 14, 26, 0.78)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(nx, ny, nw, nh, 5);
    ctx.fill();
    ctx.stroke();

    if (nFrac > 0.01) {
      const fillH = (nh - 4) * nFrac;
      const nGrad = ctx.createLinearGradient(nx, ny + nh, nx, ny);
      nGrad.addColorStop(0, '#0077ff');
      nGrad.addColorStop(0.55, '#00e5ff');
      nGrad.addColorStop(1, '#ffffff');
      ctx.save();
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = vehicle.boost > 0.1 ? 16 : 6;
      ctx.fillStyle = nGrad;
      ctx.beginPath();
      ctx.roundRect(nx + 2, ny + nh - 2 - fillH, nw - 4, fillH, 3);
      ctx.fill();
      ctx.restore();
    }

    ctx.font = '800 8px Orbitron, sans-serif';
    ctx.fillStyle = vehicle.boost > 0.1 ? '#7ef6ff' : 'rgba(0, 229, 255, 0.78)';
    ctx.textAlign = 'center';
    ctx.fillText('N2O', nx + nw * 0.5, ny + nh + 12);

    // 11. Compact Live G-Force Ball Meter (far left)
    const gCx = 30;
    const gCy = 152;
    const gR = 24;

    ctx.fillStyle = 'rgba(6, 10, 18, 0.76)';
    ctx.beginPath();
    ctx.arc(gCx, gCy, gR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(gCx, gCy, gR * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.stroke();

    // Crosshairs
    ctx.beginPath();
    ctx.moveTo(gCx - gR + 3, gCy);
    ctx.lineTo(gCx + gR - 3, gCy);
    ctx.moveTo(gCx, gCy - gR + 3);
    ctx.lineTo(gCx, gCy + gR - 3);
    ctx.stroke();

    // Trail dots
    const len = this.gTrailX.length;
    for (let i = 0; i < len; i++) {
      const idx = (this.gTrailHead - i + len) % len;
      const alpha = (1 - i / len) * 0.45;
      const dx = this.gTrailX[idx] * (gR - 4);
      const dy = this.gTrailY[idx] * (gR - 4);
      ctx.fillStyle = `rgba(0, 229, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(gCx + dx, gCy + dy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Current G ball
    const curGx = gCx + this.gTrailX[this.gTrailHead] * (gR - 4);
    const curGy = gCy + this.gTrailY[this.gTrailHead] * (gR - 4);
    ctx.save();
    ctx.shadowColor = '#ff2e88';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ff2e88';
    ctx.beginPath();
    ctx.arc(curGx, curGy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(curGx, curGy, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.font = '800 8px Orbitron, sans-serif';
    ctx.fillStyle = 'rgba(200, 215, 240, 0.68)';
    ctx.textAlign = 'center';
    ctx.fillText('G', gCx, gCy + gR + 11);

    ctx.restore();
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('resize', this.onResize);
    this.minimap.dispose();
    this.menus.dispose();
    this.photoUI.dispose();
    this.container.remove();
  }
}

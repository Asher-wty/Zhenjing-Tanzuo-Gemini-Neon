import '../styles/cinema.css';
import {
  ATMOSPHERE_PALETTES,
  type ActDefinition,
  type AtmosphereMoodId,
  type CameraPresetId,
  type ExperienceMode,
  type OverridableParamKey,
  type SimulationState,
  type TelemetryStats,
} from '../types';

export interface HudCallbacks {
  onStartDirector: () => void;
  onStartExplore: () => void;
  onTogglePlay: () => void;
  onSeekTime: (seconds: number) => void;
  onSelectAct: (actIndex: number) => void;
  onSetMode: (mode: ExperienceMode) => void;
  onSelectMood: (mood: AtmosphereMoodId) => void;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  onParamChange: (patch: Partial<SimulationState>) => void;
  onResetOverrides: () => void;
  onTriggerIgnition: () => void;
  onToggleAudio: () => void;
  onCaptureScreenshot: () => void;
}

interface SliderSpec {
  key: OverridableParamKey;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}

const SLIDER_SPECS: readonly SliderSpec[] = [
  {
    key: 'solarPower',
    label: 'Solar Power',
    min: 0,
    max: 1.5,
    step: 0.01,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'ringAlignment',
    label: 'Ring Alignment',
    min: 0,
    max: 1.0,
    step: 0.01,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'petalAperture',
    label: 'Petal Aperture',
    min: 0,
    max: 1.0,
    step: 0.01,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'cloudStorm',
    label: 'Cloud Storm',
    min: 0,
    max: 1.0,
    step: 0.01,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'bloomStrength',
    label: 'Bloom Intensity',
    min: 0,
    max: 1.6,
    step: 0.01,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'anamorphicStrength',
    label: 'Anamorphic Flare',
    min: 0,
    max: 1.5,
    step: 0.01,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'timeScale',
    label: 'Time Scale',
    min: 0.1,
    max: 2.0,
    step: 0.05,
    format: (v) => `${v.toFixed(2)}×`,
  },
];

const MOOD_ORDER: readonly AtmosphereMoodId[] = ['ignition', 'eclipse', 'nebula', 'dawn'];

const CAMERA_PRESETS: ReadonlyArray<{ id: CameraPresetId; label: string }> = [
  { id: 'panorama', label: 'IMAX Panorama' },
  { id: 'core', label: 'Singularity Core' },
  { id: 'rings', label: 'Astrolabe Rings' },
  { id: 'cloudskim', label: 'Cloud Sea Skim' },
  { id: 'arch', label: 'Sanctuary Arch' },
  { id: 'zenith', label: 'Zenith Orbital' },
];

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

// Precision geometric SVG icons (zero emoji, hairline Swiss-horology stroke craft)
const ICON_PLAY = `<svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M3 1.8L10.4 6L3 10.2V1.8Z"/></svg>`;
const ICON_PAUSE = `<svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect x="2.4" y="2" width="2.4" height="8"/><rect x="7.2" y="2" width="2.4" height="8"/></svg>`;
const ICON_ORBIT = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><circle cx="8" cy="8" r="2.2"/><ellipse cx="8" cy="8" rx="6.6" ry="3.1" transform="rotate(-24 8 8)"/></svg>`;
const ICON_IGNITE = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="M8 1.4L9.7 6.3L14.6 8L9.7 9.7L8 14.6L6.3 9.7L1.4 8L6.3 6.3L8 1.4Z"/></svg>`;
const ICON_PHOTO = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="M2 5.2V3.2H4.6M11.4 3.2H14V5.2M14 10.8V12.8H11.4M4.6 12.8H2V10.8"/><circle cx="8" cy="8" r="2.1"/></svg>`;
const ICON_CAPTURE = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><rect x="1.8" y="3.8" width="12.4" height="8.8" rx="1"/><circle cx="8" cy="8.2" r="2.5"/><path d="M5.6 3.8L6.5 2.4H9.5L10.4 3.8"/></svg>`;
const ICON_CONSOLE = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="M2 4.2H14M2 8H14M2 11.8H14"/><circle cx="5.4" cy="4.2" r="1.4" fill="#070a12"/><circle cx="10.6" cy="8" r="1.4" fill="#070a12"/><circle cx="6.8" cy="11.8" r="1.4" fill="#070a12"/></svg>`;
const ICON_CLOSE = `<svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.35" aria-hidden="true"><path d="M3 3L11 11M11 3L3 11"/></svg>`;
const ICON_RESET = `<svg width="11" height="11" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="M2.5 7A4.5 4.5 0 1 1 3.9 10.2"/><path d="M2.5 3.6V7H5.9"/></svg>`;

function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatTriangles(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '0';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(2)}M`;
  if (count >= 10_000) return `${Math.round(count / 1000)}K`;
  if (count >= 1_000) return `${(count / 1000).toFixed(1)}K`;
  return String(Math.round(count));
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

interface SliderControlRef {
  spec: SliderSpec;
  input: HTMLInputElement;
  valueEl: HTMLSpanElement;
  lastFormatted: string;
}

export class HudController {
  private readonly container: HTMLElement;
  private readonly acts: readonly ActDefinition[];
  private readonly callbacks: HudCallbacks;

  private readonly root: HTMLDivElement;
  private readonly introEl: HTMLElement;
  private readonly telemetryEl: HTMLDivElement;
  private readonly igniteBtn: HTMLButtonElement;
  private readonly audioBtn: HTMLButtonElement;
  private readonly photoBtn: HTMLButtonElement;
  private readonly consoleBtn: HTMLButtonElement;
  private readonly eqBars: HTMLSpanElement[] = [];

  private readonly actContentEl: HTMLDivElement;
  private readonly actTagEl: HTMLDivElement;
  private readonly actTitleEl: HTMLHeadingElement;
  private readonly actCaptionEl: HTMLParagraphElement;

  private readonly playBtn: HTMLButtonElement;
  private readonly timelineEl: HTMLDivElement;
  private readonly trackHitEl: HTMLDivElement;
  private readonly progressFillEl: HTMLDivElement;
  private readonly playheadEl: HTMLDivElement;
  private readonly tooltipEl: HTMLDivElement;
  private readonly chapterButtons: HTMLButtonElement[] = [];
  private readonly timeCurEl: HTMLSpanElement;
  private readonly timeDurEl: HTMLSpanElement;
  private readonly modeDirectorBtn: HTMLButtonElement;
  private readonly modeExploreBtn: HTMLButtonElement;

  private readonly drawerEl: HTMLElement;
  private readonly overrideBadgeEl: HTMLSpanElement;
  private readonly moodButtons = new Map<AtmosphereMoodId, HTMLButtonElement>();
  private readonly presetButtons = new Map<CameraPresetId, HTMLButtonElement>();
  private readonly sliders = new Map<OverridableParamKey, SliderControlRef>();
  private readonly activeSliders = new Set<OverridableParamKey>();

  private readonly shutterEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;

  private consoleOpen = false;
  private photoMode = false;
  private activePreset: CameraPresetId | null = null;
  private isScrubbing = false;

  // Cached state to avoid unnecessary DOM writes at 60 FPS
  private lastMode: ExperienceMode | null = null;
  private lastMood: AtmosphereMoodId | null = null;
  private lastPlaying: boolean | null = null;
  private lastActIndex = -1;
  private lastDuration = 65;
  private lastProgress = -1;
  private lastCurText = '';
  private lastDurText = '';
  private lastTelemetryText = '';
  private lastMuted: boolean | null = null;
  private lastHasOverrides: boolean | null = null;
  private lastPulsing: boolean | null = null;

  private igniteFlashTimer: number | null = null;
  private toastTimer: number | null = null;
  private shutterTimer: number | null = null;
  private lastShutterMs = 0;

  private readonly cleanupFns: Array<() => void> = [];

  constructor(container: HTMLElement, acts: ActDefinition[], callbacks: HudCallbacks) {
    this.container = container;
    this.acts = acts;
    this.callbacks = callbacks;

    const totalDuration =
      acts.length > 0 ? acts[acts.length - 1].endTime : 65;
    this.lastDuration = totalDuration > 0 ? totalDuration : 65;

    // Root HUD container
    this.root = document.createElement('div');
    this.root.className = 'hyp-hud';
    this.root.dataset.mode = 'intro';

    // 1. Cinema Letterbox Bars (2.39:1 feel)
    const lbTop = document.createElement('div');
    lbTop.className = 'hyp-letterbox hyp-letterbox--top';
    lbTop.setAttribute('aria-hidden', 'true');
    const lbBottom = document.createElement('div');
    lbBottom.className = 'hyp-letterbox hyp-letterbox--bottom';
    lbBottom.setAttribute('aria-hidden', 'true');
    this.root.append(lbTop, lbBottom);

    // 2. Opening Title Veil (mode === 'intro')
    this.introEl = this.buildIntroVeil();
    this.root.appendChild(this.introEl);

    // 3. Top Minimal Bar
    const {
      topbar,
      telemetryEl,
      igniteBtn,
      audioBtn,
      photoBtn,
      consoleBtn,
      eqBars,
    } = this.buildTopBar();
    this.telemetryEl = telemetryEl;
    this.igniteBtn = igniteBtn;
    this.audioBtn = audioBtn;
    this.photoBtn = photoBtn;
    this.consoleBtn = consoleBtn;
    this.eqBars = eqBars;
    this.root.appendChild(topbar);

    // 4. Act Title & Poetic Caption Overlay (Lower-Left Safe Area)
    const { actOverlay, actContentEl, actTagEl, actTitleEl, actCaptionEl } =
      this.buildActOverlay();
    this.actContentEl = actContentEl;
    this.actTagEl = actTagEl;
    this.actTitleEl = actTitleEl;
    this.actCaptionEl = actCaptionEl;
    this.root.appendChild(actOverlay);

    // 5. Bottom Film Timeline & Mode Bar
    const {
      bottombar,
      playBtn,
      timelineEl,
      trackHitEl,
      progressFillEl,
      playheadEl,
      tooltipEl,
      timeCurEl,
      timeDurEl,
      modeDirectorBtn,
      modeExploreBtn,
    } = this.buildBottomBar();
    this.playBtn = playBtn;
    this.timelineEl = timelineEl;
    this.trackHitEl = trackHitEl;
    this.progressFillEl = progressFillEl;
    this.playheadEl = playheadEl;
    this.tooltipEl = tooltipEl;
    this.timeCurEl = timeCurEl;
    this.timeDurEl = timeDurEl;
    this.modeDirectorBtn = modeDirectorBtn;
    this.modeExploreBtn = modeExploreBtn;
    this.root.appendChild(bottombar);

    // 6. Collapsible Director's Console Drawer (closed by default)
    const { drawerEl, overrideBadgeEl } = this.buildDrawer();
    this.drawerEl = drawerEl;
    this.overrideBadgeEl = overrideBadgeEl;
    this.root.appendChild(drawerEl);

    // 7. Photo Mode Restore Pill
    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'hyp-photo-restore';
    restoreBtn.setAttribute('aria-label', 'Exit Photo Mode');
    restoreBtn.innerHTML = `${ICON_PHOTO}<span>RESTORE HUD · H</span>`;
    this.stopCanvasPropagation(restoreBtn);
    this.listen(restoreBtn, 'click', () => this.setPhotoMode(false));
    this.root.appendChild(restoreBtn);

    // 8. Shutter Flash & Capture Toast
    this.shutterEl = document.createElement('div');
    this.shutterEl.className = 'hyp-shutter';
    this.shutterEl.setAttribute('aria-hidden', 'true');
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hyp-toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.toastEl.textContent = 'FRAME CAPTURED · PNG';
    this.root.append(this.shutterEl, this.toastEl);

    // Bind timeline scrubbing & global keyboard shortcuts
    this.bindTimelineInteractions();
    this.bindKeyboardShortcuts();

    // Populate initial act display if available
    if (this.acts.length > 0) {
      this.applyActDisplay(0, false);
    }

    this.container.appendChild(this.root);
  }

  private buildIntroVeil(): HTMLElement {
    const intro = document.createElement('section');
    intro.className = 'hyp-intro';
    intro.setAttribute('aria-label', 'HYPERION: The Sunforge Opening Title');

    // Subtle 70mm cinema gate corner registration brackets
    for (const pos of ['tl', 'tr', 'bl', 'br']) {
      const corner = document.createElement('span');
      corner.className = `hyp-intro__corner hyp-intro__corner--${pos}`;
      corner.setAttribute('aria-hidden', 'true');
      intro.appendChild(corner);
    }

    // Upper monumental title lockup (keeps central 3D Sunforge crystal clear)
    const hero = document.createElement('header');
    hero.className = 'hyp-intro__hero';

    const eyebrow = document.createElement('div');
    eyebrow.className = 'hyp-intro__eyebrow';
    eyebrow.textContent = 'REAL-TIME PROCEDURAL WEBGL CINEMA';

    const title = document.createElement('h1');
    title.className = 'hyp-intro__title';
    title.textContent = 'HYPERION';

    const subtitle = document.createElement('p');
    subtitle.className = 'hyp-intro__subtitle';
    subtitle.innerHTML =
      `THE SUNFORGE<span class="hyp-intro__subtitle-sep">·</span>赫利俄斯<span class="hyp-intro__subtitle-sep">·</span>铸日圣殿`;

    hero.append(eyebrow, title, subtitle);

    // Open central aperture so the live rotating Sunforge shines straight through
    const aperture = document.createElement('div');
    aperture.className = 'hyp-intro__aperture';
    aperture.setAttribute('aria-hidden', 'true');

    // Lower editorial CTA row + technical colophon
    const footer = document.createElement('footer');
    footer.className = 'hyp-intro__footer';

    const actions = document.createElement('div');
    actions.className = 'hyp-intro__actions';

    const startDirectorBtn = document.createElement('button');
    startDirectorBtn.type = 'button';
    startDirectorBtn.className = 'hyp-cta hyp-cta--primary';
    startDirectorBtn.innerHTML = `${ICON_PLAY}<span>BEGIN SEQUENCE</span>`;
    this.stopCanvasPropagation(startDirectorBtn);
    this.listen(startDirectorBtn, 'click', () => {
      this.callbacks.onStartDirector();
    });

    const startExploreBtn = document.createElement('button');
    startExploreBtn.type = 'button';
    startExploreBtn.className = 'hyp-cta hyp-cta--ghost';
    startExploreBtn.innerHTML = `${ICON_ORBIT}<span>FREE EXPLORE</span>`;
    this.stopCanvasPropagation(startExploreBtn);
    this.listen(startExploreBtn, 'click', () => {
      this.callbacks.onStartExplore();
    });

    actions.append(startDirectorBtn, startExploreBtn);

    const colophon = document.createElement('p');
    colophon.className = 'hyp-intro__colophon';
    colophon.textContent =
      'PROCEDURAL 3D GEOMETRY · CUSTOM GLSL SHADERS · GENERATIVE WEB AUDIO';

    footer.append(actions, colophon);
    intro.append(hero, aperture, footer);

    return intro;
  }

  private buildTopBar() {
    const topbar = document.createElement('header');
    topbar.className = 'hyp-topbar';
    this.stopCanvasPropagation(topbar);

    const left = document.createElement('div');
    left.className = 'hyp-topbar__left';

    const wordmark = document.createElement('button');
    wordmark.type = 'button';
    wordmark.className = 'hyp-wordmark';
    wordmark.title = 'Return to Opening Title';
    wordmark.innerHTML =
      `<span class="hyp-status-dot" aria-hidden="true"></span>` +
      `<span class="hyp-wordmark__brand">HYPERION</span>` +
      `<span class="hyp-wordmark__slash" aria-hidden="true">//</span>` +
      `<span class="hyp-wordmark__sub">SUNFORGE</span>`;
    this.listen(wordmark, 'click', () => {
      this.setConsoleOpen(false);
      this.callbacks.onSetMode('intro');
    });

    const telemetryEl = document.createElement('div');
    telemetryEl.className = 'hyp-telemetry';
    telemetryEl.setAttribute('aria-label', 'Live performance telemetry');
    telemetryEl.innerHTML =
      `<span>60 FPS</span><span class="hyp-telemetry__sep">·</span><span>0 TRIS</span><span class="hyp-telemetry__sep">·</span><span>1440×900</span>`;

    left.append(wordmark, telemetryEl);

    const actions = document.createElement('div');
    actions.className = 'hyp-topbar__actions';

    // IGNITE
    const igniteBtn = document.createElement('button');
    igniteBtn.type = 'button';
    igniteBtn.className = 'hyp-pill hyp-pill--ignite';
    igniteBtn.title = 'Trigger Supernova Pulse (I)';
    igniteBtn.setAttribute('aria-label', 'Trigger Supernova Pulse');
    igniteBtn.innerHTML = `${ICON_IGNITE}<span class="hyp-pill__label">IGNITE</span>`;
    this.listen(igniteBtn, 'click', () => this.triggerIgniteAction());

    // AUDIO (with animated 4-bar live level meter)
    const audioBtn = document.createElement('button');
    audioBtn.type = 'button';
    audioBtn.className = 'hyp-pill hyp-pill--audio';
    audioBtn.title = 'Toggle Cinema Score Audio (M)';
    audioBtn.setAttribute('aria-label', 'Toggle Audio');
    const eq = document.createElement('span');
    eq.className = 'hyp-eq';
    eq.setAttribute('aria-hidden', 'true');
    const eqBars: HTMLSpanElement[] = [];
    for (let i = 0; i < 4; i++) {
      const bar = document.createElement('span');
      bar.className = 'hyp-eq__bar';
      eq.appendChild(bar);
      eqBars.push(bar);
    }
    const audioLabel = document.createElement('span');
    audioLabel.className = 'hyp-pill__label';
    audioLabel.textContent = 'AUDIO';
    audioBtn.append(eq, audioLabel);
    this.listen(audioBtn, 'click', () => this.callbacks.onToggleAudio());

    // PHOTO
    const photoBtn = document.createElement('button');
    photoBtn.type = 'button';
    photoBtn.className = 'hyp-pill';
    photoBtn.title = 'Toggle Photo Mode (H)';
    photoBtn.setAttribute('aria-label', 'Toggle Photo Mode');
    photoBtn.innerHTML = `${ICON_PHOTO}<span class="hyp-pill__label">PHOTO</span>`;
    this.listen(photoBtn, 'click', () => this.setPhotoMode(!this.photoMode));

    // CAPTURE
    const captureBtn = document.createElement('button');
    captureBtn.type = 'button';
    captureBtn.className = 'hyp-pill';
    captureBtn.title = 'Capture High-Res PNG Screenshot';
    captureBtn.setAttribute('aria-label', 'Capture PNG Screenshot');
    captureBtn.innerHTML = `${ICON_CAPTURE}<span class="hyp-pill__label">CAPTURE</span>`;
    this.listen(captureBtn, 'click', () => {
      this.callbacks.onCaptureScreenshot();
      this.flashShutter();
    });

    // CONSOLE
    const consoleBtn = document.createElement('button');
    consoleBtn.type = 'button';
    consoleBtn.className = 'hyp-pill';
    consoleBtn.title = "Toggle Director's Console (C)";
    consoleBtn.setAttribute('aria-label', "Toggle Director's Console");
    consoleBtn.setAttribute('aria-expanded', 'false');
    consoleBtn.innerHTML = `${ICON_CONSOLE}<span class="hyp-pill__label">CONSOLE</span>`;
    this.listen(consoleBtn, 'click', () => this.setConsoleOpen(!this.consoleOpen));

    actions.append(igniteBtn, audioBtn, photoBtn, captureBtn, consoleBtn);
    topbar.append(left, actions);

    return {
      topbar,
      telemetryEl,
      igniteBtn,
      audioBtn,
      photoBtn,
      consoleBtn,
      eqBars,
    };
  }

  private buildActOverlay() {
    const actOverlay = document.createElement('aside');
    actOverlay.className = 'hyp-act-overlay';
    actOverlay.setAttribute('aria-live', 'polite');

    const actContentEl = document.createElement('div');
    actContentEl.className = 'hyp-act-overlay__content';

    const actTagEl = document.createElement('div');
    actTagEl.className = 'hyp-act-overlay__tag';

    const actTitleEl = document.createElement('h2');
    actTitleEl.className = 'hyp-act-overlay__title';

    const actCaptionEl = document.createElement('p');
    actCaptionEl.className = 'hyp-act-overlay__caption';

    actContentEl.append(actTagEl, actTitleEl, actCaptionEl);
    actOverlay.appendChild(actContentEl);

    return { actOverlay, actContentEl, actTagEl, actTitleEl, actCaptionEl };
  }

  private buildBottomBar() {
    const bottombar = document.createElement('footer');
    bottombar.className = 'hyp-bottombar';
    this.stopCanvasPropagation(bottombar);

    const transport = document.createElement('div');
    transport.className = 'hyp-bottombar__transport';

    // Play / Pause button
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'hyp-play-btn';
    playBtn.title = 'Play / Pause (Space)';
    playBtn.setAttribute('aria-label', 'Pause Sequence');
    playBtn.innerHTML = ICON_PAUSE;
    this.listen(playBtn, 'click', () => this.callbacks.onTogglePlay());

    // 5-Chapter Film Timeline Scrubber
    const timelineEl = document.createElement('div');
    timelineEl.className = 'hyp-timeline';

    const chaptersRow = document.createElement('div');
    chaptersRow.className = 'hyp-timeline__chapters';

    const ticksRow = document.createElement('div');
    ticksRow.className = 'hyp-timeline__ticks';

    const totalDur = this.lastDuration > 0 ? this.lastDuration : 65;

    this.acts.forEach((act, idx) => {
      const segDur = Math.max(1, act.endTime - act.startTime);
      const pct = (segDur / totalDur) * 100;

      const chapBtn = document.createElement('button');
      chapBtn.type = 'button';
      chapBtn.className = 'hyp-chapter';
      chapBtn.style.flex = `${segDur} 1 0%`;
      chapBtn.title = `${act.code} · ${act.title} (${idx + 1})`;
      chapBtn.setAttribute('aria-label', `Jump to ${act.code}: ${act.title}`);

      const roman = document.createElement('span');
      roman.className = 'hyp-chapter__roman';
      roman.textContent = ROMAN_NUMERALS[idx] ?? String(idx + 1);

      const name = document.createElement('span');
      name.className = 'hyp-chapter__name';
      name.textContent = act.title;

      chapBtn.append(roman, name);
      this.listen(chapBtn, 'click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectAct(act.index);
      });
      chaptersRow.appendChild(chapBtn);
      this.chapterButtons.push(chapBtn);

      const tickSeg = document.createElement('span');
      tickSeg.className = 'hyp-timeline__tick-seg';
      tickSeg.style.width = `${pct}%`;
      ticksRow.appendChild(tickSeg);
    });

    const trackHitEl = document.createElement('div');
    trackHitEl.className = 'hyp-timeline__track-hit';
    trackHitEl.setAttribute('role', 'slider');
    trackHitEl.setAttribute('aria-label', 'Sequence Timeline');
    trackHitEl.setAttribute('aria-valuemin', '0');
    trackHitEl.setAttribute('aria-valuemax', String(Math.round(totalDur)));
    trackHitEl.setAttribute('aria-valuenow', '0');
    trackHitEl.tabIndex = 0;

    const rail = document.createElement('div');
    rail.className = 'hyp-timeline__rail';

    const progressFillEl = document.createElement('div');
    progressFillEl.className = 'hyp-timeline__progress';

    const playheadEl = document.createElement('div');
    playheadEl.className = 'hyp-timeline__playhead';

    rail.append(ticksRow, progressFillEl, playheadEl);
    trackHitEl.appendChild(rail);

    const tooltipEl = document.createElement('div');
    tooltipEl.className = 'hyp-timeline__tooltip';
    tooltipEl.setAttribute('aria-hidden', 'true');

    timelineEl.append(tooltipEl, chaptersRow, trackHitEl);

    // Tabular monospace timecode
    const timecode = document.createElement('div');
    timecode.className = 'hyp-timecode';
    const timeCurEl = document.createElement('span');
    timeCurEl.textContent = '00:00';
    const timeSep = document.createElement('span');
    timeSep.className = 'hyp-timecode__sep';
    timeSep.textContent = ' / ';
    const timeDurEl = document.createElement('span');
    timeDurEl.className = 'hyp-timecode__dur';
    timeDurEl.textContent = formatTimecode(totalDur);
    timecode.append(timeCurEl, timeSep, timeDurEl);

    transport.append(playBtn, timelineEl, timecode);

    // Segmented Mode Toggle: DIRECTOR'S CUT | FREE ORBIT
    const modeSwitch = document.createElement('div');
    modeSwitch.className = 'hyp-mode-switch';
    modeSwitch.setAttribute('role', 'group');
    modeSwitch.setAttribute('aria-label', 'Camera Experience Mode');

    const modeDirectorBtn = document.createElement('button');
    modeDirectorBtn.type = 'button';
    modeDirectorBtn.className = 'hyp-mode-btn is-active';
    modeDirectorBtn.textContent = "DIRECTOR'S CUT";
    this.listen(modeDirectorBtn, 'click', () => this.callbacks.onSetMode('director'));

    const modeExploreBtn = document.createElement('button');
    modeExploreBtn.type = 'button';
    modeExploreBtn.className = 'hyp-mode-btn';
    modeExploreBtn.textContent = 'FREE ORBIT';
    this.listen(modeExploreBtn, 'click', () => this.callbacks.onSetMode('explore'));

    modeSwitch.append(modeDirectorBtn, modeExploreBtn);
    bottombar.append(transport, modeSwitch);

    return {
      bottombar,
      playBtn,
      timelineEl,
      trackHitEl,
      progressFillEl,
      playheadEl,
      tooltipEl,
      timeCurEl,
      timeDurEl,
      modeDirectorBtn,
      modeExploreBtn,
    };
  }

  private buildDrawer() {
    const drawerEl = document.createElement('aside');
    drawerEl.className = 'hyp-drawer';
    drawerEl.setAttribute('aria-label', "Director's Console");
    drawerEl.setAttribute('aria-hidden', 'true');
    this.stopCanvasPropagation(drawerEl);

    // Header
    const header = document.createElement('div');
    header.className = 'hyp-drawer__header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'hyp-drawer__title-group';

    const title = document.createElement('h2');
    title.className = 'hyp-drawer__title';
    title.textContent = "DIRECTOR'S CONSOLE";

    const overrideBadgeEl = document.createElement('span');
    overrideBadgeEl.className = 'hyp-drawer__override-badge';
    overrideBadgeEl.textContent = 'MANUAL';

    titleGroup.append(title, overrideBadgeEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hyp-drawer__close';
    closeBtn.title = 'Close Console (C)';
    closeBtn.setAttribute('aria-label', 'Close Console');
    closeBtn.innerHTML = ICON_CLOSE;
    this.listen(closeBtn, 'click', () => this.setConsoleOpen(false));

    header.append(titleGroup, closeBtn);

    // Body
    const body = document.createElement('div');
    body.className = 'hyp-drawer__body';

    // Section 1: Atmosphere Worlds (2x2 visual swatch grid)
    const moodSection = document.createElement('section');
    moodSection.className = 'hyp-section';
    const moodLabel = document.createElement('div');
    moodLabel.className = 'hyp-section__label';
    moodLabel.textContent = 'ATMOSPHERE WORLDS';

    const moodGrid = document.createElement('div');
    moodGrid.className = 'hyp-mood-grid';

    for (const moodId of MOOD_ORDER) {
      const palette = ATMOSPHERE_PALETTES[moodId];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hyp-mood-btn';
      btn.dataset.mood = moodId;

      const orb = document.createElement('span');
      orb.className = 'hyp-mood-orb';
      orb.setAttribute('aria-hidden', 'true');
      orb.style.background = `radial-gradient(circle at 34% 30%, ${palette.starCoreMid} 0%, ${palette.starCorona} 48%, ${palette.skyHorizon} 100%)`;

      const meta = document.createElement('span');
      meta.className = 'hyp-mood-meta';

      const nameEl = document.createElement('span');
      nameEl.className = 'hyp-mood-name';
      nameEl.textContent = palette.name;

      const subEl = document.createElement('span');
      subEl.className = 'hyp-mood-sub';
      subEl.textContent = palette.subtitle;

      meta.append(nameEl, subEl);
      btn.append(orb, meta);

      this.listen(btn, 'click', () => {
        this.callbacks.onSelectMood(moodId);
      });

      moodGrid.appendChild(btn);
      this.moodButtons.set(moodId, btn);
    }
    moodSection.append(moodLabel, moodGrid);

    // Section 2: Camera Perspectives (2x3 refined button grid)
    const presetSection = document.createElement('section');
    presetSection.className = 'hyp-section';
    const presetLabel = document.createElement('div');
    presetLabel.className = 'hyp-section__label';
    presetLabel.textContent = 'CAMERA PERSPECTIVES';

    const presetGrid = document.createElement('div');
    presetGrid.className = 'hyp-preset-grid';

    for (const preset of CAMERA_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hyp-preset-btn';
      btn.textContent = preset.label;
      this.listen(btn, 'click', () => {
        this.setActivePreset(preset.id);
        this.callbacks.onSelectCameraPreset(preset.id);
      });
      presetGrid.appendChild(btn);
      this.presetButtons.set(preset.id, btn);
    }
    presetSection.append(presetLabel, presetGrid);

    // Section 3: Live Simulation Parameters (7 hairline sliders)
    const sliderSection = document.createElement('section');
    sliderSection.className = 'hyp-section';
    const sliderLabel = document.createElement('div');
    sliderLabel.className = 'hyp-section__label';
    sliderLabel.textContent = 'SIMULATION PARAMETERS';

    const slidersWrap = document.createElement('div');
    slidersWrap.className = 'hyp-sliders';

    for (const spec of SLIDER_SPECS) {
      const row = document.createElement('div');
      row.className = 'hyp-slider-row';

      const head = document.createElement('div');
      head.className = 'hyp-slider-head';

      const inputId = `hyp-slider-${spec.key}`;
      const label = document.createElement('label');
      label.className = 'hyp-slider-label';
      label.htmlFor = inputId;
      label.textContent = spec.label;

      const valueEl = document.createElement('span');
      valueEl.className = 'hyp-slider-value';
      valueEl.textContent = spec.format(spec.min);

      head.append(label, valueEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.id = inputId;
      input.className = 'hyp-range';
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = String(spec.step);
      input.value = String(spec.min);

      const ref: SliderControlRef = {
        spec,
        input,
        valueEl,
        lastFormatted: '',
      };

      this.listen(input, 'pointerdown', () => {
        this.activeSliders.add(spec.key);
      });
      this.listen(input, 'pointerup', () => {
        this.activeSliders.delete(spec.key);
      });
      this.listen(input, 'pointercancel', () => {
        this.activeSliders.delete(spec.key);
      });
      this.listen(input, 'blur', () => {
        this.activeSliders.delete(spec.key);
      });
      this.listen(input, 'input', () => {
        const val = parseFloat(input.value);
        this.renderSliderValue(ref, val);
        this.callbacks.onParamChange({ [spec.key]: val });
      });

      row.append(head, input);
      slidersWrap.appendChild(row);
      this.sliders.set(spec.key, ref);
    }
    sliderSection.append(sliderLabel, slidersWrap);

    // Section 4: Actions
    const actionSection = document.createElement('section');
    actionSection.className = 'hyp-section';

    const actionWrap = document.createElement('div');
    actionWrap.className = 'hyp-drawer-actions';

    const supernovaBtn = document.createElement('button');
    supernovaBtn.type = 'button';
    supernovaBtn.className = 'hyp-btn-supernova';
    supernovaBtn.innerHTML = `${ICON_IGNITE}<span>TRIGGER SUPERNOVA PULSE</span>`;
    this.listen(supernovaBtn, 'click', () => this.triggerIgniteAction());

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'hyp-btn-reset';
    resetBtn.innerHTML = `${ICON_RESET}<span>RESET TO DIRECTOR</span>`;
    this.listen(resetBtn, 'click', () => {
      this.setActivePreset(null);
      this.callbacks.onResetOverrides();
    });

    actionWrap.append(supernovaBtn, resetBtn);
    actionSection.appendChild(actionWrap);

    // Section 5: Subtle Keyboard Shortcuts Legend
    const shortcuts = document.createElement('div');
    shortcuts.className = 'hyp-shortcuts';
    shortcuts.setAttribute('aria-label', 'Keyboard shortcuts');
    const items: ReadonlyArray<[string, string]> = [
      ['Space', 'Play'],
      ['1–5', 'Acts'],
      ['I', 'Ignite'],
      ['H', 'Photo'],
      ['C', 'Console'],
      ['M', 'Mute'],
    ];
    for (const [keyText, desc] of items) {
      const item = document.createElement('span');
      item.className = 'hyp-shortcut-item';
      item.innerHTML = `<kbd>${keyText}</kbd><span>${desc}</span>`;
      shortcuts.appendChild(item);
    }

    body.append(moodSection, presetSection, sliderSection, actionSection, shortcuts);
    drawerEl.append(header, body);

    return { drawerEl, overrideBadgeEl };
  }

  private bindTimelineInteractions(): void {
    const computeFraction = (clientX: number): number => {
      const rect = this.trackHitEl.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    };

    const seekFromClientX = (clientX: number): void => {
      const frac = computeFraction(clientX);
      const targetTime = frac * this.lastDuration;
      this.updateProgressVisual(frac);
      this.callbacks.onSeekTime(targetTime);
      this.updateTimelineTooltip(frac);
    };

    this.listen(this.trackHitEl, 'pointerdown', (e) => {
      const pe = e as PointerEvent;
      if (pe.button !== 0) return;
      this.isScrubbing = true;
      this.timelineEl.classList.add('is-scrubbing');
      this.trackHitEl.setPointerCapture(pe.pointerId);
      seekFromClientX(pe.clientX);
    });

    this.listen(this.trackHitEl, 'pointermove', (e) => {
      const pe = e as PointerEvent;
      const frac = computeFraction(pe.clientX);
      if (this.isScrubbing) {
        seekFromClientX(pe.clientX);
      } else {
        this.updateTimelineTooltip(frac);
      }
    });

    const endScrub = (e: Event) => {
      if (!this.isScrubbing) return;
      const pe = e as PointerEvent;
      this.isScrubbing = false;
      this.timelineEl.classList.remove('is-scrubbing');
      if (this.trackHitEl.hasPointerCapture(pe.pointerId)) {
        this.trackHitEl.releasePointerCapture(pe.pointerId);
      }
    };

    this.listen(this.trackHitEl, 'pointerup', endScrub);
    this.listen(this.trackHitEl, 'pointercancel', endScrub);

    this.listen(this.timelineEl, 'pointermove', (e) => {
      const pe = e as PointerEvent;
      const frac = computeFraction(pe.clientX);
      this.updateTimelineTooltip(frac);
    });

    this.listen(this.timelineEl, 'pointerleave', () => {
      if (!this.isScrubbing) {
        this.tooltipEl.classList.remove('is-visible');
      }
    });

    // Keyboard scrubbing when slider track is focused
    this.listen(this.trackHitEl, 'keydown', (e) => {
      const ke = e as KeyboardEvent;
      if (ke.key === 'ArrowRight' || ke.key === 'ArrowLeft') {
        ke.preventDefault();
        const delta = ke.key === 'ArrowRight' ? 2 : -2;
        const curSec = Math.max(0, this.lastProgress) * this.lastDuration;
        const nextSec = Math.max(0, Math.min(this.lastDuration, curSec + delta));
        this.callbacks.onSeekTime(nextSec);
      }
    });
  }

  private updateTimelineTooltip(frac: number): void {
    const hoverTime = frac * this.lastDuration;
    const act = this.findActAtTime(hoverTime);
    const clampedLeft = Math.max(8, Math.min(92, frac * 100));
    this.tooltipEl.style.left = `${clampedLeft.toFixed(2)}%`;
    if (act) {
      this.tooltipEl.innerHTML = `<span class="hyp-timeline__tooltip-code">${act.code}</span> · ${act.title} · ${formatTimecode(hoverTime)}`;
    } else {
      this.tooltipEl.textContent = formatTimecode(hoverTime);
    }
    this.tooltipEl.classList.add('is-visible');
  }

  private findActAtTime(seconds: number): ActDefinition | undefined {
    for (let i = 0; i < this.acts.length; i++) {
      const act = this.acts[i];
      if (seconds >= act.startTime && (seconds < act.endTime || i === this.acts.length - 1)) {
        return act;
      }
    }
    return this.acts[0];
  }

  private bindKeyboardShortcuts(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) {
        return;
      }

      if (e.key === 'Escape') {
        if (this.photoMode) {
          this.setPhotoMode(false);
        } else if (this.consoleOpen) {
          this.setConsoleOpen(false);
        }
        return;
      }

      if (e.code === 'Space') {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        if (this.lastMode === 'intro') {
          this.callbacks.onStartDirector();
        } else {
          this.callbacks.onTogglePlay();
        }
        return;
      }

      const lower = e.key.toLowerCase();

      if (lower >= '1' && lower <= '5') {
        const idx = Number(lower) - 1;
        if (idx < this.acts.length) {
          e.preventDefault();
          this.callbacks.onSelectAct(idx);
        }
        return;
      }

      if (lower === 'i') {
        e.preventDefault();
        this.triggerIgniteAction();
        return;
      }

      if (lower === 'h') {
        e.preventDefault();
        this.setPhotoMode(!this.photoMode);
        return;
      }

      if (lower === 'c') {
        if (this.lastMode === 'intro') return;
        e.preventDefault();
        this.setConsoleOpen(!this.consoleOpen);
        return;
      }

      if (lower === 'm') {
        e.preventDefault();
        this.callbacks.onToggleAudio();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    this.cleanupFns.push(() => window.removeEventListener('keydown', onKeyDown));
  }

  private triggerIgniteAction(): void {
    this.igniteBtn.classList.add('is-igniting');
    if (this.igniteFlashTimer !== null) {
      window.clearTimeout(this.igniteFlashTimer);
    }
    this.igniteFlashTimer = window.setTimeout(() => {
      this.igniteBtn.classList.remove('is-igniting');
      this.igniteFlashTimer = null;
    }, 520);
    this.callbacks.onTriggerIgnition();
  }

  private setActivePreset(preset: CameraPresetId | null): void {
    this.activePreset = preset;
    for (const [id, btn] of this.presetButtons) {
      btn.classList.toggle('is-active', id === preset);
    }
  }

  private applyActDisplay(actIndex: number, animate: boolean): void {
    const act = this.acts[actIndex] ?? this.acts[0];
    if (!act) return;

    this.actTagEl.textContent = `${act.code} · ${act.subtitleZh}`;
    this.actTitleEl.textContent = act.title;
    this.actCaptionEl.textContent = act.caption;

    this.chapterButtons.forEach((btn, idx) => {
      btn.classList.toggle('is-active', idx === actIndex);
    });

    if (animate) {
      this.actContentEl.classList.remove('is-entering');
      // Force single reflow only on discrete act boundary changes (every ~13s)
      void this.actContentEl.offsetWidth;
      this.actContentEl.classList.add('is-entering');
    }
  }

  private renderSliderValue(ref: SliderControlRef, value: number): void {
    const clamped = Math.max(ref.spec.min, Math.min(ref.spec.max, value));
    const formatted = ref.spec.format(clamped);
    if (formatted !== ref.lastFormatted) {
      ref.lastFormatted = formatted;
      ref.valueEl.textContent = formatted;
      ref.input.value = String(clamped);
      const pct = ((clamped - ref.spec.min) / (ref.spec.max - ref.spec.min)) * 100;
      ref.input.style.setProperty('--hyp-pct', `${pct.toFixed(1)}%`);
    }
  }

  private updateProgressVisual(frac: number): void {
    const clamped = Math.max(0, Math.min(1, frac));
    if (Math.abs(clamped - this.lastProgress) < 0.00025) return;
    this.lastProgress = clamped;
    this.progressFillEl.style.transform = `scaleX(${clamped.toFixed(4)})`;
    this.playheadEl.style.left = `${(clamped * 100).toFixed(3)}%`;
  }

  public update(
    state: SimulationState,
    stats: TelemetryStats,
    audioMuted: boolean,
    audioEnergy: number,
  ): void {
    // 1. Experience mode
    if (state.mode !== this.lastMode) {
      this.lastMode = state.mode;
      this.root.dataset.mode = state.mode;
      this.introEl.setAttribute('aria-hidden', state.mode !== 'intro' ? 'true' : 'false');
      this.modeDirectorBtn.classList.toggle('is-active', state.mode === 'director');
      this.modeExploreBtn.classList.toggle('is-active', state.mode === 'explore');
      if (state.mode === 'director') {
        this.setActivePreset(null);
      }
    }

    // 2. Playing status
    if (state.playing !== this.lastPlaying) {
      this.lastPlaying = state.playing;
      this.root.classList.toggle('is-playing', state.playing);
      this.playBtn.innerHTML = state.playing ? ICON_PAUSE : ICON_PLAY;
      this.playBtn.setAttribute(
        'aria-label',
        state.playing ? 'Pause Sequence' : 'Play Sequence',
      );
    }

    // 3. Supernova pulse shimmer state
    const pulsing = state.pulseWave > 0.22;
    if (pulsing !== this.lastPulsing) {
      this.lastPulsing = pulsing;
      this.root.classList.toggle('is-pulsing', pulsing);
    }

    // 4. Active atmosphere mood
    if (state.mood !== this.lastMood) {
      this.lastMood = state.mood;
      for (const [id, btn] of this.moodButtons) {
        btn.classList.toggle('is-active', id === state.mood);
      }
    }

    // 5. Act overlay & chapter indicator
    if (state.currentActIndex !== this.lastActIndex) {
      const shouldAnimate = this.lastActIndex !== -1;
      this.lastActIndex = state.currentActIndex;
      this.applyActDisplay(state.currentActIndex, shouldAnimate);
    }

    // 6. Timeline progress & tabular timecode
    const duration = state.timelineDuration > 0 ? state.timelineDuration : 65;
    this.lastDuration = duration;
    if (!this.isScrubbing) {
      this.updateProgressVisual(state.timelineTime / duration);
    }

    const curText = formatTimecode(state.timelineTime);
    if (curText !== this.lastCurText) {
      this.lastCurText = curText;
      this.timeCurEl.textContent = curText;
      this.trackHitEl.setAttribute('aria-valuenow', String(Math.floor(state.timelineTime)));
    }

    const durText = formatTimecode(duration);
    if (durText !== this.lastDurText) {
      this.lastDurText = durText;
      this.timeDurEl.textContent = durText;
      this.trackHitEl.setAttribute('aria-valuemax', String(Math.round(duration)));
    }

    // 7. Telemetry pill (whisper-quiet tabular monospace)
    const fps = Math.max(0, Math.round(stats.fps));
    const tris = formatTriangles(stats.triangles);
    const res = stats.resolution.replace(/x/gi, '×');
    const telemetryKey = `${fps}|${tris}|${res}`;
    if (telemetryKey !== this.lastTelemetryText) {
      this.lastTelemetryText = telemetryKey;
      this.telemetryEl.innerHTML =
        `<span>${fps} FPS</span><span class="hyp-telemetry__sep">·</span><span>${tris} TRIS</span><span class="hyp-telemetry__sep">·</span><span>${res}</span>`;
    }

    // 8. Audio mute state & live 4-bar equalizer animation
    if (audioMuted !== this.lastMuted) {
      this.lastMuted = audioMuted;
      this.root.classList.toggle('is-muted', audioMuted);
      this.audioBtn.classList.toggle('is-active', !audioMuted);
      this.audioBtn.setAttribute('aria-pressed', String(!audioMuted));
    }

    if (!audioMuted) {
      const t = performance.now() * 0.0065;
      const energy = Math.max(0, Math.min(1, audioEnergy));
      const base = 0.22 + energy * 0.56;
      for (let i = 0; i < this.eqBars.length; i++) {
        const wave = 0.5 + 0.5 * Math.sin(t * (1.1 + i * 0.37) + i * 1.65);
        const h = Math.max(0.18, Math.min(1, base * (0.58 + wave * 0.62)));
        this.eqBars[i].style.transform = `scaleY(${h.toFixed(2)})`;
      }
    }

    // 9. Manual override indicator & live simulation sliders
    const hasOverrides = Object.keys(state.manualOverrides).length > 0;
    if (hasOverrides !== this.lastHasOverrides) {
      this.lastHasOverrides = hasOverrides;
      this.overrideBadgeEl.classList.toggle('is-visible', hasOverrides);
    }

    for (const [key, ref] of this.sliders) {
      if (this.activeSliders.has(key)) continue;
      this.renderSliderValue(ref, state[key]);
    }
  }

  public setConsoleOpen(open: boolean): void {
    this.consoleOpen = open;
    this.root.classList.toggle('is-console-open', open);
    this.consoleBtn.classList.toggle('is-active', open);
    this.consoleBtn.setAttribute('aria-expanded', String(open));
    this.drawerEl.setAttribute('aria-hidden', open ? 'false' : 'true');
  }

  public setPhotoMode(enabled: boolean): void {
    this.photoMode = enabled;
    this.root.classList.toggle('is-photo-mode', enabled);
    this.photoBtn.classList.toggle('is-active', enabled);
    this.photoBtn.setAttribute('aria-pressed', String(enabled));
    if (enabled && this.consoleOpen) {
      this.setConsoleOpen(false);
    }
  }

  public flashShutter(): void {
    const now = performance.now();
    if (now - this.lastShutterMs < 180) return;
    this.lastShutterMs = now;

    this.shutterEl.classList.remove('is-flashing');
    void this.shutterEl.offsetWidth;
    this.shutterEl.classList.add('is-flashing');

    if (this.shutterTimer !== null) {
      window.clearTimeout(this.shutterTimer);
    }
    this.shutterTimer = window.setTimeout(() => {
      this.shutterEl.classList.remove('is-flashing');
      this.shutterTimer = null;
    }, 440);

    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastTimer = null;
    }, 2200);
  }

  public dispose(): void {
    if (this.igniteFlashTimer !== null) window.clearTimeout(this.igniteFlashTimer);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    if (this.shutterTimer !== null) window.clearTimeout(this.shutterTimer);
    for (const fn of this.cleanupFns) {
      fn();
    }
    this.cleanupFns.length = 0;
    this.root.remove();
  }

  private listen(
    target: EventTarget,
    type: string,
    handler: EventListenerOrEventListenerObject,
  ): void {
    target.addEventListener(type, handler);
    this.cleanupFns.push(() => target.removeEventListener(type, handler));
  }

  private stopCanvasPropagation(el: HTMLElement): void {
    const stop = (e: Event) => e.stopPropagation();
    this.listen(el, 'pointerdown', stop);
    this.listen(el, 'click', stop);
  }
}

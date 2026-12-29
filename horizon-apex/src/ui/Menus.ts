import { CARS, PAINT_PRESETS, createDefaultTuningForCar, getCarById } from '../config/cars';
import type {
  BiomeId,
  EngineType,
  HUDState,
  PaintFinish,
  TireCompound,
  TransmissionMode,
  TuningConfig,
  WeatherPresetId,
} from '../types';
import {
  BONUS_BOARDS,
  DANGER_SIGNS,
  DRIFT_ZONES,
  EVENTS,
  FAST_TRAVEL_POINTS,
  MT_FUJI_POS,
  ROAD_LIST,
  SPEED_TRAPS,
} from '../world/worldMath';
import type { UICallbacks } from './HUD';
import type { UILang } from './PhotoModeUI';

const ENGINE_BADGES: Record<EngineType, string> = {
  v6_tt: 'TWIN-TURBO V6',
  rotary_13b: '13B ROTARY',
  v12_na: 'NA V12',
  flat6_na: 'FLAT-6',
  i4_itb: '4A-GE ITB',
};

const FINISH_OPTIONS: Array<{ id: PaintFinish; zh: string; en: string }> = [
  { id: 'metallic', zh: '金属漆', en: 'Metallic' },
  { id: 'pearlescent', zh: '珠光漆', en: 'Pearlescent' },
  { id: 'chameleon', zh: '变色龙', en: 'Chameleon' },
  { id: 'matte_carbon', zh: '哑光碳纤', en: 'Matte Carbon' },
  { id: 'chrome', zh: '液态镀铬', en: 'Chrome' },
];

const TIRE_OPTIONS: Array<{ id: TireCompound; zh: string; en: string }> = [
  { id: 'grip', zh: '赛道热熔', en: 'Grip' },
  { id: 'sport', zh: '街道运动', en: 'Sport' },
  { id: 'drift', zh: '漂移专用', en: 'Drift' },
];

const TRANS_OPTIONS: Array<{ id: TransmissionMode; zh: string; en: string }> = [
  { id: 'auto', zh: '自动换挡 Auto', en: 'Automatic' },
  { id: 'manual', zh: '手动拨片 Manual', en: 'Manual' },
];

const WEATHER_PRESETS: Array<{ id: WeatherPresetId; icon: string; zh: string; en: string }> = [
  { id: 'sakura_sunset', icon: '🌸', zh: '樱花日落', en: 'Sakura Sunset' },
  { id: 'midnight_rain', icon: '🌧', zh: '午夜暴雨', en: 'Midnight Rain' },
  { id: 'fuji_dawn', icon: '🌅', zh: '富士破晓', en: 'Fuji Dawn' },
  { id: 'alpine_noon', icon: '☀️', zh: '晴空正午', en: 'Alpine Noon' },
  { id: 'cyber_typhoon', icon: '⚡', zh: '赛博台风', en: 'Cyber Typhoon' },
];

const BIOME_NAMES: Record<BiomeId, { zh: string; en: string; color: string }> = {
  festival: { zh: '地平线嘉年华', en: 'Horizon Festival', color: '#ff2e88' },
  wangan: { zh: '首都高湾岸', en: 'Shuto Wangan', color: '#00e5ff' },
  hakone: { zh: '箱根樱花山道', en: 'Hakone Touge', color: '#ff7eb8' },
  kyoto: { zh: '京都竹林鸟居', en: 'Kyoto Valley', color: '#1ef29b' },
};

const WHEEL_PRESETS = ['#181B22', '#D8DEE9', '#D4AF37', '#D61E34', '#00D8FF', '#F5F7FA'];
const NEON_PRESETS = ['#00E5FF', '#FF2E88', '#FFB800', '#39FF14', '#A855F7', '#FFFFFF'];

type MapItemKind = 'event' | 'fast_travel' | 'speed_trap' | 'drift_zone' | 'danger_sign' | 'board';
type MapFilterKey = 'events' | 'fast_travel' | 'stunts' | 'boards';

interface MapItem {
  key: string;
  id: string;
  kind: MapItemKind;
  x: number;
  z: number;
  name: string;
  nameZh: string;
  biome: BiomeId;
  color: string;
}

function calcStars(val: number | undefined, targets: [number, number, number]): number {
  if (!val) return 0;
  if (val >= targets[2]) return 3;
  if (val >= targets[1]) return 2;
  if (val >= targets[0]) return 1;
  return 0;
}

function renderStars(count: number): string {
  return '★'.repeat(count) + '☆'.repeat(3 - count);
}

function formatTimeSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

/**
 * Manages the 3D Garage Showcase & Live Tuning overlay + Interactive Open-World Map overlay.
 */
export class HorizonMenus {
  public readonly garageEl: HTMLElement;
  public readonly mapEl: HTMLElement;

  private readonly callbacks: UICallbacks;
  private lang: UILang = 'zh';
  private lastState: HUDState | null = null;
  private liveTuning: TuningConfig | null = null;

  // --- Garage elements ---
  private readonly garageTitleEl: HTMLElement;
  private readonly garageSubEl: HTMLElement;
  private readonly garageCreditsEl: HTMLElement;
  private readonly garageOrbitHintEl: HTMLElement;
  private readonly garageCloseBtn: HTMLButtonElement;
  private readonly carCardEls = new Map<string, HTMLButtonElement>();
  private readonly paintTabBtn: HTMLButtonElement;
  private readonly tuningTabBtn: HTMLButtonElement;
  private readonly paintPanelEl: HTMLElement;
  private readonly tuningPanelEl: HTMLElement;
  private readonly paintSwatchBtns = new Map<string, HTMLButtonElement>();
  private readonly primaryPicker: HTMLInputElement;
  private readonly secondaryPicker: HTMLInputElement;
  private readonly finishBtns = new Map<PaintFinish, HTMLButtonElement>();
  private readonly wheelPicker: HTMLInputElement;
  private readonly underglowSwitch: HTMLButtonElement;
  private readonly underglowPicker: HTMLInputElement;
  private readonly tuningSliders = new Map<
    string,
    { input: HTMLInputElement; valEl: HTMLElement; lblEl: HTMLElement }
  >();
  private readonly tireBtns = new Map<TireCompound, HTMLButtonElement>();
  private readonly transBtns = new Map<TransmissionMode, HTMLButtonElement>();
  private readonly resetTuningBtn: HTMLButtonElement;
  private readonly garageStaticLabels: Array<{ el: HTMLElement; zh: string; en: string }> = [];

  // --- World Map elements ---
  private readonly mapTitleEl: HTMLElement;
  private readonly mapSubEl: HTMLElement;
  private readonly mapCloseBtn: HTMLButtonElement;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly mapCtx: CanvasRenderingContext2D;
  private readonly mapTooltipEl: HTMLElement;
  private readonly mapDetailEl: HTMLElement;
  private readonly mapQuickEventsEl: HTMLElement;
  private readonly mapQuickFtEl: HTMLElement;
  private readonly mapWeatherBtns = new Map<WeatherPresetId, HTMLButtonElement>();
  private readonly mapFilterBtns = new Map<string, HTMLButtonElement>();
  private readonly progBoardsEl: HTMLElement;
  private readonly progStarsEl: HTMLElement;
  private readonly progSpeedEl: HTMLElement;
  private readonly mapItems: MapItem[] = [];
  private readonly mapFilters: Record<MapFilterKey, boolean> = {
    events: true,
    fast_travel: true,
    stunts: true,
    boards: true,
  };

  private mapCamX = 60;
  private mapCamZ = -560;
  private mapZoom = 0.215;
  private mapDragging = false;
  private mapDragMoved = false;
  private mapDragStartX = 0;
  private mapDragStartY = 0;
  private mapCamStartX = 0;
  private mapCamStartZ = 0;
  private hoveredItem: MapItem | null = null;
  private selectedItem: MapItem | null = null;
  private mapNeedsRedraw = true;
  private lastMapDrawMs = 0;
  private lastCarId = '';
  private lastTuningSig = '';
  private lastProfileSig = '';

  // Bound window listeners for cleanup
  private readonly onWindowMouseMove: (e: MouseEvent) => void;
  private readonly onWindowMouseUp: () => void;

  constructor(callbacks: UICallbacks) {
    this.callbacks = callbacks;

    // Build Map Item Registry
    for (const ev of EVENTS) {
      this.mapItems.push({
        key: `event:${ev.id}`,
        id: ev.id,
        kind: 'event',
        x: ev.startPos.x,
        z: ev.startPos.z,
        name: ev.name,
        nameZh: ev.nameZh,
        biome: ev.biome,
        color: ev.type === 'race' ? '#ff2e88' : ev.type === 'drift' ? '#ffb800' : '#00e5ff',
      });
    }
    for (const ft of FAST_TRAVEL_POINTS) {
      this.mapItems.push({
        key: `ft:${ft.id}`,
        id: ft.id,
        kind: 'fast_travel',
        x: ft.position.x,
        z: ft.position.z,
        name: ft.name,
        nameZh: ft.nameZh,
        biome: ft.biome,
        color: '#00e5ff',
      });
    }
    for (const st of SPEED_TRAPS) {
      this.mapItems.push({
        key: `st:${st.id}`,
        id: st.id,
        kind: 'speed_trap',
        x: st.position.x,
        z: st.position.z,
        name: st.name,
        nameZh: st.nameZh,
        biome: st.biome,
        color: '#ffb800',
      });
    }
    for (const dz of DRIFT_ZONES) {
      this.mapItems.push({
        key: `dz:${dz.id}`,
        id: dz.id,
        kind: 'drift_zone',
        x: dz.startPos.x,
        z: dz.startPos.z,
        name: dz.name,
        nameZh: dz.nameZh,
        biome: dz.biome,
        color: '#ff2e88',
      });
    }
    for (const ds of DANGER_SIGNS) {
      this.mapItems.push({
        key: `ds:${ds.id}`,
        id: ds.id,
        kind: 'danger_sign',
        x: ds.position.x,
        z: ds.position.z,
        name: ds.name,
        nameZh: ds.nameZh,
        biome: ds.biome,
        color: '#1ef29b',
      });
    }
    for (const b of BONUS_BOARDS) {
      this.mapItems.push({
        key: `board:${b.id}`,
        id: b.id,
        kind: 'board',
        x: b.position.x,
        z: b.position.z,
        name: b.kind === 'fast_travel' ? 'Fast Travel Board' : `${b.value} XP Board`,
        nameZh: b.kind === 'fast_travel' ? '快速传送奖励牌' : `${b.value} XP 奖励牌`,
        biome: b.biome,
        color: b.kind === 'fast_travel' ? '#c084fc' : '#facc15',
      });
    }
    this.selectedItem = this.mapItems[0] ?? null;

    // ======================================================================
    // BUILD 3D GARAGE OVERLAY
    // ======================================================================
    this.garageEl = document.createElement('div');
    this.garageEl.className = 'hz-garage hz-hidden';

    const gHeader = document.createElement('header');
    gHeader.className = 'hz-overlay-header hz-glass';

    const gTitleGroup = document.createElement('div');
    gTitleGroup.className = 'hz-overlay-title-group';
    this.garageTitleEl = document.createElement('div');
    this.garageTitleEl.className = 'hz-overlay-title';
    this.garageSubEl = document.createElement('div');
    this.garageSubEl.className = 'hz-overlay-sub';
    gTitleGroup.append(this.garageTitleEl, this.garageSubEl);

    const gHeaderRight = document.createElement('div');
    gHeaderRight.className = 'hz-overlay-header-right';

    this.garageOrbitHintEl = document.createElement('span');
    this.garageOrbitHintEl.className = 'hz-orbit-hint';

    this.garageCreditsEl = document.createElement('span');
    this.garageCreditsEl.className = 'hz-credits hz-tabular';

    this.garageCloseBtn = document.createElement('button');
    this.garageCloseBtn.className = 'hz-btn-primary';
    this.garageCloseBtn.addEventListener('click', () => this.callbacks.onCloseOverlay());

    gHeaderRight.append(this.garageOrbitHintEl, this.garageCreditsEl, this.garageCloseBtn);
    gHeader.append(gTitleGroup, gHeaderRight);
    this.garageEl.appendChild(gHeader);

    const gBody = document.createElement('div');
    gBody.className = 'hz-garage-body';

    // Left Car Roster Drawer
    const gLeft = document.createElement('aside');
    gLeft.className = 'hz-garage-left hz-glass-deep';
    const gLeftScroll = document.createElement('div');
    gLeftScroll.className = 'hz-drawer-scroll';

    for (const car of CARS) {
      const card = document.createElement('button');
      card.className = 'hz-car-card';
      card.dataset.carId = car.id;
      card.addEventListener('click', () => this.callbacks.onSelectCar(car.id));
      this.carCardEls.set(car.id, card);
      gLeftScroll.appendChild(card);
    }
    gLeft.appendChild(gLeftScroll);

    // Right Paint & Tuning Drawer
    const gRight = document.createElement('aside');
    gRight.className = 'hz-garage-right hz-glass-deep';

    const tabs = document.createElement('div');
    tabs.className = 'hz-tabs';
    this.paintTabBtn = document.createElement('button');
    this.paintTabBtn.className = 'hz-tab-btn active';
    this.paintTabBtn.addEventListener('click', () => this.setGarageTab('paint'));

    this.tuningTabBtn = document.createElement('button');
    this.tuningTabBtn.className = 'hz-tab-btn';
    this.tuningTabBtn.addEventListener('click', () => this.setGarageTab('tuning'));

    tabs.append(this.paintTabBtn, this.tuningTabBtn);
    gRight.appendChild(tabs);

    // Paint Tab Body
    this.paintPanelEl = document.createElement('div');
    this.paintPanelEl.className = 'hz-drawer-scroll';

    this.paintPanelEl.appendChild(this.makeGarageLabel('精选车漆预设', 'CURATED PAINT PRESETS', 'hz-section-title'));
    const swatchGrid = document.createElement('div');
    swatchGrid.className = 'hz-swatch-grid';
    for (const p of PAINT_PRESETS) {
      const sw = document.createElement('button');
      sw.className = 'hz-swatch';
      sw.title = `${p.nameZh} · ${p.name}`;
      sw.style.background =
        p.finish === 'chameleon'
          ? `linear-gradient(135deg, ${p.color}, ${p.secondaryColor})`
          : p.finish === 'chrome'
            ? `linear-gradient(135deg, #ffffff 0%, ${p.color} 45%, #3a3018 100%)`
            : p.color;
      sw.addEventListener('click', () => {
        this.patchTuning({
          paintColor: p.color,
          secondaryColor: p.secondaryColor,
          finish: p.finish,
          wheelColor: p.wheelColor,
          underglowColor: p.underglowColor,
        });
      });
      this.paintSwatchBtns.set(p.id, sw);
      swatchGrid.appendChild(sw);
    }
    this.paintPanelEl.appendChild(swatchGrid);

    this.paintPanelEl.appendChild(this.makeGarageLabel('自定义配色', 'CUSTOM COLORS', 'hz-section-title'));

    const priRow = document.createElement('div');
    priRow.className = 'hz-color-row';
    priRow.appendChild(this.makeGarageLabel('主车漆颜色', 'Primary Paint'));
    this.primaryPicker = document.createElement('input');
    this.primaryPicker.type = 'color';
    this.primaryPicker.className = 'hz-color-input';
    this.primaryPicker.addEventListener('input', () =>
      this.patchTuning({ paintColor: this.primaryPicker.value })
    );
    priRow.appendChild(this.primaryPicker);
    this.paintPanelEl.appendChild(priRow);

    const secRow = document.createElement('div');
    secRow.className = 'hz-color-row';
    secRow.appendChild(this.makeGarageLabel('撞色饰件', 'Secondary Accent'));
    this.secondaryPicker = document.createElement('input');
    this.secondaryPicker.type = 'color';
    this.secondaryPicker.className = 'hz-color-input';
    this.secondaryPicker.addEventListener('input', () =>
      this.patchTuning({ secondaryColor: this.secondaryPicker.value })
    );
    secRow.appendChild(this.secondaryPicker);
    this.paintPanelEl.appendChild(secRow);

    this.paintPanelEl.appendChild(this.makeGarageLabel('车漆材质', 'PAINT FINISH', 'hz-section-title'));
    const finGroup = document.createElement('div');
    finGroup.className = 'hz-chip-group';
    for (const f of FINISH_OPTIONS) {
      const btn = document.createElement('button');
      btn.className = 'hz-chip';
      btn.addEventListener('click', () => this.patchTuning({ finish: f.id }));
      this.finishBtns.set(f.id, btn);
      finGroup.appendChild(btn);
    }
    this.paintPanelEl.appendChild(finGroup);

    this.paintPanelEl.appendChild(this.makeGarageLabel('轮毂配色', 'WHEEL COLOR', 'hz-section-title'));
    const wheelRow = document.createElement('div');
    wheelRow.className = 'hz-color-row';
    const wheelDots = document.createElement('div');
    wheelDots.style.display = 'flex';
    wheelDots.style.gap = '6px';
    for (const col of WHEEL_PRESETS) {
      const d = document.createElement('button');
      d.style.width = '20px';
      d.style.height = '20px';
      d.style.borderRadius = '50%';
      d.style.border = '1px solid rgba(255,255,255,0.35)';
      d.style.background = col;
      d.style.cursor = 'pointer';
      d.addEventListener('click', () => this.patchTuning({ wheelColor: col }));
      wheelDots.appendChild(d);
    }
    this.wheelPicker = document.createElement('input');
    this.wheelPicker.type = 'color';
    this.wheelPicker.className = 'hz-color-input';
    this.wheelPicker.addEventListener('input', () =>
      this.patchTuning({ wheelColor: this.wheelPicker.value })
    );
    wheelRow.append(wheelDots, this.wheelPicker);
    this.paintPanelEl.appendChild(wheelRow);

    this.paintPanelEl.appendChild(this.makeGarageLabel('霓虹底盘灯', 'NEON UNDERGLOW', 'hz-section-title'));
    const ugToggleRow = document.createElement('div');
    ugToggleRow.className = 'hz-toggle-row';
    ugToggleRow.appendChild(this.makeGarageLabel('开启底盘氛围灯', 'Underglow Enabled'));
    this.underglowSwitch = document.createElement('button');
    this.underglowSwitch.className = 'hz-switch';
    this.underglowSwitch.addEventListener('click', () => {
      const cur =
        this.liveTuning?.underglowEnabled ??
        this.lastState?.tuning.underglowEnabled ??
        true;
      this.patchTuning({ underglowEnabled: !cur });
    });
    ugToggleRow.appendChild(this.underglowSwitch);
    this.paintPanelEl.appendChild(ugToggleRow);

    const neonRow = document.createElement('div');
    neonRow.className = 'hz-color-row';
    const neonDots = document.createElement('div');
    neonDots.style.display = 'flex';
    neonDots.style.gap = '6px';
    for (const col of NEON_PRESETS) {
      const d = document.createElement('button');
      d.style.width = '20px';
      d.style.height = '20px';
      d.style.borderRadius = '50%';
      d.style.border = '1px solid rgba(255,255,255,0.35)';
      d.style.background = col;
      d.style.boxShadow = `0 0 8px ${col}`;
      d.style.cursor = 'pointer';
      d.addEventListener('click', () =>
        this.patchTuning({ underglowColor: col, underglowEnabled: true })
      );
      neonDots.appendChild(d);
    }
    this.underglowPicker = document.createElement('input');
    this.underglowPicker.type = 'color';
    this.underglowPicker.className = 'hz-color-input';
    this.underglowPicker.addEventListener('input', () =>
      this.patchTuning({ underglowColor: this.underglowPicker.value, underglowEnabled: true })
    );
    neonRow.append(neonDots, this.underglowPicker);
    this.paintPanelEl.appendChild(neonRow);

    // Tuning Tab Body
    this.tuningPanelEl = document.createElement('div');
    this.tuningPanelEl.className = 'hz-drawer-scroll hz-hidden';

    this.tuningPanelEl.appendChild(this.makeGarageLabel('底盘与空气动力学', 'STANCE & CHASSIS', 'hz-section-title'));
    this.tuningPanelEl.appendChild(
      this.makeTuningSlider('rideHeightOffset', '车身姿态高度', 'Ride Height', -0.08, 0.08, 0.005, (v) =>
        this.patchTuning({ rideHeightOffset: v })
      )
    );
    this.tuningPanelEl.appendChild(
      this.makeTuningSlider('suspensionStiffness', '避震器硬度', 'Suspension Stiffness', 0.6, 1.5, 0.05, (v) =>
        this.patchTuning({ suspensionStiffness: v })
      )
    );
    this.tuningPanelEl.appendChild(
      this.makeTuningSlider('aeroDownforce', '气动下压力', 'Aero Downforce', 0.5, 1.5, 0.05, (v) =>
        this.patchTuning({ aeroDownforce: v })
      )
    );
    this.tuningPanelEl.appendChild(
      this.makeTuningSlider('nitroPower', '氮气推力倍率', 'Nitrous Power', 0.8, 1.5, 0.05, (v) =>
        this.patchTuning({ nitroPower: v })
      )
    );
    this.tuningPanelEl.appendChild(
      this.makeTuningSlider('driftAssist', '漂移反打辅助', 'Drift Assist', 0, 1, 0.05, (v) =>
        this.patchTuning({ driftAssist: v })
      )
    );

    this.tuningPanelEl.appendChild(this.makeGarageLabel('轮胎配方', 'TIRE COMPOUND', 'hz-section-title'));
    const tireGroup = document.createElement('div');
    tireGroup.className = 'hz-chip-group';
    for (const t of TIRE_OPTIONS) {
      const btn = document.createElement('button');
      btn.className = 'hz-chip';
      btn.addEventListener('click', () => this.patchTuning({ tireCompound: t.id }));
      this.tireBtns.set(t.id, btn);
      tireGroup.appendChild(btn);
    }
    this.tuningPanelEl.appendChild(tireGroup);

    this.tuningPanelEl.appendChild(this.makeGarageLabel('变速箱模式', 'TRANSMISSION', 'hz-section-title'));
    const transGroup = document.createElement('div');
    transGroup.className = 'hz-chip-group';
    for (const tr of TRANS_OPTIONS) {
      const btn = document.createElement('button');
      btn.className = 'hz-chip';
      btn.addEventListener('click', () => this.patchTuning({ transmission: tr.id }));
      this.transBtns.set(tr.id, btn);
      transGroup.appendChild(btn);
    }
    this.tuningPanelEl.appendChild(transGroup);

    this.resetTuningBtn = document.createElement('button');
    this.resetTuningBtn.className = 'hz-btn-secondary';
    this.resetTuningBtn.style.marginTop = '8px';
    this.resetTuningBtn.addEventListener('click', () => {
      const car = this.lastState?.car ?? getCarById('gtr_r35');
      const next = createDefaultTuningForCar(car);
      this.liveTuning = { ...next };
      if (this.lastState) this.lastState.tuning = this.liveTuning;
      this.applyTuningToControls(this.liveTuning);
      this.callbacks.onUpdateTuning(this.liveTuning);
    });
    this.tuningPanelEl.appendChild(this.resetTuningBtn);

    gRight.append(this.paintPanelEl, this.tuningPanelEl);
    gBody.append(gLeft, gRight);
    this.garageEl.appendChild(gBody);

    // ======================================================================
    // BUILD INTERACTIVE WORLD MAP OVERLAY
    // ======================================================================
    this.mapEl = document.createElement('div');
    this.mapEl.className = 'hz-map-screen hz-hidden';

    const mHeader = document.createElement('header');
    mHeader.className = 'hz-overlay-header hz-glass';

    const mTitleGroup = document.createElement('div');
    mTitleGroup.className = 'hz-overlay-title-group';
    this.mapTitleEl = document.createElement('div');
    this.mapTitleEl.className = 'hz-overlay-title';
    this.mapSubEl = document.createElement('div');
    this.mapSubEl.className = 'hz-overlay-sub';
    mTitleGroup.append(this.mapTitleEl, this.mapSubEl);

    this.mapCloseBtn = document.createElement('button');
    this.mapCloseBtn.className = 'hz-btn-primary';
    this.mapCloseBtn.addEventListener('click', () => this.callbacks.onCloseOverlay());

    mHeader.append(mTitleGroup, this.mapCloseBtn);
    this.mapEl.appendChild(mHeader);

    const mBody = document.createElement('div');
    mBody.className = 'hz-map-body';

    // Map Canvas Wrap
    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'hz-map-canvas-wrap';

    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.className = 'hz-map-canvas';
    const mCtx = this.mapCanvas.getContext('2d');
    if (!mCtx) throw new Error('Failed to create 2D context for World Map');
    this.mapCtx = mCtx;
    canvasWrap.appendChild(this.mapCanvas);

    // Filter Legend Pills
    const legend = document.createElement('div');
    legend.className = 'hz-map-legend';
    const filterSpecs: Array<{ key: MapFilterKey; dot: string }> = [
      { key: 'events', dot: '#ff2e88' },
      { key: 'fast_travel', dot: '#00e5ff' },
      { key: 'stunts', dot: '#ffb800' },
      { key: 'boards', dot: '#c084fc' },
    ];
    for (const f of filterSpecs) {
      const btn = document.createElement('button');
      btn.className = 'hz-map-filter-btn active';
      btn.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:${f.dot};display:inline-block"></span><span class="hz-mf-lbl"></span>`;
      btn.addEventListener('click', () => {
        this.mapFilters[f.key] = !this.mapFilters[f.key];
        btn.classList.toggle('active', this.mapFilters[f.key]);
        this.mapNeedsRedraw = true;
      });
      this.mapFilterBtns.set(f.key, btn);
      legend.appendChild(btn);
    }
    canvasWrap.appendChild(legend);

    // Zoom Buttons
    const zoomCtrl = document.createElement('div');
    zoomCtrl.className = 'hz-map-zoom-controls';
    const zIn = this.makeMiniMapBtn('+', () => {
      this.mapZoom = Math.min(0.95, this.mapZoom * 1.25);
      this.mapNeedsRedraw = true;
    });
    const zOut = this.makeMiniMapBtn('−', () => {
      this.mapZoom = Math.max(0.14, this.mapZoom * 0.8);
      this.mapNeedsRedraw = true;
    });
    const zReset = this.makeMiniMapBtn('⟲', () => {
      this.mapCamX = 60;
      this.mapCamZ = -560;
      this.mapZoom = 0.215;
      this.mapNeedsRedraw = true;
    });
    const zCar = this.makeMiniMapBtn('◎', () => {
      if (this.lastState) {
        this.mapCamX = this.lastState.vehicle.position.x;
        this.mapCamZ = this.lastState.vehicle.position.z;
        this.mapZoom = 0.42;
        this.mapNeedsRedraw = true;
      }
    });
    zoomCtrl.append(zIn, zOut, zReset, zCar);
    canvasWrap.appendChild(zoomCtrl);

    // Hover Tooltip
    this.mapTooltipEl = document.createElement('div');
    this.mapTooltipEl.className = 'hz-map-tooltip hz-hidden';
    canvasWrap.appendChild(this.mapTooltipEl);

    // Map Sidebar
    const mSide = document.createElement('aside');
    mSide.className = 'hz-map-sidebar hz-glass-deep';

    // Progress Header
    const prog = document.createElement('div');
    prog.className = 'hz-map-progress';
    const bBox = this.makeProgBox();
    this.progBoardsEl = bBox.valEl;
    const sBox = this.makeProgBox();
    this.progStarsEl = sBox.valEl;
    const spBox = this.makeProgBox();
    this.progSpeedEl = spBox.valEl;
    prog.append(bBox.el, sBox.el, spBox.el);
    mSide.appendChild(prog);

    const mScroll = document.createElement('div');
    mScroll.className = 'hz-drawer-scroll';

    this.mapDetailEl = document.createElement('div');
    this.mapDetailEl.className = 'hz-map-detail-card';
    mScroll.appendChild(this.mapDetailEl);

    mScroll.appendChild(this.makeGarageLabel('三大主题赛事', 'MAJOR EVENTS', 'hz-section-title'));
    this.mapQuickEventsEl = document.createElement('div');
    this.mapQuickEventsEl.style.display = 'flex';
    this.mapQuickEventsEl.style.flexDirection = 'column';
    this.mapQuickEventsEl.style.gap = '6px';
    mScroll.appendChild(this.mapQuickEventsEl);

    mScroll.appendChild(this.makeGarageLabel('快速传送观景点', 'FAST TRAVEL VIEWPOINTS', 'hz-section-title'));
    this.mapQuickFtEl = document.createElement('div');
    this.mapQuickFtEl.style.display = 'flex';
    this.mapQuickFtEl.style.flexDirection = 'column';
    this.mapQuickFtEl.style.gap = '6px';
    mScroll.appendChild(this.mapQuickFtEl);

    mScroll.appendChild(this.makeGarageLabel('实时气象切换', 'WEATHER PRESETS', 'hz-section-title'));
    const wGrid = document.createElement('div');
    wGrid.className = 'hz-weather-grid';
    for (const w of WEATHER_PRESETS) {
      const btn = document.createElement('button');
      btn.className = 'hz-weather-btn';
      btn.addEventListener('click', () => this.callbacks.onSetWeather(w.id));
      this.mapWeatherBtns.set(w.id, btn);
      wGrid.appendChild(btn);
    }
    mScroll.appendChild(wGrid);

    mSide.appendChild(mScroll);
    mBody.append(canvasWrap, mSide);
    this.mapEl.appendChild(mBody);

    // Map Canvas Interactions
    this.mapCanvas.addEventListener('mousedown', (e) => {
      this.mapDragging = true;
      this.mapDragMoved = false;
      this.mapDragStartX = e.clientX;
      this.mapDragStartY = e.clientY;
      this.mapCamStartX = this.mapCamX;
      this.mapCamStartZ = this.mapCamZ;
    });

    this.onWindowMouseMove = (e: MouseEvent) => {
      if (!this.mapDragging) return;
      const dx = e.clientX - this.mapDragStartX;
      const dy = e.clientY - this.mapDragStartY;
      if (Math.hypot(dx, dy) > 4) this.mapDragMoved = true;
      this.mapCamX = this.mapCamStartX - dx / this.mapZoom;
      this.mapCamZ = this.mapCamStartZ - dy / this.mapZoom;
      this.mapNeedsRedraw = true;
    };
    this.onWindowMouseUp = () => {
      this.mapDragging = false;
    };
    window.addEventListener('mousemove', this.onWindowMouseMove);
    window.addEventListener('mouseup', this.onWindowMouseUp);

    this.mapCanvas.addEventListener('mousemove', (e) => {
      if (this.mapDragging) return;
      const hit = this.pickMapItem(e);
      if (hit !== this.hoveredItem) {
        this.hoveredItem = hit;
        this.mapNeedsRedraw = true;
      }
      if (hit) {
        const rect = this.mapCanvas.getBoundingClientRect();
        this.mapTooltipEl.style.left = `${e.clientX - rect.left}px`;
        this.mapTooltipEl.style.top = `${e.clientY - rect.top}px`;
        this.mapTooltipEl.textContent = this.lang === 'zh' ? hit.nameZh : hit.name;
        this.mapTooltipEl.classList.remove('hz-hidden');
        this.mapCanvas.style.cursor = 'pointer';
      } else {
        this.mapTooltipEl.classList.add('hz-hidden');
        this.mapCanvas.style.cursor = 'grab';
      }
    });

    this.mapCanvas.addEventListener('mouseleave', () => {
      this.hoveredItem = null;
      this.mapTooltipEl.classList.add('hz-hidden');
      this.mapNeedsRedraw = true;
    });

    this.mapCanvas.addEventListener('click', (e) => {
      if (this.mapDragMoved) return;
      const hit = this.pickMapItem(e);
      if (hit) {
        this.selectedItem = hit;
        this.renderMapInspector();
        this.mapNeedsRedraw = true;
      }
    });

    this.mapCanvas.addEventListener('dblclick', (e) => {
      const hit = this.pickMapItem(e);
      if (!hit) return;
      if (hit.kind === 'event') {
        this.callbacks.onStartEvent(hit.id);
      } else if (hit.kind === 'fast_travel') {
        this.callbacks.onFastTravel(hit.id);
      }
    });

    this.mapCanvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.14 : 0.88;
        this.mapZoom = Math.min(1.0, Math.max(0.14, this.mapZoom * factor));
        this.mapNeedsRedraw = true;
      },
      { passive: false }
    );

    this.applyLanguage();
  }

  private makeMiniMapBtn(text: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.className = 'hz-icon-btn hz-glass';
    btn.style.width = '32px';
    btn.style.height = '32px';
    btn.style.fontSize = '15px';
    btn.textContent = text;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private makeProgBox(): { el: HTMLElement; valEl: HTMLElement } {
    const el = document.createElement('div');
    el.className = 'hz-prog-box';
    const valEl = document.createElement('span');
    valEl.className = 'hz-prog-val hz-tabular';
    const lblEl = document.createElement('span');
    lblEl.className = 'hz-prog-lbl';
    el.append(valEl, lblEl);
    return { el, valEl };
  }

  private makeGarageLabel(zh: string, en: string, className?: string): HTMLElement {
    const el = document.createElement('span');
    if (className) el.className = className;
    this.garageStaticLabels.push({ el, zh, en });
    return el;
  }

  private makeTuningSlider(
    key: string,
    zh: string,
    en: string,
    min: number,
    max: number,
    step: number,
    onChange: (val: number) => void
  ): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'hz-slider-group';

    const head = document.createElement('div');
    head.className = 'hz-slider-head';
    const lblEl = document.createElement('span');
    lblEl.dataset.zh = zh;
    lblEl.dataset.en = en;
    const valEl = document.createElement('span');
    valEl.className = 'hz-slider-val hz-tabular';
    head.append(lblEl, valEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'hz-range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.addEventListener('input', () => onChange(parseFloat(input.value)));

    wrap.append(head, input);
    this.tuningSliders.set(key, { input, valEl, lblEl });
    return wrap;
  }

  private setGarageTab(tab: 'paint' | 'tuning'): void {
    this.paintTabBtn.classList.toggle('active', tab === 'paint');
    this.tuningTabBtn.classList.toggle('active', tab === 'tuning');
    this.paintPanelEl.classList.toggle('hz-hidden', tab !== 'paint');
    this.tuningPanelEl.classList.toggle('hz-hidden', tab !== 'tuning');
  }

  private patchTuning(patch: Partial<TuningConfig>): void {
    const base =
      this.liveTuning ??
      this.lastState?.tuning ??
      createDefaultTuningForCar(this.lastState?.car ?? CARS[0]);
    const next: TuningConfig = { ...base, ...patch };
    // Synchronously commit local tuning cache so same-frame sequential edits never clobber!
    this.liveTuning = next;
    if (this.lastState) {
      this.lastState.tuning = next;
    }
    this.applyTuningToControls(next);
    this.callbacks.onUpdateTuning(next);
  }

  public setLanguage(lang: UILang): void {
    if (this.lang === lang) return;
    this.lang = lang;
    this.applyLanguage();
    this.mapNeedsRedraw = true;
  }

  private applyLanguage(): void {
    const zh = this.lang === 'zh';

    this.garageTitleEl.textContent = zh ? '换车与改装' : 'HORIZON GARAGE';
    this.garageSubEl.textContent = zh ? 'GARAGE & LIVE TUNING' : '3D SHOWCASE & LIVE TUNING';
    this.garageOrbitHintEl.textContent = zh
      ? '🖱 拖拽旋转展示台 · 滚轮缩放'
      : '🖱 Drag to Orbit · Scroll to Zoom';
    this.garageCloseBtn.textContent = zh ? '[ESC] 驶出车库' : '[ESC] BACK TO DRIVE';

    this.paintTabBtn.textContent = zh ? '涂装外观 PAINT' : 'PAINT & STYLE';
    this.tuningTabBtn.textContent = zh ? '性能调校 TUNING' : 'TUNING & STANCE';
    this.resetTuningBtn.textContent = zh ? '恢复原厂调校 · RESET STOCK' : 'RESET TO STOCK TUNING';

    for (const item of this.garageStaticLabels) {
      item.el.textContent = zh
        ? item.el.classList.contains('hz-section-title')
          ? `${item.zh} · ${item.en}`
          : item.zh
        : item.en;
    }

    for (const f of FINISH_OPTIONS) {
      const btn = this.finishBtns.get(f.id);
      if (btn) btn.textContent = zh ? f.zh : f.en;
    }
    for (const t of TIRE_OPTIONS) {
      const btn = this.tireBtns.get(t.id);
      if (btn) btn.textContent = zh ? t.zh : t.en;
    }
    for (const tr of TRANS_OPTIONS) {
      const btn = this.transBtns.get(tr.id);
      if (btn) btn.textContent = zh ? tr.zh : tr.en;
    }
    for (const [, s] of this.tuningSliders) {
      s.lblEl.textContent = zh ? `${s.lblEl.dataset.zh}` : s.lblEl.dataset.en ?? '';
    }

    this.renderCarRoster();

    // World Map labels
    this.mapTitleEl.textContent = zh ? '日本富士开放世界地图' : 'FUJI JAPAN WORLD MAP';
    this.mapSubEl.textContent = zh ? 'INTERACTIVE WORLD MAP' : 'EVENTS · FAST TRAVEL · PR STUNTS';
    this.mapCloseBtn.textContent = zh ? '[ESC] 返回驾驶' : '[ESC] BACK TO DRIVE';

    const filterLabels: Record<string, [string, string]> = {
      events: ['赛事', 'Events'],
      fast_travel: ['传送点', 'Fast Travel'],
      stunts: ['特技挑战', 'PR Stunts'],
      boards: ['奖励牌', 'Boards'],
    };
    for (const [k, btn] of this.mapFilterBtns) {
      const lbl = btn.querySelector('.hz-mf-lbl');
      const pair = filterLabels[k];
      if (lbl && pair) lbl.textContent = zh ? pair[0] : pair[1];
    }

    const progLabels = this.mapEl.querySelectorAll('.hz-prog-lbl');
    if (progLabels.length >= 3) {
      progLabels[0].textContent = zh ? '奖励牌' : 'BOARDS';
      progLabels[1].textContent = zh ? '特技星数' : 'PR STARS';
      progLabels[2].textContent = zh ? '历史极速' : 'TOP SPEED';
    }

    for (const w of WEATHER_PRESETS) {
      const btn = this.mapWeatherBtns.get(w.id);
      if (btn) btn.textContent = `${w.icon} ${zh ? w.zh : w.en}`;
    }

    this.renderMapQuickLists();
    this.renderMapInspector();
  }

  private renderCarRoster(): void {
    const zh = this.lang === 'zh';
    const selectedId = this.lastState?.car.id ?? CARS[0].id;
    const statLabels: Array<[keyof (typeof CARS)[0]['stats'], string, string]> = [
      ['speed', '极速', 'SPD'],
      ['handling', '操控', 'HND'],
      ['acceleration', '加速', 'ACC'],
      ['drift', '漂移', 'DRF'],
      ['launch', '起步', 'LCH'],
    ];

    for (const car of CARS) {
      const card = this.carCardEls.get(car.id);
      if (!card) continue;
      card.classList.toggle('selected', car.id === selectedId);
      const statsHtml = statLabels
        .map(([key, lZh, lEn]) => {
          const val = car.stats[key];
          return `<div class="hz-stat-row">
            <span class="hz-stat-lbl">${zh ? lZh : lEn}</span>
            <div class="hz-stat-track"><div class="hz-stat-fill" style="width:${val}%"></div></div>
            <span class="hz-stat-num">${val}</span>
          </div>`;
        })
        .join('');

      card.innerHTML = `
        <div class="hz-car-card-top">
          <span class="hz-car-brand">${car.brand} · ${car.year}</span>
          <span class="hz-engine-badge">${ENGINE_BADGES[car.engineType]}</span>
        </div>
        <div class="hz-car-name">${zh ? car.nameZh : car.name}</div>
        <div class="hz-car-meta">
          <span>${car.drivetrain} · ${car.powerHp} HP · ${car.massKg} KG</span>
          <span style="color:var(--hz-amber);font-weight:800">${car.maxSpeedKmh} KM/H</span>
        </div>
        <div class="hz-car-stats">${statsHtml}</div>
      `;
    }
  }

  public update(state: HUDState, nowMs: number): void {
    this.lastState = state;
    const isGarage = state.mode === 'garage';
    const isMap = state.mode === 'map';

    this.garageEl.classList.toggle('hz-hidden', !isGarage);
    this.mapEl.classList.toggle('hz-hidden', !isMap);

    if (isGarage) {
      this.updateGarage(state);
    }
    if (isMap) {
      this.updateMap(state, nowMs);
    }
  }

  private updateGarage(state: HUDState): void {
    const crText = `CR ${state.profile.credits.toLocaleString()}`;
    if (this.garageCreditsEl.textContent !== crText) {
      this.garageCreditsEl.textContent = crText;
    }

    if (this.lastCarId !== state.car.id) {
      this.lastCarId = state.car.id;
      this.liveTuning = { ...state.tuning };
      this.lastTuningSig = '';
      for (const [id, el] of this.carCardEls) {
        el.classList.toggle('selected', id === state.car.id);
      }
    }

    const t = state.tuning;
    const sig = this.tuningSig(t);
    if (sig === this.lastTuningSig) return;
    this.liveTuning = { ...t };
    this.applyTuningToControls(this.liveTuning);
  }

  private tuningSig(t: TuningConfig): string {
    return `${t.paintColor}|${t.secondaryColor}|${t.finish}|${t.wheelColor}|${t.underglowColor}|${t.underglowEnabled}|${t.rideHeightOffset}|${t.suspensionStiffness}|${t.aeroDownforce}|${t.nitroPower}|${t.driftAssist}|${t.tireCompound}|${t.transmission}`;
  }

  private applyTuningToControls(t: TuningConfig): void {
    this.lastTuningSig = this.tuningSig(t);

    if (document.activeElement !== this.primaryPicker) this.primaryPicker.value = t.paintColor;
    if (document.activeElement !== this.secondaryPicker) this.secondaryPicker.value = t.secondaryColor;
    if (document.activeElement !== this.wheelPicker) this.wheelPicker.value = t.wheelColor;
    if (document.activeElement !== this.underglowPicker) this.underglowPicker.value = t.underglowColor;

    this.underglowSwitch.classList.toggle('on', t.underglowEnabled);

    for (const p of PAINT_PRESETS) {
      const sw = this.paintSwatchBtns.get(p.id);
      sw?.classList.toggle(
        'active',
        p.color.toLowerCase() === t.paintColor.toLowerCase() && p.finish === t.finish
      );
    }
    for (const [id, btn] of this.finishBtns) btn.classList.toggle('active', t.finish === id);
    for (const [id, btn] of this.tireBtns) btn.classList.toggle('active', t.tireCompound === id);
    for (const [id, btn] of this.transBtns) btn.classList.toggle('active', t.transmission === id);

    const mm = Math.round(t.rideHeightOffset * 1000);
    this.syncTuningSlider('rideHeightOffset', t.rideHeightOffset, `${mm > 0 ? '+' : ''}${mm} mm`);
    this.syncTuningSlider('suspensionStiffness', t.suspensionStiffness, `${t.suspensionStiffness.toFixed(2)}x`);
    this.syncTuningSlider('aeroDownforce', t.aeroDownforce, `${Math.round(t.aeroDownforce * 100)}%`);
    this.syncTuningSlider('nitroPower', t.nitroPower, `${t.nitroPower.toFixed(2)}x`);
    this.syncTuningSlider('driftAssist', t.driftAssist, `${Math.round(t.driftAssist * 100)}%`);
  }

  private syncTuningSlider(key: string, value: number, display: string): void {
    const s = this.tuningSliders.get(key);
    if (!s) return;
    if (s.valEl.textContent !== display) s.valEl.textContent = display;
    if (document.activeElement !== s.input) s.input.value = String(value);
  }

  // ========================================================================
  // INTERACTIVE WORLD MAP RENDERING & INSPECTOR
  // ========================================================================

  private updateMap(state: HUDState, nowMs: number): void {
    const p = state.profile;
    const totalStars =
      SPEED_TRAPS.reduce((s, st) => s + calcStars(p.speedTrapRecords[st.id], st.starTargetsKmh), 0) +
      DRIFT_ZONES.reduce((s, dz) => s + calcStars(p.driftZoneRecords[dz.id], dz.starTargetsPts), 0) +
      DANGER_SIGNS.reduce((s, ds) => s + calcStars(p.dangerSignRecords[ds.id], ds.starTargetsM), 0);

    const profSig = `${state.smashedBoardIds.length}|${totalStars}|${Math.round(p.topSpeedKmh)}|${state.weather}|${state.race.active}|${state.race.eventId ?? ''}`;
    if (profSig !== this.lastProfileSig) {
      this.lastProfileSig = profSig;
      this.progBoardsEl.textContent = `${state.smashedBoardIds.length}/${BONUS_BOARDS.length}`;
      this.progStarsEl.textContent = `${totalStars}/30 ★`;
      this.progSpeedEl.textContent = `${Math.round(p.topSpeedKmh)}`;
      for (const [id, btn] of this.mapWeatherBtns) {
        btn.classList.toggle('active', state.weather === id);
      }
      this.renderMapInspector();
      this.mapNeedsRedraw = true;
    }

    // Periodically animate player pulse ring at ~20fps while map is open
    if (this.mapNeedsRedraw || nowMs - this.lastMapDrawMs > 50) {
      this.lastMapDrawMs = nowMs;
      this.mapNeedsRedraw = false;
      this.drawWorldMap(state, nowMs);
    }
  }

  private worldToMap(wx: number, wz: number, w: number, h: number): [number, number] {
    return [w * 0.5 + (wx - this.mapCamX) * this.mapZoom, h * 0.5 + (wz - this.mapCamZ) * this.mapZoom];
  }

  private isItemVisible(item: MapItem): boolean {
    if (item.kind === 'event') return this.mapFilters.events;
    if (item.kind === 'fast_travel') return this.mapFilters.fast_travel;
    if (item.kind === 'board') return this.mapFilters.boards;
    return this.mapFilters.stunts;
  }

  private pickMapItem(e: MouseEvent): MapItem | null {
    const rect = this.mapCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let best: MapItem | null = null;
    let bestD = 18;
    for (let i = 0; i < this.mapItems.length; i++) {
      const it = this.mapItems[i];
      if (!this.isItemVisible(it)) continue;
      const [sx, sy] = this.worldToMap(it.x, it.z, rect.width, rect.height);
      const d = Math.hypot(mx - sx, my - sy);
      if (d < bestD) {
        bestD = d;
        best = it;
      }
    }
    return best;
  }

  private drawWorldMap(state: HUDState, nowMs: number): void {
    const rect = this.mapCanvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(rect.width * dpr);
    const ph = Math.round(rect.height * dpr);
    if (this.mapCanvas.width !== pw || this.mapCanvas.height !== ph) {
      this.mapCanvas.width = pw;
      this.mapCanvas.height = ph;
    }

    const w = rect.width;
    const h = rect.height;
    const ctx = this.mapCtx;
    const zh = this.lang === 'zh';

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Base topographic midnight backdrop
    ctx.fillStyle = '#070c17';
    ctx.fillRect(0, 0, w, h);

    // Coordinate grid
    const gridStepWorld = 400;
    const gridStepPx = gridStepWorld * this.mapZoom;
    if (gridStepPx > 20) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
      ctx.lineWidth = 1;
      const startX = Math.floor((this.mapCamX - w / (2 * this.mapZoom)) / gridStepWorld) * gridStepWorld;
      const endX = this.mapCamX + w / (2 * this.mapZoom);
      for (let gx = startX; gx <= endX; gx += gridStepWorld) {
        const [sx] = this.worldToMap(gx, 0, w, h);
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
        ctx.stroke();
      }
      const startZ = Math.floor((this.mapCamZ - h / (2 * this.mapZoom)) / gridStepWorld) * gridStepWorld;
      const endZ = this.mapCamZ + h / (2 * this.mapZoom);
      for (let gz = startZ; gz <= endZ; gz += gridStepWorld) {
        const [, sy] = this.worldToMap(0, gz, w, h);
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
        ctx.stroke();
      }
    }

    // 2. Tokyo / Sagami Bay Water Basin (South-East)
    const [bayX, bayY] = this.worldToMap(1080, 340, w, h);
    const bayR = 820 * this.mapZoom;
    const bayGrad = ctx.createRadialGradient(bayX, bayY, bayR * 0.1, bayX, bayY, bayR);
    bayGrad.addColorStop(0, 'rgba(0, 145, 220, 0.34)');
    bayGrad.addColorStop(0.6, 'rgba(0, 82, 148, 0.22)');
    bayGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = bayGrad;
    ctx.beginPath();
    ctx.arc(bayX, bayY, bayR, 0, Math.PI * 2);
    ctx.fill();

    // 3. Biome Aura Zones (label coordinates offset cleanly away from pins & roads)
    const biomeZones: Array<{
      x: number;
      z: number;
      lx: number;
      lz: number;
      r: number;
      color: string;
      label: string;
    }> = [
      {
        x: 0,
        z: 340,
        lx: -15,
        lz: 515,
        r: 340,
        color: 'rgba(255, 46, 136, 0.16)',
        label: zh ? '地平线嘉年华' : 'HORIZON FESTIVAL',
      },
      {
        x: 950,
        z: 120,
        lx: 840,
        lz: 115,
        r: 420,
        color: 'rgba(0, 229, 255, 0.14)',
        label: zh ? '首都高湾岸大桥' : 'SHUTO WANGAN BAY',
      },
      {
        x: 0,
        z: -780,
        lx: 20,
        lz: -1085,
        r: 520,
        color: 'rgba(255, 126, 184, 0.14)',
        label: zh ? '箱根樱花山道' : 'HAKONE SAKURA TOUGE',
      },
      {
        x: -780,
        z: -40,
        lx: -1060,
        lz: -40,
        r: 420,
        color: 'rgba(30, 242, 155, 0.14)',
        label: zh ? '京都竹林鸟居' : 'KYOTO BAMBOO VALLEY',
      },
    ];
    for (const bz of biomeZones) {
      const [bx, by] = this.worldToMap(bz.x, bz.z, w, h);
      const br = bz.r * this.mapZoom;
      const g = ctx.createRadialGradient(bx, by, 4, bx, by, br);
      g.addColorStop(0, bz.color);
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Mt. Fuji Stratovolcano Topographic Contours (North)
    const [fx, fy] = this.worldToMap(MT_FUJI_POS.x, MT_FUJI_POS.z, w, h);
    for (let ring = 4; ring >= 1; ring--) {
      const rad = ring * 135 * this.mapZoom;
      ctx.beginPath();
      ctx.arc(fx, fy, rad, 0, Math.PI * 2);
      ctx.fillStyle = ring === 1 ? 'rgba(240, 248, 255, 0.34)' : 'rgba(180, 210, 255, 0.06)';
      ctx.fill();
      ctx.strokeStyle = ring === 1 ? 'rgba(255, 255, 255, 0.55)' : 'rgba(180, 210, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    const fujiText = zh ? '▲ 富士山 MT. FUJI · 3,776M' : '▲ MT. FUJI · 3,776M';
    const fujiLabelY = Math.max(46, fy + 18 * this.mapZoom + 16);
    ctx.font = '800 11px Orbitron, Noto Sans SC, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(6, 11, 20, 0.88)';
    ctx.strokeText(fujiText, fx, fujiLabelY);
    ctx.fillStyle = '#f0f7ff';
    ctx.fillText(fujiText, fx, fujiLabelY);

    // Biome labels (clear of pins with dark halo)
    ctx.font = '700 10px Orbitron, Noto Sans SC, sans-serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(6, 11, 20, 0.85)';
    ctx.fillStyle = 'rgba(224, 236, 255, 0.68)';
    for (const bz of biomeZones) {
      const [bx, by] = this.worldToMap(bz.lx, bz.lz, w, h);
      ctx.strokeText(bz.label, bx, by);
      ctx.fillText(bz.label, bx, by);
    }

    // 5. All 3 Road Splines
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const road of ROAD_LIST) {
      const samples = road.samples;
      // Road outer glow
      ctx.beginPath();
      for (let i = 0; i < samples.length; i += 2) {
        const [sx, sy] = this.worldToMap(samples[i].pos.x, samples[i].pos.z, w, h);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      if (road.closed) ctx.closePath();
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.18)';
      ctx.lineWidth = Math.max(6, 24 * this.mapZoom);
      ctx.stroke();

      // Main asphalt ribbon
      ctx.strokeStyle = 'rgba(225, 236, 255, 0.72)';
      ctx.lineWidth = Math.max(2.5, 15 * this.mapZoom);
      ctx.stroke();

      // Highlight bridge spans in luminous cyan
      ctx.beginPath();
      let inBridge = false;
      for (let i = 0; i < samples.length; i += 2) {
        const s = samples[i];
        const [sx, sy] = this.worldToMap(s.pos.x, s.pos.z, w, h);
        if (s.isBridge) {
          if (!inBridge) {
            ctx.moveTo(sx, sy);
            inBridge = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        } else {
          inBridge = false;
        }
      }
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = Math.max(3, 14 * this.mapZoom);
      ctx.stroke();
    }

    // 6. Plot All Interactive Markers
    const smashed = state.smashedBoardIds;
    for (let i = 0; i < this.mapItems.length; i++) {
      const it = this.mapItems[i];
      if (!this.isItemVisible(it)) continue;
      const [sx, sy] = this.worldToMap(it.x, it.z, w, h);
      const isSel = this.selectedItem?.key === it.key;
      const isHov = this.hoveredItem?.key === it.key;

      if (isSel || isHov) {
        ctx.beginPath();
        ctx.arc(sx, sy, isSel ? 14 : 11, 0, Math.PI * 2);
        ctx.strokeStyle = isSel ? '#ffffff' : it.color;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      if (it.kind === 'board') {
        const isDone = smashed.includes(it.id);
        ctx.save();
        ctx.globalAlpha = isDone ? 0.28 : 0.92;
        ctx.fillStyle = it.color;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4.5);
        ctx.lineTo(sx + 4.5, sy);
        ctx.lineTo(sx, sy + 4.5);
        ctx.lineTo(sx - 4.5, sy);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (it.kind === 'fast_travel') {
        ctx.fillStyle = '#061224';
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 8);
        ctx.lineTo(sx + 7, sy);
        ctx.lineTo(sx, sy + 8);
        ctx.lineTo(sx - 7, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (it.kind === 'event') {
        ctx.fillStyle = it.color;
        ctx.beginPath();
        ctx.arc(sx, sy, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (it.kind === 'danger_sign') {
        ctx.fillStyle = '#1ef29b';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 7);
        ctx.lineTo(sx + 6.5, sy + 5.5);
        ctx.lineTo(sx - 6.5, sy + 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#07130e';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.fillStyle = it.color;
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0a0e18';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    // 7. AI Rival Dots
    for (const ai of state.aiCars) {
      const [ax, ay] = this.worldToMap(ai.state.position.x, ai.state.position.z, w, h);
      ctx.beginPath();
      ctx.arc(ax, ay, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ff3b5c';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 8. Live Player Marker (North-Up orientation: forward = (sin(h), cos(h)))
    const [px, py] = this.worldToMap(state.vehicle.position.x, state.vehicle.position.z, w, h);
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.007);
    ctx.beginPath();
    ctx.arc(px, py, 10 + pulse * 6, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(0, 229, 255, ${0.7 - pulse * 0.45})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    ctx.translate(px, py);
    // Forward arrow in canvas coords points along (sin(h), cos(h))
    const angle = Math.atan2(Math.cos(state.vehicle.heading), Math.sin(state.vehicle.heading));
    ctx.rotate(angle);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ff2e88';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-7, -6.5);
    ctx.lineTo(-3.5, 0);
    ctx.lineTo(-7, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private renderMapQuickLists(): void {
    const zh = this.lang === 'zh';

    this.mapQuickEventsEl.innerHTML = '';
    for (const ev of EVENTS) {
      const btn = document.createElement('button');
      btn.className = 'hz-map-list-item';
      const badgeCol = ev.type === 'race' ? '#ff2e88' : ev.type === 'drift' ? '#ffb800' : '#00e5ff';
      const typeLabel =
        ev.type === 'race'
          ? zh
            ? '环岛竞速'
            : 'RACE'
          : ev.type === 'drift'
            ? zh
              ? '山道漂移'
              : 'DRIFT'
            : zh
              ? '极速计时'
              : 'TIME ATTACK';
      btn.innerHTML = `
        <div style="min-width:0">
          <div style="font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${zh ? ev.nameZh : ev.name}</div>
          <div style="font-size:10px;color:var(--hz-text-dim)">${typeLabel} · CR ${ev.rewardCredits.toLocaleString()}</div>
        </div>
        <span style="padding:3px 7px;border-radius:5px;font-size:10px;font-weight:800;background:${badgeCol};color:#070a12">${zh ? '启动' : 'GO'}</span>
      `;
      btn.addEventListener('click', () => this.callbacks.onStartEvent(ev.id));
      this.mapQuickEventsEl.appendChild(btn);
    }

    this.mapQuickFtEl.innerHTML = '';
    for (const ft of FAST_TRAVEL_POINTS) {
      const btn = document.createElement('button');
      btn.className = 'hz-map-list-item';
      btn.innerHTML = `
        <div style="min-width:0">
          <div style="font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${zh ? ft.nameZh : ft.name}</div>
          <div style="font-size:10px;color:var(--hz-text-dim)">${zh ? BIOME_NAMES[ft.biome].zh : BIOME_NAMES[ft.biome].en}</div>
        </div>
        <span style="color:var(--hz-cyan);font-size:11px;font-weight:800">⚡ ${zh ? '传送' : 'TP'}</span>
      `;
      btn.addEventListener('click', () => this.callbacks.onFastTravel(ft.id));
      this.mapQuickFtEl.appendChild(btn);
    }
  }

  private renderMapInspector(): void {
    const zh = this.lang === 'zh';
    const item = this.selectedItem;
    if (!item) {
      this.mapDetailEl.innerHTML = `<div style="font-size:12px;color:var(--hz-text-dim)">${
        zh ? '点击地图任意图标查看详情并传送或启动赛事' : 'Click any map icon to inspect, launch events, or fast travel.'
      }</div>`;
      return;
    }

    const profile = this.lastState?.profile;
    const biomeInfo = BIOME_NAMES[item.biome];
    let bodyHtml = '';
    let actionLabel = '';
    let actionHandler: (() => void) | null = null;

    if (item.kind === 'event') {
      const ev = EVENTS.find((e) => e.id === item.id);
      if (ev) {
        const bestTime = profile?.eventBestTimes[ev.id];
        const bestScore = profile?.eventBestScores[ev.id];
        const bestText =
          ev.type === 'drift'
            ? bestScore
              ? `${Math.round(bestScore).toLocaleString()} PTS`
              : '--'
            : bestTime
              ? formatTimeSec(bestTime)
              : '--';
        bodyHtml = `
          <div style="font-size:11px;color:var(--hz-text-dim)">${ev.subtitle}</div>
          <div style="display:flex;justify-content:space-between;font-size:11px">
            <span>${zh ? '奖励' : 'Reward'}: <b style="color:var(--hz-amber)">CR ${ev.rewardCredits.toLocaleString()}</b></span>
            <span>${zh ? '个人最佳' : 'Best'}: <b style="color:var(--hz-cyan)">${bestText}</b></span>
          </div>
        `;
        const isRunning = this.lastState?.race.active && this.lastState.race.eventId === ev.id;
        actionLabel = isRunning
          ? zh
            ? '退出当前赛事 · ABANDON'
            : 'ABANDON EVENT'
          : zh
            ? '启动赛事 · LAUNCH EVENT'
            : 'LAUNCH EVENT';
        actionHandler = () =>
          isRunning ? this.callbacks.onAbandonEvent() : this.callbacks.onStartEvent(ev.id);
      }
    } else if (item.kind === 'fast_travel') {
      const ft = FAST_TRAVEL_POINTS.find((f) => f.id === item.id);
      if (ft) {
        bodyHtml = `<div style="font-size:11px;color:var(--hz-text-dim)">${ft.description}</div>`;
        actionLabel = zh ? '⚡ 瞬间传送 · FAST TRAVEL' : '⚡ FAST TRAVEL HERE';
        actionHandler = () => this.callbacks.onFastTravel(ft.id);
      }
    } else if (item.kind === 'speed_trap') {
      const st = SPEED_TRAPS.find((s) => s.id === item.id);
      if (st) {
        const rec = profile?.speedTrapRecords[st.id] ?? 0;
        const stars = calcStars(rec, st.starTargetsKmh);
        bodyHtml = `
          <div style="font-size:16px;color:var(--hz-amber);letter-spacing:3px">${renderStars(stars)}</div>
          <div style="font-size:12px">${zh ? '最佳纪录' : 'Personal Best'}: <b style="color:var(--hz-cyan)">${rec ? `${Math.round(rec)} KM/H` : '--'}</b></div>
          <div style="font-size:10px;color:var(--hz-text-dim)">1★ ${st.starTargetsKmh[0]} · 2★ ${st.starTargetsKmh[1]} · 3★ ${st.starTargetsKmh[2]} KM/H</div>
        `;
      }
    } else if (item.kind === 'drift_zone') {
      const dz = DRIFT_ZONES.find((d) => d.id === item.id);
      if (dz) {
        const rec = profile?.driftZoneRecords[dz.id] ?? 0;
        const stars = calcStars(rec, dz.starTargetsPts);
        bodyHtml = `
          <div style="font-size:16px;color:var(--hz-amber);letter-spacing:3px">${renderStars(stars)}</div>
          <div style="font-size:12px">${zh ? '最佳分数' : 'Personal Best'}: <b style="color:var(--hz-cyan)">${rec ? `${Math.round(rec).toLocaleString()} PTS` : '--'}</b></div>
          <div style="font-size:10px;color:var(--hz-text-dim)">1★ ${dz.starTargetsPts[0].toLocaleString()} · 2★ ${dz.starTargetsPts[1].toLocaleString()} · 3★ ${dz.starTargetsPts[2].toLocaleString()}</div>
        `;
      }
    } else if (item.kind === 'danger_sign') {
      const ds = DANGER_SIGNS.find((d) => d.id === item.id);
      if (ds) {
        const rec = profile?.dangerSignRecords[ds.id] ?? 0;
        const stars = calcStars(rec, ds.starTargetsM);
        bodyHtml = `
          <div style="font-size:16px;color:var(--hz-amber);letter-spacing:3px">${renderStars(stars)}</div>
          <div style="font-size:12px">${zh ? '最远飞跃' : 'Longest Jump'}: <b style="color:var(--hz-cyan)">${rec ? `${rec.toFixed(1)} M` : '--'}</b></div>
          <div style="font-size:10px;color:var(--hz-text-dim)">1★ ${ds.starTargetsM[0]}m · 2★ ${ds.starTargetsM[1]}m · 3★ ${ds.starTargetsM[2]}m</div>
        `;
      }
    } else if (item.kind === 'board') {
      const smashed = this.lastState?.smashedBoardIds.includes(item.id) ?? false;
      bodyHtml = `<div style="font-size:12px;color:${smashed ? 'var(--hz-emerald)' : 'var(--hz-amber)'}">${
        smashed ? (zh ? '✓ 已被撞毁收集' : '✓ SMASHED') : zh ? '尚未收集 — 驾车撞击获取奖励!' : 'UNCOLLECTED — Smash to claim!'
      }</div>`;
    }

    this.mapDetailEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span style="font-size:10px;font-weight:800;letter-spacing:0.12em;color:${biomeInfo.color};text-transform:uppercase">${
          zh ? biomeInfo.zh : biomeInfo.en
        }</span>
      </div>
      <div style="font-size:15px;font-weight:900">${zh ? item.nameZh : item.name}</div>
      ${bodyHtml}
    `;

    if (actionLabel && actionHandler) {
      const btn = document.createElement('button');
      btn.className = 'hz-btn-primary';
      btn.style.width = '100%';
      btn.textContent = actionLabel;
      btn.addEventListener('click', actionHandler);
      this.mapDetailEl.appendChild(btn);
    }
  }

  public dispose(): void {
    window.removeEventListener('mousemove', this.onWindowMouseMove);
    window.removeEventListener('mouseup', this.onWindowMouseUp);
    this.garageEl.remove();
    this.mapEl.remove();
  }
}

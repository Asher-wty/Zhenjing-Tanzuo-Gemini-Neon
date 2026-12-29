import type * as THREE from 'three';
import type {
  CameraMode,
  DriveRouteId,
  EngineAPI,
  LandmarkCategory,
  LandmarkDef,
  LayerToggles,
  MeasureState,
  QualityPreset,
  Season,
  TelemetryData,
  UIHandle,
  WeatherType,
} from '../core/types';
import { KM_PER_WORLD_UNIT, LANDMARKS, RINGS } from '../core/worldConfig';
import { createLabels } from './labels';
import { createMinimap } from './minimap';

type ExplorerTab = 'landmarks' | 'modes' | 'layers';
type CategoryFilter = 'all' | LandmarkCategory;

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: '全部',
  imperial: '中轴皇城',
  modern: '现代摩天',
  garden: '皇家园林',
  hub: '交通枢纽',
  greatwall: '万里长城',
};

const QUALITY_ORDER: QualityPreset[] = ['ultra', 'high', 'balanced'];
const QUALITY_LABELS: Record<QualityPreset, string> = {
  ultra: '极清',
  high: '高清',
  balanced: '均衡',
};

const TIME_PRESETS: Array<{ label: string; hour: number }> = [
  { label: '黎明', hour: 6.0 },
  { label: '晴昼', hour: 11.5 },
  { label: '黄昏', hour: 17.75 },
  { label: '夜景', hour: 21.5 },
];

const WEATHER_OPTIONS: Array<{ id: WeatherType; label: string; svg: string }> = [
  {
    id: 'clear',
    label: '晴',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77"/></svg>`,
  },
  {
    id: 'mist',
    label: '雾',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 10h16M3 14h14M6 18h13M7 6h10"/></svg>`,
  },
  {
    id: 'rain',
    label: '雨',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 13a4 4 0 0 0 0-8h-.3A5.5 5.5 0 0 0 5 7.5 3.5 3.5 0 0 0 6.5 14h9.5z"/><path d="M8 17l-1.5 3M13 17l-1.5 3M17.5 17L16 20"/></svg>`,
  },
  {
    id: 'snow',
    label: '瑞雪',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M4.93 7l14.14 10M19.07 7L4.93 17"/><circle cx="12" cy="12" r="2"/></svg>`,
  },
];

const SEASON_OPTIONS: Array<{ id: Season; label: string }> = [
  { id: 'spring', label: '春' },
  { id: 'summer', label: '夏' },
  { id: 'autumn', label: '秋' },
  { id: 'winter', label: '冬' },
];

const DRIVE_ROUTES: Array<{ id: DriveRouteId; label: string; color: string }> = [
  { id: 'ring2', label: '二环', color: '#3b82f6' },
  { id: 'ring3', label: '三环', color: '#06b6d4' },
  { id: 'ring4', label: '四环', color: '#10b981' },
  { id: 'ring5', label: '五环', color: '#f59e0b' },
  { id: 'ring6', label: '六环', color: '#ef4444' },
  { id: 'changan', label: '长安街', color: '#e6b86a' },
];

const LAYER_ITEMS: Array<{ key: keyof LayerToggles; name: string; sub: string }> = [
  { key: 'ringOverlay', name: '二至六环高亮', sub: '显示五重环路彩色光带' },
  { key: 'centralAxisLine', name: '中轴金线', sub: '永定门至奥森7.8km礼制中轴' },
  { key: 'subwayNetwork', name: '北京地铁全网', sub: '8条轨道交通线路与运行列车' },
  { key: 'traffic', name: '立体活车流', sub: '环路车河、复兴号高铁与双机场航班' },
  { key: 'labels', name: '3D 地标标签', sub: '空间浮动地标名称与一键聚焦' },
  { key: 'trees', name: '城市森林绿化', sub: '皇家园林古柏、红叶与行道树' },
];

const METRO_LINES = [
  { name: '1号线 · 长安街', color: '#C23A30' },
  { name: '2号线 · 二环环线', color: '#006098' },
  { name: '4号线 · 南北纵贯', color: '#008C95' },
  { name: '6号线 · 东西干线', color: '#D29700' },
  { name: '8号线 · 中轴地脉', color: '#009B77' },
  { name: '10号线 · 都市大环', color: '#009BC0' },
  { name: '13号线 · 北部高架', color: '#F4DA40' },
  { name: '机场快轨 · 双航线', color: '#C084FC' },
];

function formatClock(hours: number): string {
  const norm = ((hours % 24) + 24) % 24;
  const h = Math.floor(norm);
  const m = Math.floor((norm - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatCoords(x: number, z: number): string {
  const ex = Math.abs(x * KM_PER_WORLD_UNIT);
  const nz = Math.abs(z * KM_PER_WORLD_UNIT);
  const dirX = x >= 0 ? '东' : '西';
  const dirZ = z <= 0 ? '北' : '南';
  return `${dirX}${ex.toFixed(1)} · ${dirZ}${nz.toFixed(1)}km`;
}

function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

interface SearchResult {
  kind: 'landmark' | 'route';
  id: string;
  zh: string;
  en: string;
  badge: string;
  color: string;
  landmark?: LandmarkDef;
  routeId?: DriveRouteId;
}

export function createHUD(api: EngineAPI): UIHandle {
  const mount = document.body;

  // State
  let drawerOpen = false;
  let activeCategory: CategoryFilter = 'all';
  let selectedLandmarkId: string | null = null;
  let photoMode = false;
  let sliderDragging = false;
  let latestTelemetry: TelemetryData = api.getTelemetry();
  let lastDomUpdateMs = 0;
  let toastTimer: number | null = null;
  let searchResults: SearchResult[] = [];
  let searchFocusIdx = -1;
  let manualTourCaptionActive = false;

  // Cached DOM diff values for 60fps zero-thrash updates
  let cachedZone = '';
  let cachedAlt = '';
  let cachedCoords = '';
  let cachedFps = '';
  let cachedClock = '';
  let cachedSliderVal = '';
  let cachedTourKey = '';
  let cachedAudioEnabled: boolean | null = null;
  let cachedTimeAutoCycle: boolean | null = null;

  // -------------------------------------------------------------------------
  // 1. 3D Floating Labels Layer
  // -------------------------------------------------------------------------
  const labels = createLabels((lm) => {
    selectAndFlyLandmark(lm);
  });
  mount.appendChild(labels.element);

  // -------------------------------------------------------------------------
  // 2. Main HUD Root
  // -------------------------------------------------------------------------
  const root = document.createElement('div');
  root.className = 'bj-hud-root';
  mount.appendChild(root);

  // Photo mode subtle exit button
  const photoExitBtn = document.createElement('button');
  photoExitBtn.type = 'button';
  photoExitBtn.className = 'bj-photo-exit';
  photoExitBtn.innerHTML = `<span>纯净摄影模式</span><span class="bj-kbd">H</span><span>退出</span>`;
  root.appendChild(photoExitBtn);

  // Camera snapshot flash + toast
  const flashEl = document.createElement('div');
  flashEl.className = 'bj-flash-overlay';
  mount.appendChild(flashEl);

  const toastEl = document.createElement('div');
  toastEl.className = 'bj-toast';
  root.appendChild(toastEl);

  const showToast = (msg: string) => {
    toastEl.textContent = msg;
    toastEl.classList.add('bj-visible');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('bj-visible');
      toastTimer = null;
    }, 2400);
  };

  // -------------------------------------------------------------------------
  // 3. Top Sleek Header Bar
  // -------------------------------------------------------------------------
  const topbar = document.createElement('header');
  topbar.className = 'bj-topbar bj-hud-chrome';

  // Brand pill
  const brandPill = document.createElement('div');
  brandPill.className = 'bj-brand-pill bj-glass';
  brandPill.innerHTML = `
    <div class="bj-seal" aria-hidden="true">京</div>
    <div class="bj-brand-text">
      <span class="bj-brand-zh">京华全境</span>
      <span class="bj-brand-en">BEIJING METROPOLIS 3D</span>
    </div>
  `;

  // Center telemetry + search
  const topCenter = document.createElement('div');
  topCenter.className = 'bj-top-center';

  const telemPill = document.createElement('div');
  telemPill.className = 'bj-telemetry-pill bj-glass';
  telemPill.innerHTML = `
    <span class="bj-zone-wrap">
      <span class="bj-live-dot"></span>
      <span class="bj-zone-text" data-ref="zone">二环内 · 故宫紫禁城</span>
    </span>
    <span class="bj-sep-v"></span>
    <span class="bj-telem-metric">
      <span class="bj-telem-label">海拔</span>
      <span data-ref="alt">210m</span>
    </span>
    <span class="bj-sep-v bj-telem-coords"></span>
    <span class="bj-telem-metric bj-telem-coords">
      <span data-ref="coords">东0.0 · 北1.7km</span>
    </span>
    <span class="bj-sep-v"></span>
    <span class="bj-fps-badge">
      <span class="bj-fps-dot" data-ref="fpsDot"></span>
      <span data-ref="fps">60 FPS</span>
    </span>
  `;

  const zoneEl = telemPill.querySelector('[data-ref="zone"]') as HTMLElement;
  const altEl = telemPill.querySelector('[data-ref="alt"]') as HTMLElement;
  const coordsEl = telemPill.querySelector('[data-ref="coords"]') as HTMLElement;
  const fpsEl = telemPill.querySelector('[data-ref="fps"]') as HTMLElement;
  const fpsDotEl = telemPill.querySelector('[data-ref="fpsDot"]') as HTMLElement;

  // Search box
  const searchWrap = document.createElement('div');
  searchWrap.className = 'bj-search-wrap';
  searchWrap.innerHTML = `
    <div class="bj-search-box bj-glass">
      <span class="bj-search-icon" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="7.5"></circle>
          <path d="M20 20l-3.6-3.6"></path>
        </svg>
      </span>
      <input
        type="text"
        class="bj-search-input"
        placeholder="搜索地标 / 环路..."
        autocomplete="off"
        spellcheck="false"
        aria-label="搜索北京地标或环路"
      />
      <button type="button" class="bj-search-clear" aria-label="清除搜索">×</button>
    </div>
    <div class="bj-search-dropdown bj-scroll" role="listbox"></div>
  `;
  const searchInput = searchWrap.querySelector('.bj-search-input') as HTMLInputElement;
  const searchClearBtn = searchWrap.querySelector('.bj-search-clear') as HTMLButtonElement;
  const searchDropdown = searchWrap.querySelector('.bj-search-dropdown') as HTMLElement;

  topCenter.append(telemPill, searchWrap);

  // Quick action icon bar
  const actionsBar = document.createElement('div');
  actionsBar.className = 'bj-actions-bar bj-glass';
  actionsBar.innerHTML = `
    <button type="button" class="bj-action-btn" data-action="tour" title="电影巡航 (Space)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <rect x="2.5" y="5" width="19" height="14" rx="2"></rect>
        <polygon points="10,9 15.5,12 10,15" fill="currentColor" stroke="none"></polygon>
      </svg>
      <span class="bj-btn-label">巡航</span>
    </button>
    <button type="button" class="bj-action-btn" data-action="measure" title="两点实景测距 (km)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M3 17L17 3l4 4L7 21H3v-4z"></path>
        <path d="M12.5 7.5l2 2M9.5 10.5l2 2M6.5 13.5l2 2"></path>
      </svg>
      <span class="bj-btn-label">测距</span>
    </button>
    <button type="button" class="bj-action-btn" data-action="snapshot" title="导出高清 PNG 实景截图">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M4 8h3l2-2.5h6L17 8h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 8z"></path>
        <circle cx="12" cy="13.5" r="3.5"></circle>
      </svg>
      <span class="bj-btn-label">截图</span>
    </button>
    <button type="button" class="bj-action-btn" data-action="audio" title="城市声景开关">
      <svg data-ref="audioIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <line x1="22" y1="9" x2="16" y2="15"></line>
        <line x1="16" y1="9" x2="22" y2="15"></line>
      </svg>
      <span class="bj-btn-label">声景</span>
    </button>
    <button type="button" class="bj-action-btn" data-action="photo" title="纯净摄影模式 (H)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"></path>
        <circle cx="12" cy="12" r="3"></circle>
      </svg>
      <span class="bj-btn-label">纯净</span>
    </button>
    <button type="button" class="bj-action-btn bj-quality-btn" data-action="quality" title="切换渲染画质 (极清 / 高清 / 均衡)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>
      <span class="bj-quality-val" data-ref="qualityVal">高清</span>
    </button>
  `;

  const tourActionBtn = actionsBar.querySelector('[data-action="tour"]') as HTMLButtonElement;
  const measureActionBtn = actionsBar.querySelector('[data-action="measure"]') as HTMLButtonElement;
  const snapshotActionBtn = actionsBar.querySelector('[data-action="snapshot"]') as HTMLButtonElement;
  const audioActionBtn = actionsBar.querySelector('[data-action="audio"]') as HTMLButtonElement;
  const audioIconSvg = actionsBar.querySelector('[data-ref="audioIcon"]') as SVGSVGElement;
  const photoActionBtn = actionsBar.querySelector('[data-action="photo"]') as HTMLButtonElement;
  const qualityActionBtn = actionsBar.querySelector('[data-action="quality"]') as HTMLButtonElement;
  const qualityValEl = actionsBar.querySelector('[data-ref="qualityVal"]') as HTMLElement;

  topbar.append(brandPill, topCenter, actionsBar);
  root.appendChild(topbar);

  // -------------------------------------------------------------------------
  // 4. Left Collapsible Explorer Rail + Drawer
  // -------------------------------------------------------------------------
  const explorerAnchor = document.createElement('aside');
  explorerAnchor.className = 'bj-explorer-anchor bj-hud-chrome';
  explorerAnchor.setAttribute('aria-label', '导览与控制面板');

  // Compact vertical rail (default collapsed state leaves >90% canvas unobstructed)
  const rail = document.createElement('div');
  rail.className = 'bj-rail bj-glass';
  rail.innerHTML = `
    <button type="button" class="bj-rail-btn" data-open-tab="landmarks" title="展开地标导览">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M12 21s-6.5-5.2-6.5-10.5a6.5 6.5 0 1 1 13 0C18.5 15.8 12 21 12 21z"></path>
        <circle cx="12" cy="10.5" r="2.2"></circle>
      </svg>
      <span>地标</span>
    </button>
    <button type="button" class="bj-rail-btn" data-open-tab="modes" title="展开漫游模式">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <polygon points="3 11 22 2 13 21 11 13 3 11"></polygon>
      </svg>
      <span>漫游</span>
    </button>
    <button type="button" class="bj-rail-btn" data-open-tab="layers" title="展开城市图层">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
        <polyline points="2 12 12 17 22 12"></polyline>
        <polyline points="2 17 12 22 22 17"></polyline>
      </svg>
      <span>图层</span>
    </button>
  `;

  // Expanded drawer
  const drawer = document.createElement('div');
  drawer.className = 'bj-drawer bj-glass';
  drawer.innerHTML = `
    <div class="bj-drawer-head">
      <div class="bj-drawer-title">
        <span class="bj-drawer-title-accent"></span>
        <span>导览与控制</span>
      </div>
      <button type="button" class="bj-icon-close" data-ref="collapseDrawer" title="收起面板" aria-label="收起导览面板">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
      </button>
    </div>
    <div class="bj-tabs" role="tablist">
      <button type="button" class="bj-tab-btn bj-active" role="tab" data-tab="landmarks">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-6-5-6-10a6 6 0 1 1 12 0c0 5-6 10-6 10z"/></svg>
        <span>地标</span>
      </button>
      <button type="button" class="bj-tab-btn" role="tab" data-tab="modes">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
        <span>漫游</span>
      </button>
      <button type="button" class="bj-tab-btn" role="tab" data-tab="layers">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/></svg>
        <span>图层</span>
      </button>
    </div>
    <div class="bj-drawer-body bj-scroll">
      <div class="bj-tab-panel bj-active" data-panel="landmarks"></div>
      <div class="bj-tab-panel" data-panel="modes"></div>
      <div class="bj-tab-panel" data-panel="layers"></div>
    </div>
  `;

  explorerAnchor.append(rail, drawer);
  root.appendChild(explorerAnchor);

  const collapseDrawerBtn = drawer.querySelector('[data-ref="collapseDrawer"]') as HTMLButtonElement;
  const tabButtons = Array.from(drawer.querySelectorAll<HTMLButtonElement>('[data-tab]'));
  const landmarksPanel = drawer.querySelector('[data-panel="landmarks"]') as HTMLElement;
  const modesPanel = drawer.querySelector('[data-panel="modes"]') as HTMLElement;
  const layersPanel = drawer.querySelector('[data-panel="layers"]') as HTMLElement;

  const closeSearchDropdown = () => {
    searchDropdown.classList.remove('bj-open');
    if (document.activeElement === searchInput) {
      searchInput.blur();
    }
  };

  const setDrawerOpen = (open: boolean, tab?: ExplorerTab) => {
    drawerOpen = open;
    if (open) closeSearchDropdown();
    if (tab) setActiveTab(tab);
    explorerAnchor.classList.toggle('bj-expanded', drawerOpen);
    root.classList.toggle('bj-drawer-open', drawerOpen);
  };

  const setActiveTab = (tab: ExplorerTab) => {
    for (const btn of tabButtons) {
      btn.classList.toggle('bj-active', btn.dataset.tab === tab);
    }
    landmarksPanel.classList.toggle('bj-active', tab === 'landmarks');
    modesPanel.classList.toggle('bj-active', tab === 'modes');
    layersPanel.classList.toggle('bj-active', tab === 'layers');
  };

  rail.querySelectorAll<HTMLButtonElement>('[data-open-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setDrawerOpen(true, btn.dataset.openTab as ExplorerTab);
    });
  });

  collapseDrawerBtn.addEventListener('click', () => setDrawerOpen(false));
  for (const btn of tabButtons) {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab as ExplorerTab));
  }

  // --- Populate Landmarks Tab ---
  const catFiltersEl = document.createElement('div');
  catFiltersEl.className = 'bj-cat-filters';
  const landmarkListEl = document.createElement('div');
  landmarkListEl.className = 'bj-landmark-list';
  landmarksPanel.append(catFiltersEl, landmarkListEl);

  const catKeys: CategoryFilter[] = ['all', 'imperial', 'modern', 'garden', 'hub', 'greatwall'];
  const catButtons: HTMLButtonElement[] = [];

  const renderLandmarkList = () => {
    landmarkListEl.innerHTML = '';
    const filtered =
      activeCategory === 'all'
        ? LANDMARKS
        : LANDMARKS.filter((lm) => lm.category === activeCategory);

    for (const lm of filtered) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'bj-lm-card';
      card.dataset.id = lm.id;
      card.dataset.category = lm.category;
      if (lm.id === selectedLandmarkId) card.classList.add('bj-selected');
      card.innerHTML = `
        <span class="bj-lm-titles">
          <span class="bj-lm-zh">${lm.nameZh}</span>
          <span class="bj-lm-en">${lm.nameEn}</span>
        </span>
        <span class="bj-lm-ring">${lm.ring.split(' · ')[0]}</span>
      `;
      card.addEventListener('click', () => selectAndFlyLandmark(lm));
      landmarkListEl.appendChild(card);
    }
  };

  for (const cat of catKeys) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bj-cat-chip${cat === 'all' ? ' bj-active' : ''}`;
    btn.textContent = CATEGORY_LABELS[cat];
    btn.addEventListener('click', () => {
      activeCategory = cat;
      for (const b of catButtons) b.classList.toggle('bj-active', b === btn);
      renderLandmarkList();
    });
    catButtons.push(btn);
    catFiltersEl.appendChild(btn);
  }
  renderLandmarkList();

  // --- Populate Modes Tab ---
  const modeStack = document.createElement('div');
  modeStack.className = 'bj-mode-stack';
  modeStack.innerHTML = `
    <div class="bj-mode-card" data-mode="free" role="button" tabindex="0">
      <div class="bj-mode-head">
        <span class="bj-mode-name">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
          自由漫游
        </span>
        <span class="bj-mode-pill" data-mode-pill="free">空闲</span>
      </div>
      <div class="bj-mode-desc">自由环视与全城低空飞行探索京城每一寸肌理</div>
      <div class="bj-key-hints">
        <span class="bj-kbd">WASD</span><span>平移</span>
        <span class="bj-kbd">Q/E</span><span>升降</span>
        <span class="bj-kbd">Shift</span><span>加速</span>
      </div>
    </div>

    <div class="bj-mode-card" data-mode="tour" role="button" tabindex="0">
      <div class="bj-mode-head">
        <span class="bj-mode-name">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="5" width="19" height="14" rx="2"/><polygon points="10,9 15.5,12 10,15" fill="currentColor" stroke="none"/></svg>
          电影巡航
        </span>
        <span class="bj-mode-pill" data-mode-pill="tour">10景连航</span>
      </div>
      <div class="bj-mode-desc">自动运镜饱览天安门、紫禁城、国贸CBD、双奥场馆至万里长城落日</div>
    </div>

    <div class="bj-mode-card" data-mode="ring-drive" role="button" tabindex="0">
      <div class="bj-mode-head">
        <span class="bj-mode-name">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/><path d="M12 3.5V9"/></svg>
          环路驾驶
        </span>
        <span class="bj-mode-pill" data-mode-pill="ring-drive">车载视角</span>
      </div>
      <div class="bj-mode-desc">贴地驰骋北京二至六环路与长安街，感受立体环城动脉</div>
      <div class="bj-route-grid" data-ref="routeGrid"></div>
    </div>

    <div class="bj-mode-card" data-mode="subway-xray" role="button" tabindex="0">
      <div class="bj-mode-head">
        <span class="bj-mode-name">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 17l-2 4M15 17l2 4"/><circle cx="9" cy="14" r="1"/><circle cx="15" cy="14" r="1"/></svg>
          地铁透视
        </span>
        <span class="bj-mode-pill" data-mode-pill="subway-xray">地下8线</span>
      </div>
      <div class="bj-mode-desc">地表半透明透视，点亮北京地下八大轨道干线与穿梭列车</div>
      <div class="bj-metro-legend">
        ${METRO_LINES.map(
          (m) =>
            `<span class="bj-metro-item"><span class="bj-metro-bar" style="background:${m.color}"></span><span>${m.name}</span></span>`
        ).join('')}
      </div>
    </div>
  `;
  modesPanel.appendChild(modeStack);

  const modeCards = Array.from(modeStack.querySelectorAll<HTMLElement>('[data-mode]'));
  const routeGrid = modeStack.querySelector('[data-ref="routeGrid"]') as HTMLElement;
  const routeButtons = new Map<DriveRouteId, HTMLButtonElement>();

  for (const r of DRIVE_ROUTES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bj-route-btn';
    btn.innerHTML = `<span class="bj-route-dot" style="background:${r.color}"></span><span>${r.label}</span>`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      api.setRingDriveId(r.id);
      api.setCameraMode('ring-drive');
    });
    routeButtons.set(r.id, btn);
    routeGrid.appendChild(btn);
  }

  for (const card of modeCards) {
    const mode = card.dataset.mode as CameraMode;
    const activateMode = () => {
      closeSearchDropdown();
      if (mode === 'tour') {
        if (latestTelemetry.tourActive) api.stopTour();
        else {
          closeInfoCard();
          api.startTour();
        }
      } else {
        api.setCameraMode(mode);
      }
    };
    card.addEventListener('click', activateMode);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activateMode();
      }
    });
  }

  // --- Populate Layers Tab ---
  const layerListEl = document.createElement('div');
  layerListEl.className = 'bj-layer-list';
  const layerRows = new Map<keyof LayerToggles, HTMLElement>();

  for (const item of LAYER_ITEMS) {
    const row = document.createElement('div');
    row.className = 'bj-layer-row';
    row.setAttribute('role', 'switch');
    row.setAttribute('tabindex', '0');
    row.setAttribute('aria-checked', String(latestTelemetry.layers[item.key]));
    row.innerHTML = `
      <div class="bj-layer-info">
        <span class="bj-layer-name">${item.name}</span>
        <span class="bj-layer-sub">${item.sub}</span>
      </div>
      <span class="bj-switch" aria-hidden="true"></span>
    `;
    const toggleLayer = () => {
      const next = !latestTelemetry.layers[item.key];
      api.setLayerToggle(item.key, next);
      row.setAttribute('aria-checked', String(next));
    };
    row.addEventListener('click', toggleLayer);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleLayer();
      }
    });
    layerRows.set(item.key, row);
    layerListEl.appendChild(row);
  }

  const ringLegendHead = document.createElement('div');
  ringLegendHead.className = 'bj-section-label';
  ringLegendHead.innerHTML = `<span>北京环路实景尺度</span><span>真实全长</span>`;

  const ringLegendList = document.createElement('div');
  ringLegendList.className = 'bj-ring-legend';
  for (const ring of RINGS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bj-ring-legend-row';
    btn.title = `高亮并驾驶 ${ring.nameZh}`;
    btn.innerHTML = `
      <span class="bj-ring-legend-left">
        <span class="bj-ring-swatch" style="background:${ring.hexColor}"></span>
        <span>${ring.nameZh}</span>
      </span>
      <span class="bj-ring-km">${ring.realLengthKm.toFixed(1)} km</span>
    `;
    btn.addEventListener('click', () => {
      api.setLayerToggle('ringOverlay', true);
      api.setRingDriveId(ring.id);
      api.setCameraMode('ring-drive');
      showToast(`已切换至 ${ring.nameZh}（全长 ${ring.realLengthKm} km）`);
    });
    ringLegendList.appendChild(btn);
  }

  layersPanel.append(layerListEl, ringLegendHead, ringLegendList);

  // -------------------------------------------------------------------------
  // 5. Landmark Architectural Cultural Info Card (Bottom-Left)
  // -------------------------------------------------------------------------
  const infoCard = document.createElement('article');
  infoCard.className = 'bj-info-card bj-glass bj-corner-frame bj-hud-chrome';
  infoCard.setAttribute('aria-live', 'polite');
  infoCard.innerHTML = `
    <div class="bj-info-top">
      <div class="bj-info-badges">
        <span class="bj-info-cat" data-ref="infoCat"></span>
        <span class="bj-info-ring" data-ref="infoRing"></span>
      </div>
      <button type="button" class="bj-icon-close" data-ref="closeInfo" aria-label="关闭地标介绍">×</button>
    </div>
    <div class="bj-info-zh" data-ref="infoZh"></div>
    <div class="bj-info-en" data-ref="infoEn"></div>
    <p class="bj-info-desc" data-ref="infoDesc"></p>
    <div class="bj-info-facts" data-ref="infoFacts"></div>
    <div class="bj-info-actions">
      <button type="button" class="bj-info-fly-btn" data-ref="refocusBtn">重聚焦最佳视角</button>
    </div>
  `;
  root.appendChild(infoCard);

  const infoCatEl = infoCard.querySelector('[data-ref="infoCat"]') as HTMLElement;
  const infoRingEl = infoCard.querySelector('[data-ref="infoRing"]') as HTMLElement;
  const infoZhEl = infoCard.querySelector('[data-ref="infoZh"]') as HTMLElement;
  const infoEnEl = infoCard.querySelector('[data-ref="infoEn"]') as HTMLElement;
  const infoDescEl = infoCard.querySelector('[data-ref="infoDesc"]') as HTMLElement;
  const infoFactsEl = infoCard.querySelector('[data-ref="infoFacts"]') as HTMLElement;
  const closeInfoBtn = infoCard.querySelector('[data-ref="closeInfo"]') as HTMLButtonElement;
  const refocusBtn = infoCard.querySelector('[data-ref="refocusBtn"]') as HTMLButtonElement;

  const closeInfoCard = () => {
    selectedLandmarkId = null;
    infoCard.classList.remove('bj-open');
    labels.setSelectedLandmark(null);
    landmarkListEl.querySelectorAll('.bj-lm-card.bj-selected').forEach((el) => {
      el.classList.remove('bj-selected');
    });
  };

  const openInfoCard = (lm: LandmarkDef) => {
    selectedLandmarkId = lm.id;
    infoCatEl.textContent = CATEGORY_LABELS[lm.category];
    infoRingEl.textContent = lm.ring;
    infoZhEl.textContent = lm.nameZh;
    infoEnEl.textContent = lm.nameEn;
    infoDescEl.textContent = lm.descriptionZh;
    infoFactsEl.innerHTML = lm.facts
      .map((f) => `<div class="bj-info-fact">${f}</div>`)
      .join('');
    infoCard.classList.add('bj-open');
    labels.setSelectedLandmark(lm.id);

    landmarkListEl.querySelectorAll<HTMLElement>('.bj-lm-card').forEach((el) => {
      el.classList.toggle('bj-selected', el.dataset.id === lm.id);
    });
  };

  function selectAndFlyLandmark(lm: LandmarkDef) {
    closeSearchDropdown();
    openInfoCard(lm);
    api.flyToLandmark(lm.id);
  }

  closeInfoBtn.addEventListener('click', closeInfoCard);
  refocusBtn.addEventListener('click', () => {
    if (selectedLandmarkId) {
      api.flyToLandmark(selectedLandmarkId);
    }
  });

  // -------------------------------------------------------------------------
  // 6. Bottom Floating Time, Weather & Season Dock
  // -------------------------------------------------------------------------
  const bottomDock = document.createElement('section');
  bottomDock.className = 'bj-bottom-dock bj-glass bj-hud-chrome';
  bottomDock.setAttribute('aria-label', '时间、天气与季节控制');

  // Time group
  const timeGroup = document.createElement('div');
  timeGroup.className = 'bj-time-group';

  const clockEl = document.createElement('span');
  clockEl.className = 'bj-clock';
  clockEl.textContent = formatClock(latestTelemetry.timeOfDay);

  const cycleBtn = document.createElement('button');
  cycleBtn.type = 'button';
  cycleBtn.className = 'bj-play-btn';
  cycleBtn.title = '自动昼夜流转开关';
  cycleBtn.setAttribute('aria-label', '自动昼夜流转');

  const renderCycleIcon = (playing: boolean) => {
    if (cachedTimeAutoCycle === playing) return;
    cachedTimeAutoCycle = playing;
    cycleBtn.classList.toggle('bj-active', playing);
    cycleBtn.innerHTML = playing
      ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`
      : `<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="7,5 19,12 7,19"/></svg>`;
  };
  renderCycleIcon(latestTelemetry.timeAutoCycle);

  const timeSlider = document.createElement('input');
  timeSlider.type = 'range';
  timeSlider.className = 'bj-time-slider';
  timeSlider.min = '0';
  timeSlider.max = '24';
  timeSlider.step = '0.05';
  timeSlider.value = String(latestTelemetry.timeOfDay);
  timeSlider.setAttribute('aria-label', '昼夜时间滑块');

  const presetGroup = document.createElement('div');
  presetGroup.className = 'bj-pill-group';
  const presetBtns: Array<{ hour: number; btn: HTMLButtonElement }> = [];
  for (const p of TIME_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bj-chip-btn bj-preset-btn';
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      api.setTimeOfDay(p.hour);
      clockEl.textContent = formatClock(p.hour);
      timeSlider.value = String(p.hour);
    });
    presetBtns.push({ hour: p.hour, btn });
    presetGroup.appendChild(btn);
  }

  timeGroup.append(clockEl, cycleBtn, timeSlider, presetGroup);

  const sep1 = document.createElement('span');
  sep1.className = 'bj-sep-v';

  // Weather selector
  const weatherGroup = document.createElement('div');
  weatherGroup.className = 'bj-pill-group';
  const weatherBtns = new Map<WeatherType, HTMLButtonElement>();
  for (const w of WEATHER_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bj-chip-btn';
    btn.innerHTML = `${w.svg}<span>${w.label}</span>`;
    btn.addEventListener('click', () => api.setWeather(w.id));
    weatherBtns.set(w.id, btn);
    weatherGroup.appendChild(btn);
  }

  const sep2 = document.createElement('span');
  sep2.className = 'bj-sep-v';

  // Season selector
  const seasonGroup = document.createElement('div');
  seasonGroup.className = 'bj-pill-group';
  const seasonBtns = new Map<Season, HTMLButtonElement>();
  for (const s of SEASON_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bj-chip-btn bj-season-btn';
    btn.textContent = s.label;
    btn.addEventListener('click', () => api.setSeason(s.id));
    seasonBtns.set(s.id, btn);
    seasonGroup.appendChild(btn);
  }

  bottomDock.append(timeGroup, sep1, weatherGroup, sep2, seasonGroup);
  root.appendChild(bottomDock);

  cycleBtn.addEventListener('click', () => {
    const next = api.toggleTimeAutoCycle();
    renderCycleIcon(next);
  });

  timeSlider.addEventListener('pointerdown', () => {
    sliderDragging = true;
  });
  const endSliderDrag = () => {
    sliderDragging = false;
  };
  timeSlider.addEventListener('pointerup', endSliderDrag);
  timeSlider.addEventListener('pointercancel', endSliderDrag);
  timeSlider.addEventListener('change', endSliderDrag);
  timeSlider.addEventListener('input', () => {
    const val = parseFloat(timeSlider.value);
    if (!Number.isNaN(val)) {
      clockEl.textContent = formatClock(val);
      api.setTimeOfDay(val);
    }
  });

  // -------------------------------------------------------------------------
  // 7. Interactive Beijing Radar Minimap (Bottom-Right)
  // -------------------------------------------------------------------------
  const minimap = createMinimap(api);
  root.appendChild(minimap.element);

  // -------------------------------------------------------------------------
  // 8. Tour Cinema Subtitle Bar & Measure Distance Banner
  // -------------------------------------------------------------------------
  const tourCaptionEl = document.createElement('div');
  tourCaptionEl.className = 'bj-tour-caption bj-hud-chrome';
  tourCaptionEl.innerHTML = `
    <div class="bj-tour-eyebrow">
      <span>电影巡航 · CINEMATIC TOUR</span>
      <button type="button" class="bj-tour-stop-btn" data-ref="stopTourBtn">停止巡航</button>
    </div>
    <div class="bj-tour-title" data-ref="tourTitle"></div>
    <div class="bj-tour-sub" data-ref="tourSub"></div>
  `;
  root.appendChild(tourCaptionEl);

  const tourTitleEl = tourCaptionEl.querySelector('[data-ref="tourTitle"]') as HTMLElement;
  const tourSubEl = tourCaptionEl.querySelector('[data-ref="tourSub"]') as HTMLElement;
  const stopTourBtn = tourCaptionEl.querySelector('[data-ref="stopTourBtn"]') as HTMLButtonElement;
  stopTourBtn.addEventListener('click', () => {
    manualTourCaptionActive = false;
    tourCaptionEl.classList.remove('bj-visible');
    api.stopTour();
  });

  const measureBanner = document.createElement('div');
  measureBanner.className = 'bj-measure-banner bj-hud-chrome';
  measureBanner.innerHTML = `
    <span class="bj-measure-pulse"></span>
    <span data-ref="measureText">点击城市任意两点测距</span>
    <span class="bj-measure-value" data-ref="measureVal" style="display:none"></span>
    <button type="button" class="bj-measure-exit" data-ref="measureExit">退出测距 (Esc)</button>
  `;
  root.appendChild(measureBanner);

  const measureTextEl = measureBanner.querySelector('[data-ref="measureText"]') as HTMLElement;
  const measureValEl = measureBanner.querySelector('[data-ref="measureVal"]') as HTMLElement;
  const measureExitBtn = measureBanner.querySelector('[data-ref="measureExit"]') as HTMLButtonElement;
  measureExitBtn.addEventListener('click', () => {
    api.toggleMeasureMode(false);
  });

  const renderMeasureState = (state: MeasureState) => {
    measureBanner.classList.toggle('bj-visible', state.active);
    measureActionBtn.classList.toggle('bj-active', state.active);
    if (!state.active) return;

    if (state.pointA && state.pointB && state.distanceKm !== null) {
      const km = state.distanceKm;
      measureTextEl.textContent = '实景直线距离';
      measureValEl.style.display = 'inline';
      measureValEl.textContent =
        km >= 1 ? `${km.toFixed(2)} km` : `${Math.round(km * 1000)} m (${km.toFixed(2)} km)`;
    } else if (state.pointA) {
      measureTextEl.textContent = '已标记起点 · 请点击城市任意终点';
      measureValEl.style.display = 'none';
    } else {
      measureTextEl.textContent = '点击城市任意两点测距';
      measureValEl.style.display = 'none';
    }
  };

  // -------------------------------------------------------------------------
  // 9. Imperial Loading Curtain
  // -------------------------------------------------------------------------
  const loadingCurtain = document.createElement('div');
  loadingCurtain.className = 'bj-loading-curtain';
  loadingCurtain.innerHTML = `
    <div class="bj-loading-axis"></div>
    <div class="bj-loading-box">
      <div class="bj-loading-seal">京</div>
      <div class="bj-loading-title">京华全境</div>
      <div class="bj-loading-sub">BEIJING METROPOLIS 3D · 北京三维数字孪生</div>
      <div class="bj-loading-track">
        <div class="bj-loading-fill" data-ref="loadingFill"></div>
      </div>
      <div class="bj-loading-status" data-ref="loadingStatus">正在铺展燕山山脉、中轴皇城与六环天际线…</div>
    </div>
  `;
  mount.appendChild(loadingCurtain);
  const loadingFillEl = loadingCurtain.querySelector('[data-ref="loadingFill"]') as HTMLElement;
  const loadingStatusEl = loadingCurtain.querySelector('[data-ref="loadingStatus"]') as HTMLElement;

  // -------------------------------------------------------------------------
  // 10. Search Logic (Landmarks + Ring Roads + Chang'an Ave)
  // -------------------------------------------------------------------------
  const buildSearchIndex = (query: string): SearchResult[] => {
    const q = query.trim().toLowerCase();
    const results: SearchResult[] = [];

    for (const lm of LANDMARKS) {
      const match =
        !q ||
        lm.nameZh.toLowerCase().includes(q) ||
        lm.nameEn.toLowerCase().includes(q) ||
        lm.ring.toLowerCase().includes(q) ||
        lm.id.toLowerCase().includes(q) ||
        CATEGORY_LABELS[lm.category].includes(q);
      if (match) {
        let color = '#e6b86a';
        if (lm.category === 'imperial') color = '#df4d45';
        else if (lm.category === 'modern') color = '#38bdf8';
        else if (lm.category === 'garden') color = '#34d399';
        else if (lm.category === 'hub') color = '#f59e0b';
        results.push({
          kind: 'landmark',
          id: lm.id,
          zh: lm.nameZh,
          en: lm.nameEn,
          badge: lm.ring.split(' · ')[0],
          color,
          landmark: lm,
        });
      }
    }

    for (const r of RINGS) {
      const match =
        !q ||
        r.nameZh.includes(q) ||
        r.nameEn.toLowerCase().includes(q) ||
        r.id.includes(q) ||
        '环路'.includes(q);
      if (match) {
        results.push({
          kind: 'route',
          id: r.id,
          zh: `${r.nameZh} · 环路驾驶`,
          en: `${r.nameEn} (${r.realLengthKm} km)`,
          badge: `${r.realLengthKm} km`,
          color: r.hexColor,
          routeId: r.id,
        });
      }
    }

    if (!q || '长安街'.includes(q) || 'changan'.includes(q)) {
      results.push({
        kind: 'route',
        id: 'changan',
        zh: '十里长街 · 长安街驾驶',
        en: "Chang'an Avenue Drive",
        badge: '东西主轴',
        color: '#e6b86a',
        routeId: 'changan',
      });
    }

    return results.slice(0, 12);
  };

  const executeSearchResult = (item: SearchResult) => {
    closeSearchDropdown();
    if (item.kind === 'landmark' && item.landmark) {
      selectAndFlyLandmark(item.landmark);
    } else if (item.kind === 'route' && item.routeId) {
      if (item.routeId !== 'changan') {
        api.setLayerToggle('ringOverlay', true);
      }
      api.setRingDriveId(item.routeId);
      api.setCameraMode('ring-drive');
      showToast(`已进入 ${item.zh}`);
    }
  };

  const renderSearchDropdown = () => {
    const q = searchInput.value;
    searchClearBtn.classList.toggle('bj-visible', q.length > 0);
    searchResults = buildSearchIndex(q);
    searchFocusIdx = searchResults.length > 0 ? 0 : -1;

    if (searchResults.length === 0) {
      searchDropdown.innerHTML = `<div class="bj-search-empty">未找到匹配的地标或环路</div>`;
    } else {
      searchDropdown.innerHTML = '';
      searchResults.forEach((item, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `bj-search-item${idx === searchFocusIdx ? ' bj-focused' : ''}`;
        btn.setAttribute('role', 'option');
        btn.innerHTML = `
          <span class="bj-search-item-main">
            <span class="bj-label-cat-dot" style="background:${item.color}"></span>
            <span class="bj-search-item-titles">
              <span class="bj-search-item-zh">${item.zh}</span>
              <span class="bj-search-item-en">${item.en}</span>
            </span>
          </span>
          <span class="bj-search-item-ring">${item.badge}</span>
        `;
        btn.addEventListener('mousedown', (e) => {
          // Keep input focused through mousedown so click always fires reliably
          e.preventDefault();
        });
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          executeSearchResult(item);
        });
        searchDropdown.appendChild(btn);
      });
    }
    searchDropdown.classList.add('bj-open');
  };

  const updateSearchFocus = () => {
    const items = searchDropdown.querySelectorAll<HTMLElement>('.bj-search-item');
    items.forEach((el, idx) => {
      el.classList.toggle('bj-focused', idx === searchFocusIdx);
      if (idx === searchFocusIdx) {
        el.scrollIntoView({ block: 'nearest' });
      }
    });
  };

  searchInput.addEventListener('focus', renderSearchDropdown);
  searchInput.addEventListener('input', renderSearchDropdown);
  searchInput.addEventListener('blur', () => {
    window.setTimeout(() => {
      if (!searchWrap.contains(document.activeElement)) {
        searchDropdown.classList.remove('bj-open');
      }
    }, 150);
  });

  const onDocumentPointerDown = (e: PointerEvent) => {
    if (
      searchDropdown.classList.contains('bj-open') &&
      e.target instanceof Node &&
      !searchWrap.contains(e.target)
    ) {
      closeSearchDropdown();
    }
  };
  document.addEventListener('pointerdown', onDocumentPointerDown);
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (searchResults.length > 0) {
        searchFocusIdx = (searchFocusIdx + 1) % searchResults.length;
        updateSearchFocus();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (searchResults.length > 0) {
        searchFocusIdx = (searchFocusIdx - 1 + searchResults.length) % searchResults.length;
        updateSearchFocus();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (searchFocusIdx >= 0 && searchFocusIdx < searchResults.length) {
        executeSearchResult(searchResults[searchFocusIdx]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      searchDropdown.classList.remove('bj-open');
      searchInput.blur();
    }
  });

  searchClearBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchClearBtn.classList.remove('bj-visible');
    searchInput.focus();
    renderSearchDropdown();
  });

  // -------------------------------------------------------------------------
  // 11. Quick Actions Wiring & Photo Mode
  // -------------------------------------------------------------------------
  const setPhotoMode = (enabled: boolean) => {
    photoMode = enabled;
    root.classList.toggle('bj-photo-mode', photoMode);
    photoActionBtn.classList.toggle('bj-gold-active', photoMode);
    if (photoMode) {
      labels.element.classList.add('bj-hidden');
      closeSearchDropdown();
    } else if (latestTelemetry.layers.labels) {
      labels.element.classList.remove('bj-hidden');
    }
  };

  photoExitBtn.addEventListener('click', () => setPhotoMode(false));

  const renderAudioIcon = (enabled: boolean) => {
    if (cachedAudioEnabled === enabled) return;
    cachedAudioEnabled = enabled;
    audioActionBtn.classList.toggle('bj-gold-active', enabled);
    audioIconSvg.innerHTML = enabled
      ? `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>`
      : `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="22" y1="9" x2="16" y2="15"></line><line x1="16" y1="9" x2="22" y2="15"></line>`;
  };

  tourActionBtn.addEventListener('click', () => {
    closeSearchDropdown();
    if (latestTelemetry.tourActive) {
      api.stopTour();
      showToast('已退出电影巡航');
    } else {
      closeInfoCard();
      api.startTour();
      showToast('开启北京十景电影巡航');
    }
  });

  measureActionBtn.addEventListener('click', () => {
    closeSearchDropdown();
    const active = api.toggleMeasureMode();
    renderMeasureState({
      active,
      pointA: null,
      pointB: null,
      distanceKm: null,
    });
  });

  snapshotActionBtn.addEventListener('click', () => {
    api.captureSnapshot();
    flashEl.classList.remove('bj-flash');
    void flashEl.offsetWidth;
    flashEl.classList.add('bj-flash');
    showToast('已保存京华高清 PNG 实景截图');
  });

  audioActionBtn.addEventListener('click', () => {
    const enabled = api.toggleAudio();
    renderAudioIcon(enabled);
    showToast(enabled ? '京城环绕声景已开启' : '声景已静音');
  });

  photoActionBtn.addEventListener('click', () => {
    setPhotoMode(!photoMode);
  });

  qualityActionBtn.addEventListener('click', () => {
    const idx = QUALITY_ORDER.indexOf(latestTelemetry.quality);
    const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
    api.setQuality(next);
    qualityValEl.textContent = QUALITY_LABELS[next];
    showToast(`渲染画质已切换：${QUALITY_LABELS[next]}`);
  });

  // -------------------------------------------------------------------------
  // 12. Global Keyboard Shortcuts (guarded against input focus!)
  // -------------------------------------------------------------------------
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingElement(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      setPhotoMode(!photoMode);
    } else if (e.code === 'Space') {
      e.preventDefault();
      closeSearchDropdown();
      if (latestTelemetry.tourActive) {
        api.stopTour();
        showToast('已退出电影巡航');
      } else {
        closeInfoCard();
        api.startTour();
        showToast('开启北京十景电影巡航');
      }
    } else if (e.key === 'Escape') {
      if (latestTelemetry.measureActive) {
        api.toggleMeasureMode(false);
      } else if (photoMode) {
        setPhotoMode(false);
      } else if (selectedLandmarkId) {
        closeInfoCard();
      } else if (drawerOpen) {
        setDrawerOpen(false);
      }
    }
  };
  window.addEventListener('keydown', onKeyDown);

  // -------------------------------------------------------------------------
  // 13. Engine Subscriptions & Sync Function
  // -------------------------------------------------------------------------
  const syncControlsFromTelemetry = (t: TelemetryData) => {
    // Action bar buttons
    tourActionBtn.classList.toggle('bj-active', t.tourActive);
    measureActionBtn.classList.toggle('bj-active', t.measureActive);
    renderAudioIcon(t.audioEnabled);
    qualityValEl.textContent = QUALITY_LABELS[t.quality];
    renderCycleIcon(t.timeAutoCycle);

    // Close search dropdown if tour or measure activates externally
    if ((t.tourActive || t.measureActive) && searchDropdown.classList.contains('bj-open')) {
      closeSearchDropdown();
    }

    // Measure banner fallback sync if engine turns off measure mode
    if (!t.measureActive && measureBanner.classList.contains('bj-visible')) {
      measureBanner.classList.remove('bj-visible');
    }

    // Time slider & preset highlight
    const clockStr = formatClock(t.timeOfDay);
    if (!sliderDragging) {
      if (clockStr !== cachedClock) {
        cachedClock = clockStr;
        clockEl.textContent = clockStr;
      }
      const sliderStr = t.timeOfDay.toFixed(2);
      if (sliderStr !== cachedSliderVal) {
        cachedSliderVal = sliderStr;
        timeSlider.value = sliderStr;
      }
    }

    for (const p of presetBtns) {
      const diff = Math.min(
        Math.abs(t.timeOfDay - p.hour),
        24 - Math.abs(t.timeOfDay - p.hour)
      );
      p.btn.classList.toggle('bj-active', diff < 0.85);
    }

    // Weather & season buttons
    weatherBtns.forEach((btn, key) => {
      btn.classList.toggle('bj-active', key === t.weather);
    });
    seasonBtns.forEach((btn, key) => {
      btn.classList.toggle('bj-active', key === t.season);
    });

    // Camera modes & drive route buttons
    for (const card of modeCards) {
      const m = card.dataset.mode as CameraMode;
      const isActive = m === 'tour' ? t.tourActive || t.cameraMode === 'tour' : t.cameraMode === m;
      card.classList.toggle('bj-active', isActive);
      const pill = card.querySelector(`[data-mode-pill="${m}"]`);
      if (pill) {
        if (m === 'free') pill.textContent = isActive ? '运行中' : '切换';
        else if (m === 'tour') pill.textContent = isActive ? '巡航中' : '10景连航';
        else if (m === 'ring-drive') pill.textContent = isActive ? '驾驶中' : '车载视角';
        else if (m === 'subway-xray') pill.textContent = isActive ? '透视中' : '地下8线';
      }
    }

    routeButtons.forEach((btn, id) => {
      btn.classList.toggle('bj-active', t.cameraMode === 'ring-drive' && t.ringDriveId === id);
    });

    // Layer toggles
    layerRows.forEach((row, key) => {
      const expected = String(t.layers[key]);
      if (row.getAttribute('aria-checked') !== expected) {
        row.setAttribute('aria-checked', expected);
      }
    });

    // Tour subtitle caption sync
    if (t.tourActive && (t.tourTitle || t.tourSubtitle)) {
      const key = `${t.tourTitle}|${t.tourSubtitle}`;
      if (key !== cachedTourKey) {
        cachedTourKey = key;
        tourTitleEl.textContent = t.tourTitle;
        tourSubEl.textContent = t.tourSubtitle;
      }
      tourCaptionEl.classList.add('bj-visible');
    } else if (!t.tourActive && !manualTourCaptionActive) {
      tourCaptionEl.classList.remove('bj-visible');
      cachedTourKey = '';
    }
  };

  const unsubMeasure = api.onMeasureUpdate(renderMeasureState);
  const unsubTelemetry = api.onTelemetry((t) => {
    latestTelemetry = t;
    syncControlsFromTelemetry(t);
  });

  // Initial hydrate
  syncControlsFromTelemetry(latestTelemetry);

  // -------------------------------------------------------------------------
  // 14. Public UIHandle Methods
  // -------------------------------------------------------------------------
  const update = (telemetry: TelemetryData, camera: THREE.PerspectiveCamera) => {
    latestTelemetry = telemetry;

    // 1. Update 3D spatial labels & minimap smoothly every frame
    const showLabels = telemetry.layers.labels && !photoMode;
    labels.update(camera, showLabels);
    minimap.update(telemetry);

    // 2. Throttle numeric telemetry DOM updates (~8 Hz) for silky 60fps performance
    const now = performance.now();
    if (now - lastDomUpdateMs >= 120) {
      lastDomUpdateMs = now;

      if (telemetry.zoneLabel !== cachedZone) {
        cachedZone = telemetry.zoneLabel;
        zoneEl.textContent = cachedZone;
      }

      const altStr = `${Math.max(0, Math.round(telemetry.altitudeM))}m`;
      if (altStr !== cachedAlt) {
        cachedAlt = altStr;
        altEl.textContent = altStr;
      }

      const coordStr = formatCoords(telemetry.cameraX, telemetry.cameraZ);
      if (coordStr !== cachedCoords) {
        cachedCoords = coordStr;
        coordsEl.textContent = coordStr;
      }

      const fpsNum = Math.round(telemetry.fps);
      const fpsStr = `${fpsNum} FPS`;
      if (fpsStr !== cachedFps) {
        cachedFps = fpsStr;
        fpsEl.textContent = fpsStr;
        fpsDotEl.style.background =
          fpsNum >= 45 ? '#34d399' : fpsNum >= 25 ? '#e6b86a' : '#df4d45';
      }

      syncControlsFromTelemetry(telemetry);
    }
  };

  const setLoadingProgress = (progress: number, message: string) => {
    const pct = Math.max(4, Math.min(100, Math.round(progress * 100)));
    loadingFillEl.style.width = `${pct}%`;
    if (message) {
      loadingStatusEl.textContent = message;
    }
  };

  const hideLoading = () => {
    loadingFillEl.style.width = '100%';
    loadingStatusEl.textContent = '京华盛景已就绪';
    window.setTimeout(() => {
      loadingCurtain.classList.add('bj-fade-out');
      window.setTimeout(() => {
        loadingCurtain.remove();
      }, 800);
    }, 180);
  };

  const showTourCaption = (title: string, subtitle: string) => {
    if (!title && !subtitle) {
      manualTourCaptionActive = false;
      tourCaptionEl.classList.remove('bj-visible');
      return;
    }
    manualTourCaptionActive = true;
    tourTitleEl.textContent = title;
    tourSubEl.textContent = subtitle;
    cachedTourKey = `${title}|${subtitle}`;
    tourCaptionEl.classList.add('bj-visible');
  };

  const destroy = () => {
    window.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('pointerdown', onDocumentPointerDown);
    unsubMeasure();
    unsubTelemetry();
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    minimap.destroy();
    labels.destroy();
    root.remove();
    flashEl.remove();
    loadingCurtain.remove();
  };

  return {
    update,
    setLoadingProgress,
    hideLoading,
    showTourCaption,
    destroy,
  };
}

import type {
  HUDState,
  PhotoFilterPreset,
  PhotoModeState,
  WeatherPresetId,
} from '../types';
import type { UICallbacks } from './HUD';

export type UILang = 'zh' | 'en';

interface FilterMeta {
  id: PhotoFilterPreset;
  zh: string;
  en: string;
  swatch: string;
}

const PHOTO_FILTERS: FilterMeta[] = [
  { id: 'none', zh: '原片直出', en: 'Natural', swatch: 'linear-gradient(135deg,#d8e4ff,#64748b)' },
  { id: 'tokyo_neon', zh: '东京霓虹', en: 'Tokyo Neon', swatch: 'linear-gradient(135deg,#ff2e88,#00e5ff)' },
  { id: 'fuji_film', zh: '富士胶片', en: 'Fuji Film', swatch: 'linear-gradient(135deg,#2dd4bf,#f59e0b)' },
  { id: 'cyber_noir', zh: '赛博暗影', en: 'Cyber Noir', swatch: 'linear-gradient(135deg,#1e293b,#38bdf8)' },
  { id: 'sakura_dream', zh: '樱花梦境', en: 'Sakura Dream', swatch: 'linear-gradient(135deg,#ff9ebb,#fde68a)' },
  { id: 'golden_hour', zh: '黄金时刻', en: 'Golden Hour', swatch: 'linear-gradient(135deg,#f97316,#facc15)' },
];

const WEATHER_LIST: Array<{ id: WeatherPresetId; icon: string; zh: string; en: string }> = [
  { id: 'sakura_sunset', icon: '🌸', zh: '樱花日落', en: 'Sakura Sunset' },
  { id: 'midnight_rain', icon: '🌧', zh: '午夜暴雨', en: 'Midnight Rain' },
  { id: 'fuji_dawn', icon: '🌅', zh: '富士破晓', en: 'Fuji Dawn' },
  { id: 'alpine_noon', icon: '☀️', zh: '晴空正午', en: 'Alpine Noon' },
  { id: 'cyber_typhoon', icon: '⚡', zh: '赛博台风', en: 'Cyber Typhoon' },
];

function formatHour(hour: number | null, lang: UILang): string {
  if (hour === null) return lang === 'zh' ? '跟随天气' : 'AUTO';
  const wrapped = ((hour % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export class PhotoModeUI {
  public readonly el: HTMLElement;
  private readonly callbacks: UICallbacks;
  private lang: UILang = 'zh';
  private lastPhoto: PhotoModeState | null = null;
  private lastWeather: WeatherPresetId = 'sakura_sunset';

  private readonly gridEl: HTMLElement;
  private readonly topbarEl: HTMLElement;
  private readonly hintsEl: HTMLElement;
  private readonly panelEl: HTMLElement;
  private readonly restoreBtn: HTMLButtonElement;
  private readonly shutterEl: HTMLElement;

  // Dynamic text nodes & inputs
  private readonly titleEl: HTMLElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly hintsTextEl: HTMLElement;
  private readonly panelHeadTitle: HTMLElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly hideBtn: HTMLButtonElement;
  private readonly captureBtn: HTMLButtonElement;

  private readonly sliders = new Map<
    string,
    { input: HTMLInputElement; valEl: HTMLElement; lblEl: HTMLElement }
  >();
  private readonly filterBtns = new Map<PhotoFilterPreset, HTMLButtonElement>();
  private readonly weatherBtns = new Map<WeatherPresetId, HTMLButtonElement>();
  private readonly gridSwitch: HTMLButtonElement;
  private readonly gridToggleLbl: HTMLElement;
  private readonly timeAutoBtn: HTMLButtonElement;
  private readonly sectionHeaders: Array<{ el: HTMLElement; zh: string; en: string }> = [];

  constructor(callbacks: UICallbacks) {
    this.callbacks = callbacks;

    this.el = document.createElement('div');
    this.el.className = 'hz-photo hz-hidden';

    // 1. Rule-of-thirds composition grid
    this.gridEl = document.createElement('div');
    this.gridEl.className = 'hz-photo-grid';
    this.gridEl.innerHTML = `
      <div class="hz-photo-grid-line v1"></div>
      <div class="hz-photo-grid-line v2"></div>
      <div class="hz-photo-grid-line h1"></div>
      <div class="hz-photo-grid-line h2"></div>
      <div class="hz-photo-crosshair"></div>
    `;
    this.el.appendChild(this.gridEl);

    // 2. Top-left compact title & exit
    this.topbarEl = document.createElement('div');
    this.topbarEl.className = 'hz-photo-topbar hz-glass';

    this.titleEl = document.createElement('div');
    this.titleEl.style.fontWeight = '800';
    this.titleEl.style.letterSpacing = '0.1em';
    this.titleEl.style.fontSize = '14px';

    this.backBtn = document.createElement('button');
    this.backBtn.className = 'hz-btn-secondary';
    this.backBtn.style.padding = '5px 12px';
    this.backBtn.style.fontSize = '11px';
    this.backBtn.addEventListener('click', () => this.callbacks.onCloseOverlay());

    this.topbarEl.append(this.titleEl, this.backBtn);
    this.el.appendChild(this.topbarEl);

    // 3. Bottom-left drone camera control hints
    this.hintsEl = document.createElement('div');
    this.hintsEl.className = 'hz-photo-hints hz-glass';
    this.hintsTextEl = document.createElement('span');
    this.hintsEl.appendChild(this.hintsTextEl);
    this.el.appendChild(this.hintsEl);

    // 4. Right Photo Studio Side Panel
    this.panelEl = document.createElement('aside');
    this.panelEl.className = 'hz-photo-panel hz-glass-deep';

    const head = document.createElement('div');
    head.className = 'hz-photo-panel-head';

    this.panelHeadTitle = document.createElement('span');
    this.panelHeadTitle.style.fontWeight = '800';
    this.panelHeadTitle.style.letterSpacing = '0.12em';
    this.panelHeadTitle.style.fontSize = '13px';

    this.resetBtn = document.createElement('button');
    this.resetBtn.className = 'hz-pill-btn';
    this.resetBtn.style.padding = '4px 9px';
    this.resetBtn.style.fontSize = '11px';
    this.resetBtn.addEventListener('click', () => {
      this.callbacks.onUpdatePhotoState({
        fov: 50,
        roll: 0,
        exposure: 1.0,
        contrast: 1.0,
        saturation: 1.05,
        vignette: 0.25,
        bloomBoost: 0.35,
        filterPreset: 'none',
        timeOfDayOverride: null,
        weatherOverride: null,
      });
    });

    head.append(this.panelHeadTitle, this.resetBtn);
    this.panelEl.appendChild(head);

    const scroll = document.createElement('div');
    scroll.className = 'hz-drawer-scroll';

    // Camera optics section
    scroll.appendChild(this.makeSection('镜头光学', 'CAMERA OPTICS'));
    scroll.appendChild(
      this.makeSlider('fov', '焦段视野', 'FOV', 25, 95, 1, (v) =>
        this.callbacks.onUpdatePhotoState({ fov: v })
      )
    );
    scroll.appendChild(
      this.makeSlider('roll', '镜头倾角', 'ROLL / TILT', -45, 45, 1, (v) =>
        this.callbacks.onUpdatePhotoState({ roll: v })
      )
    );

    // Color grading section
    scroll.appendChild(this.makeSection('电影调色', 'COLOR & LENS'));
    scroll.appendChild(
      this.makeSlider('exposure', '曝光度', 'EXPOSURE', 0.45, 2.0, 0.05, (v) =>
        this.callbacks.onUpdatePhotoState({ exposure: v })
      )
    );
    scroll.appendChild(
      this.makeSlider('contrast', '对比度', 'CONTRAST', 0.6, 1.65, 0.05, (v) =>
        this.callbacks.onUpdatePhotoState({ contrast: v })
      )
    );
    scroll.appendChild(
      this.makeSlider('saturation', '饱和度', 'SATURATION', 0, 2.0, 0.05, (v) =>
        this.callbacks.onUpdatePhotoState({ saturation: v })
      )
    );
    scroll.appendChild(
      this.makeSlider('vignette', '暗角强度', 'VIGNETTE', 0, 1.0, 0.05, (v) =>
        this.callbacks.onUpdatePhotoState({ vignette: v })
      )
    );
    scroll.appendChild(
      this.makeSlider('bloomBoost', '辉光增强', 'BLOOM BOOST', 0, 2.0, 0.05, (v) =>
        this.callbacks.onUpdatePhotoState({ bloomBoost: v })
      )
    );

    // Film Filter Presets
    scroll.appendChild(this.makeSection('胶片滤镜', 'FILM PRESETS'));
    const filterGrid = document.createElement('div');
    filterGrid.className = 'hz-photo-filters';
    for (const f of PHOTO_FILTERS) {
      const btn = document.createElement('button');
      btn.className = 'hz-filter-btn';
      btn.innerHTML = `<span class="hz-filter-dot" style="background:${f.swatch}"></span><span class="hz-filter-lbl"></span>`;
      btn.addEventListener('click', () =>
        this.callbacks.onUpdatePhotoState({ filterPreset: f.id })
      );
      this.filterBtns.set(f.id, btn);
      filterGrid.appendChild(btn);
    }
    scroll.appendChild(filterGrid);

    // Atmosphere: Time of Day + Weather
    scroll.appendChild(this.makeSection('天光与气象', 'TIME & WEATHER'));

    const timeWrap = this.makeSlider('timeOfDay', '时间调节', 'TIME', 0, 24, 0.25, (v) =>
      this.callbacks.onUpdatePhotoState({ timeOfDayOverride: v })
    );
    this.timeAutoBtn = document.createElement('button');
    this.timeAutoBtn.className = 'hz-pill-btn';
    this.timeAutoBtn.style.padding = '1px 6px';
    this.timeAutoBtn.style.fontSize = '9.5px';
    this.timeAutoBtn.addEventListener('click', () =>
      this.callbacks.onUpdatePhotoState({ timeOfDayOverride: null })
    );
    const timeHead = timeWrap.querySelector('.hz-slider-head');
    if (timeHead) {
      timeHead.appendChild(this.timeAutoBtn);
    } else {
      timeWrap.appendChild(this.timeAutoBtn);
    }
    scroll.appendChild(timeWrap);

    const weatherGrid = document.createElement('div');
    weatherGrid.className = 'hz-weather-grid';
    for (const w of WEATHER_LIST) {
      const btn = document.createElement('button');
      btn.className = 'hz-weather-btn';
      btn.addEventListener('click', () => {
        this.callbacks.onUpdatePhotoState({ weatherOverride: w.id });
      });
      this.weatherBtns.set(w.id, btn);
      weatherGrid.appendChild(btn);
    }
    scroll.appendChild(weatherGrid);

    // Composition Grid Toggle
    const gridRow = document.createElement('div');
    gridRow.className = 'hz-toggle-row';
    this.gridToggleLbl = document.createElement('span');
    this.gridSwitch = document.createElement('button');
    this.gridSwitch.className = 'hz-switch';
    this.gridSwitch.addEventListener('click', () => {
      const next = !(this.lastPhoto?.showRuleOfThirds ?? true);
      this.callbacks.onUpdatePhotoState({ showRuleOfThirds: next });
    });
    gridRow.append(this.gridToggleLbl, this.gridSwitch);
    scroll.appendChild(gridRow);

    this.panelEl.appendChild(scroll);

    // Footer Actions: Hide HUD + Capture PNG
    const footer = document.createElement('div');
    footer.className = 'hz-photo-footer';

    this.hideBtn = document.createElement('button');
    this.hideBtn.className = 'hz-btn-secondary';
    this.hideBtn.addEventListener('click', () =>
      this.callbacks.onUpdatePhotoState({ hideHud: true })
    );

    this.captureBtn = document.createElement('button');
    this.captureBtn.className = 'hz-btn-primary';
    this.captureBtn.addEventListener('click', () => this.triggerCapture());

    footer.append(this.hideBtn, this.captureBtn);
    this.panelEl.appendChild(footer);
    this.el.appendChild(this.panelEl);

    // 5. Minimal Restore UI pill when hideHud is active
    this.restoreBtn = document.createElement('button');
    this.restoreBtn.className = 'hz-pill-btn hz-photo-restore hz-hidden';
    this.restoreBtn.addEventListener('click', () =>
      this.callbacks.onUpdatePhotoState({ hideHud: false })
    );
    this.el.appendChild(this.restoreBtn);

    // 6. Camera shutter flash layer
    this.shutterEl = document.createElement('div');
    this.shutterEl.className = 'hz-shutter-flash';
    this.el.appendChild(this.shutterEl);

    this.applyLanguage();
  }

  private makeSection(zh: string, en: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'hz-section-title';
    this.sectionHeaders.push({ el, zh, en });
    return el;
  }

  private makeSlider(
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
    input.addEventListener('input', () => {
      onChange(parseFloat(input.value));
    });

    wrap.append(head, input);
    this.sliders.set(key, { input, valEl, lblEl });
    return wrap;
  }

  private triggerCapture(): void {
    // Briefly hide restore button / flash AFTER capture callback finishes synchronous toDataURL
    this.callbacks.onCapturePhoto();
    this.shutterEl.classList.remove('fire');
    void this.shutterEl.offsetWidth;
    this.shutterEl.classList.add('fire');
  }

  public setLanguage(lang: UILang): void {
    if (this.lang === lang) return;
    this.lang = lang;
    this.applyLanguage();
    if (this.lastPhoto) {
      this.syncPhotoState(this.lastPhoto, this.lastWeather, true);
    }
  }

  private applyLanguage(): void {
    const zh = this.lang === 'zh';
    this.titleEl.textContent = zh ? '照片模式 · PHOTO STUDIO' : 'FORZA PHOTO STUDIO';
    this.backBtn.textContent = zh ? '[ESC] 返回驾驶' : '[ESC] EXIT';
    this.hintsTextEl.textContent = zh
      ? 'WASD 飞行移动 · 鼠标拖拽旋转镜头 · Q/E 升降高度 · 滚轮缩放'
      : 'WASD Fly · Drag Orbit · Q/E Elevate · Scroll Zoom';
    this.panelHeadTitle.textContent = zh ? '大师摄影参数' : 'CAMERA CONTROLS';
    this.resetBtn.textContent = zh ? '重置' : 'RESET';
    this.gridToggleLbl.textContent = zh ? '九宫格构图辅助线' : 'Rule of Thirds Grid';
    this.timeAutoBtn.textContent = zh ? '自动' : 'AUTO';
    this.hideBtn.textContent = zh ? '[H] 隐藏界面' : '[H] HIDE HUD';
    this.captureBtn.textContent = zh ? '📷 拍摄高清大片 · CAPTURE PNG' : '📷 CAPTURE 4K PNG';
    this.restoreBtn.textContent = zh ? '[H] 显示摄影面板' : '[H] SHOW STUDIO UI';

    for (const sec of this.sectionHeaders) {
      sec.el.textContent = zh ? `${sec.zh} · ${sec.en}` : sec.en;
    }
    for (const [, s] of this.sliders) {
      s.lblEl.textContent = zh ? `${s.lblEl.dataset.zh} ${s.lblEl.dataset.en}` : s.lblEl.dataset.en ?? '';
    }
    for (const f of PHOTO_FILTERS) {
      const btn = this.filterBtns.get(f.id);
      const lbl = btn?.querySelector('.hz-filter-lbl');
      if (lbl) lbl.textContent = zh ? f.zh : f.en;
    }
    for (const w of WEATHER_LIST) {
      const btn = this.weatherBtns.get(w.id);
      if (btn) btn.textContent = `${w.icon} ${zh ? w.zh : w.en}`;
    }
  }

  public update(state: HUDState): void {
    const visible = state.mode === 'photo';
    this.el.classList.toggle('hz-hidden', !visible);
    if (!visible) return;
    this.syncPhotoState(state.photo, state.weather, false);
  }

  private syncPhotoState(
    photo: PhotoModeState,
    weather: WeatherPresetId,
    force: boolean
  ): void {
    this.lastPhoto = photo;
    this.lastWeather = weather;

    const hide = photo.hideHud;
    this.topbarEl.classList.toggle('hz-hidden', hide);
    this.hintsEl.classList.toggle('hz-hidden', hide);
    this.panelEl.classList.toggle('hz-hidden', hide);
    this.restoreBtn.classList.toggle('hz-hidden', !hide);
    this.gridEl.classList.toggle('hz-hidden', hide || !photo.showRuleOfThirds);

    this.gridSwitch.classList.toggle('on', photo.showRuleOfThirds);

    this.syncSlider('fov', photo.fov, `${Math.round(photo.fov)}°`, force);
    this.syncSlider('roll', photo.roll, `${photo.roll > 0 ? '+' : ''}${Math.round(photo.roll)}°`, force);
    this.syncSlider('exposure', photo.exposure, photo.exposure.toFixed(2), force);
    this.syncSlider('contrast', photo.contrast, photo.contrast.toFixed(2), force);
    this.syncSlider('saturation', photo.saturation, `${Math.round(photo.saturation * 100)}%`, force);
    this.syncSlider('vignette', photo.vignette, `${Math.round(photo.vignette * 100)}%`, force);
    this.syncSlider('bloomBoost', photo.bloomBoost, `${Math.round(photo.bloomBoost * 100)}%`, force);
    this.syncSlider(
      'timeOfDay',
      photo.timeOfDayOverride ?? 17.5,
      formatHour(photo.timeOfDayOverride, this.lang),
      force
    );

    for (const [id, btn] of this.filterBtns) {
      btn.classList.toggle('active', photo.filterPreset === id);
    }
    const activeWeather = photo.weatherOverride ?? weather;
    for (const [id, btn] of this.weatherBtns) {
      btn.classList.toggle('active', activeWeather === id);
    }
  }

  private syncSlider(key: string, value: number, display: string, force: boolean): void {
    const s = this.sliders.get(key);
    if (!s) return;
    if (s.valEl.textContent !== display) {
      s.valEl.textContent = display;
    }
    if (force || document.activeElement !== s.input) {
      const str = String(value);
      if (s.input.value !== str) s.input.value = str;
    }
  }

  public dispose(): void {
    this.el.remove();
  }
}

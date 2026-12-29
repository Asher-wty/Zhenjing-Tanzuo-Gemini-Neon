import * as THREE from 'three';
import type { LandmarkDef } from '../core/types';
import { LANDMARKS } from '../core/worldConfig';

export interface LabelsHandle {
  element: HTMLElement;
  update(camera: THREE.PerspectiveCamera, visible: boolean): void;
  setSelectedLandmark(landmarkId: string | null): void;
  destroy(): void;
}

interface LabelEntry {
  landmark: LandmarkDef;
  el: HTMLButtonElement;
  elevOffset: number;
  estWidth: number;
  visible: boolean;
  lastX: number;
  lastY: number;
  lastOpacity: number;
}

interface Candidate {
  entry: LabelEntry;
  sx: number;
  sy: number;
  dist: number;
  priority: number;
  selected: boolean;
}

interface Box2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function getElevationOffset(lm: LandmarkDef): number {
  switch (lm.id) {
    case 'china-zun':
      return 126;
    case 'cctv-tower':
      return 92;
    case 'cctv-hq':
      return 74;
    case 'olympic-tower':
      return 72;
    case 'guomao-cbd':
      return 86;
    case 'wangjing-soho':
      return 58;
    case 'forbidden-city':
      return 34;
    case 'temple-of-heaven':
      return 34;
    case 'summer-palace':
      return 54;
    case 'great-wall-badaling':
    case 'great-wall-mutianyu':
    case 'juyongguan':
      return 28;
    default:
      if (lm.category === 'modern') return 42;
      if (lm.category === 'imperial') return 26;
      return 24;
  }
}

function getMaxDistance(priority: 1 | 2 | 3): number {
  if (priority === 1) return 5800;
  if (priority === 2) return 3200;
  return 1850;
}

export function createLabels(
  onSelectLandmark: (landmark: LandmarkDef) => void
): LabelsHandle {
  const layer = document.createElement('div');
  layer.className = 'bj-labels-layer';
  layer.setAttribute('aria-label', '3D 空间地标标注');

  const entries: LabelEntry[] = [];
  const clickHandlers: Array<{ el: HTMLButtonElement; fn: (e: MouseEvent) => void }> = [];
  let selectedId: string | null = null;
  let layerHidden = false;

  for (const lm of LANDMARKS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bj-label-pin';
    btn.dataset.id = lm.id;
    btn.dataset.category = lm.category;
    btn.dataset.priority = String(lm.priority);
    btn.style.display = 'none';
    btn.setAttribute('aria-label', `飞往${lm.nameZh}`);

    const inner = document.createElement('span');
    inner.className = 'bj-label-inner';

    const tag = document.createElement('span');
    tag.className = 'bj-label-tag';

    const dot = document.createElement('span');
    dot.className = 'bj-label-cat-dot';

    const text = document.createElement('span');
    text.textContent = lm.nameZh;

    const stem = document.createElement('span');
    stem.className = 'bj-label-stem';

    const anchor = document.createElement('span');
    anchor.className = 'bj-label-anchor';

    tag.append(dot, text);
    inner.append(tag, stem, anchor);
    btn.appendChild(inner);
    layer.appendChild(btn);

    const onClick = (e: MouseEvent) => {
      e.stopPropagation();
      onSelectLandmark(lm);
    };
    btn.addEventListener('click', onClick);
    clickHandlers.push({ el: btn, fn: onClick });

    entries.push({
      landmark: lm,
      el: btn,
      elevOffset: getElevationOffset(lm),
      estWidth: Math.min(184, lm.nameZh.length * 13 + 34),
      visible: false,
      lastX: -9999,
      lastY: -9999,
      lastOpacity: -1,
    });
  }

  // Reusable projection vector (zero per-frame heap allocation)
  const projVec = new THREE.Vector3();
  const candidates: Candidate[] = [];
  const acceptedBoxes: Box2D[] = [];

  const setSelectedLandmark = (landmarkId: string | null) => {
    selectedId = landmarkId;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      e.el.classList.toggle('bj-selected', e.landmark.id === selectedId);
    }
  };

  const update = (camera: THREE.PerspectiveCamera, visible: boolean) => {
    if (!visible) {
      if (!layerHidden) {
        layerHidden = true;
        layer.classList.add('bj-hidden');
      }
      return;
    }

    if (layerHidden) {
      layerHidden = false;
      layer.classList.remove('bj-hidden');
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw <= 0 || vh <= 0) return;

    candidates.length = 0;
    const camPos = camera.position;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const lm = entry.landmark;
      const isSelected = lm.id === selectedId;

      projVec.set(lm.position[0], lm.position[1] + entry.elevOffset, lm.position[2]);
      const dist = projVec.distanceTo(camPos);

      if (!isSelected && (dist < 26 || dist > getMaxDistance(lm.priority))) {
        continue;
      }

      projVec.project(camera);

      // Behind camera or outside clip frustum
      if (projVec.z < -1 || projVec.z > 1) continue;
      if (projVec.x < -0.96 || projVec.x > 0.96 || projVec.y < -0.92 || projVec.y > 0.9) {
        continue;
      }

      const sx = (projVec.x * 0.5 + 0.5) * vw;
      const sy = (-projVec.y * 0.5 + 0.5) * vh;

      // Pin pill + stem extends ~44px upward and halfWidth left/right from (sx, sy).
      // Keep cleanly clear of top HUD bar, bottom dock, left rail, and bottom-right minimap.
      const halfLabelW = entry.estWidth * 0.5;
      if (sy < 118 || sy > vh - 96) continue;
      if (sx < Math.max(90, halfLabelW + 14) || sx > vw - Math.max(24, halfLabelW + 14)) continue;
      if (sx < 84 + halfLabelW && sy < 268) continue;
      if ((sx > vw - 265 || sx + halfLabelW > vw - 240) && sy > vh - 295) continue;

      candidates.push({
        entry,
        sx,
        sy,
        dist,
        priority: lm.priority,
        selected: isSelected,
      });
    }

    // Sort: selected first, then priority (1 -> 2 -> 3), then nearest distance
    candidates.sort((a, b) => {
      if (a.selected !== b.selected) return a.selected ? -1 : 1;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.dist - b.dist;
    });

    acceptedBoxes.length = 0;
    const acceptedSet = new Set<LabelEntry>();
    const MAX_LABELS = 14;
    const PAD_X = 8;
    const PAD_Y = 7;
    const LABEL_H = 38;

    for (let i = 0; i < candidates.length && acceptedSet.size < MAX_LABELS; i++) {
      const c = candidates[i];
      const halfW = c.entry.estWidth * 0.5 + PAD_X;
      const box: Box2D = {
        x1: c.sx - halfW,
        y1: c.sy - LABEL_H - PAD_Y,
        x2: c.sx + halfW,
        y2: c.sy + PAD_Y,
      };

      let collides = false;
      for (let j = 0; j < acceptedBoxes.length; j++) {
        const b = acceptedBoxes[j];
        if (box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1) {
          collides = true;
          break;
        }
      }

      if (collides && !c.selected) continue;

      acceptedBoxes.push(box);
      acceptedSet.add(c.entry);

      const maxD = getMaxDistance(c.entry.landmark.priority);
      const fadeStart = maxD * 0.72;
      let opacity = 1;
      if (!c.selected && c.dist > fadeStart) {
        opacity = Math.max(0.28, 1 - (c.dist - fadeStart) / (maxD - fadeStart));
      }

      const rx = Math.round(c.sx * 2) * 0.5;
      const ry = Math.round(c.sy * 2) * 0.5;
      const ro = Math.round(opacity * 20) / 20;

      if (!c.entry.visible) {
        c.entry.visible = true;
        c.entry.el.style.display = 'flex';
      }
      if (Math.abs(rx - c.entry.lastX) >= 0.4 || Math.abs(ry - c.entry.lastY) >= 0.4) {
        c.entry.lastX = rx;
        c.entry.lastY = ry;
        c.entry.el.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      }
      if (ro !== c.entry.lastOpacity) {
        c.entry.lastOpacity = ro;
        c.entry.el.style.opacity = String(ro);
      }
    }

    // Hide any previously shown labels that were culled or decluttered
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.visible && !acceptedSet.has(entry)) {
        entry.visible = false;
        entry.el.style.display = 'none';
      }
    }
  };

  const destroy = () => {
    for (const { el, fn } of clickHandlers) {
      el.removeEventListener('click', fn);
    }
    layer.remove();
  };

  return {
    element: layer,
    update,
    setSelectedLandmark,
    destroy,
  };
}

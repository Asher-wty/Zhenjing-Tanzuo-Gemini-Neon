import type { EngineAPI, TelemetryData } from '../core/types';
import {
  LANDMARKS,
  LAKES,
  RINGS,
  getGreatWallSpine,
  getGreatWallSpur,
  getRingPolyline,
  getTerrainHeight,
  getZoneLabel,
} from '../core/worldConfig';

const MAP_SIZE = 210;
const WORLD_CENTER_X = 0;
const WORLD_CENTER_Z = -240;
const WORLD_HALF_EXTENT = 2380;

export interface MinimapHandle {
  element: HTMLElement;
  update(telemetry: TelemetryData): void;
  setCollapsed(collapsed: boolean): void;
  destroy(): void;
}

function worldToMap(wx: number, wz: number): [number, number] {
  const half = MAP_SIZE * 0.5;
  const mx = ((wx - WORLD_CENTER_X) / WORLD_HALF_EXTENT) * half + half;
  const mz = ((wz - WORLD_CENTER_Z) / WORLD_HALF_EXTENT) * half + half;
  return [mx, mz];
}

function mapToWorld(mx: number, mz: number): [number, number] {
  const half = MAP_SIZE * 0.5;
  const wx = ((mx - half) / half) * WORLD_HALF_EXTENT + WORLD_CENTER_X;
  const wz = ((mz - half) / half) * WORLD_HALF_EXTENT + WORLD_CENTER_Z;
  return [wx, wz];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function buildStaticBaseCanvas(dpr: number): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = Math.round(MAP_SIZE * dpr);
  off.height = Math.round(MAP_SIZE * dpr);
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  ctx.scale(dpr, dpr);

  // 1. Deep obsidian cartographic ground
  const bgGrad = ctx.createRadialGradient(
    MAP_SIZE * 0.5,
    MAP_SIZE * 0.55,
    12,
    MAP_SIZE * 0.5,
    MAP_SIZE * 0.55,
    MAP_SIZE * 0.78
  );
  bgGrad.addColorStop(0, '#11192a');
  bgGrad.addColorStop(1, '#070b14');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

  // 2. Subtle terrain relief contours (Western Hills & Yanshan Mountains)
  const grid = 64;
  const cell = MAP_SIZE / grid;
  for (let gz = 0; gz < grid; gz++) {
    const mz = (gz + 0.5) * cell;
    for (let gx = 0; gx < grid; gx++) {
      const mx = (gx + 0.5) * cell;
      const [wx, wz] = mapToWorld(mx, mz);
      const h = getTerrainHeight(wx, wz);
      if (h > 14) {
        const level = clamp((h - 14) / 260, 0, 1);
        const alpha = 0.08 + level * 0.24;
        // Subtle contour banding for crisp topographic feel
        const band = Math.floor(h / 45) % 2 === 0 ? 1 : 0.75;
        ctx.fillStyle = `rgba(182, 152, 108, ${(alpha * band).toFixed(3)})`;
        ctx.fillRect(gx * cell, gz * cell, cell + 0.4, cell + 0.4);
      }
    }
  }

  // 3. Faint architectural coordinate grid
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.07)';
  ctx.lineWidth = 0.6;
  const step = MAP_SIZE / 6;
  for (let i = 1; i < 6; i++) {
    const pos = Math.round(i * step) + 0.5;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, MAP_SIZE);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(MAP_SIZE, pos);
    ctx.stroke();
  }

  // 4. Water bodies (Kunming Lake, Beihai/Shichahai, Olympic Lake, rivers)
  for (const lake of LAKES) {
    if (lake.points.length < 3) continue;
    ctx.beginPath();
    lake.points.forEach(([lx, lz], idx) => {
      const [mx, mz] = worldToMap(lx, lz);
      if (idx === 0) ctx.moveTo(mx, mz);
      else ctx.lineTo(mx, mz);
    });
    ctx.closePath();
    ctx.fillStyle =
      lake.kind === 'river'
        ? 'rgba(46, 134, 206, 0.36)'
        : 'rgba(56, 162, 232, 0.56)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(116, 208, 255, 0.42)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // 5. Chang'an Avenue (East-West) & Central Axis (North-South)
  {
    const [wStart, zCenter] = worldToMap(-1680, 0);
    const [wEnd] = worldToMap(1680, 0);
    ctx.strokeStyle = 'rgba(230, 184, 106, 0.32)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(wStart, zCenter);
    ctx.lineTo(wEnd, zCenter);
    ctx.stroke();

    const [axX, axN] = worldToMap(0, -1180);
    const [, axS] = worldToMap(0, 420);
    ctx.strokeStyle = 'rgba(230, 184, 106, 0.58)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(axX, axN);
    ctx.lineTo(axX, axS);
    ctx.stroke();
  }

  // 6. All 5 Concentric Ring Roads (2nd..6th) from getRingPolyline
  for (let i = RINGS.length - 1; i >= 0; i--) {
    const ring = RINGS[i];
    const poly = getRingPolyline(ring, 120);
    if (poly.length < 3) continue;
    ctx.beginPath();
    poly.forEach(([rx, rz], idx) => {
      const [mx, mz] = worldToMap(rx, rz);
      if (idx === 0) ctx.moveTo(mx, mz);
      else ctx.lineTo(mx, mz);
    });
    ctx.closePath();
    ctx.strokeStyle = ring.hexColor;
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = ring.id === 'ring2' ? 1.4 : 1.15;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Forbidden City imperial crimson core jewel
  {
    const [fx1, fz1] = worldToMap(-105, -255);
    const [fx2, fz2] = worldToMap(105, -58);
    ctx.fillStyle = 'rgba(200, 62, 55, 0.72)';
    ctx.strokeStyle = 'rgba(230, 184, 106, 0.85)';
    ctx.lineWidth = 0.8;
    ctx.fillRect(fx1, fz1, fx2 - fx1, fz2 - fz1);
    ctx.strokeRect(fx1, fz1, fx2 - fx1, fz2 - fz1);
  }

  // 7. Yanshan Great Wall Golden Spine + Juyongguan Spur
  const drawWallCurve = (pts: Array<[number, number, number]>, width: number) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.beginPath();
    pts.forEach(([gx, , gz], idx) => {
      const [mx, mz] = worldToMap(gx, gz);
      if (idx === 0) ctx.moveTo(mx, mz);
      else ctx.lineTo(mx, mz);
    });
    ctx.strokeStyle = 'rgba(230, 184, 106, 0.28)';
    ctx.lineWidth = width + 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = '#f2c97d';
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  };

  drawWallCurve(getGreatWallSpine(96), 1.6);
  drawWallCurve(getGreatWallSpur(28), 1.15);

  // 8. Subtle glowing dots for major landmarks (priority 1 & 2)
  for (const lm of LANDMARKS) {
    if (lm.priority > 2) continue;
    const [mx, mz] = worldToMap(lm.position[0], lm.position[2]);
    if (mx < 4 || mx > MAP_SIZE - 4 || mz < 4 || mz > MAP_SIZE - 4) continue;

    let color = '#e6b86a';
    if (lm.category === 'imperial') color = '#e55950';
    else if (lm.category === 'modern') color = '#38bdf8';
    else if (lm.category === 'garden') color = '#34d399';
    else if (lm.category === 'hub') color = '#fbbf24';

    const r = lm.priority === 1 ? 2.3 : 1.5;
    ctx.beginPath();
    ctx.arc(mx, mz, r + 1.4, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.22;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(mx, mz, r, 0, Math.PI * 2);
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 9. Micro cartographic labels (Great Wall, Rings)
  ctx.font = '600 8.5px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(242, 201, 125, 0.84)';
  const [gwLabelX, gwLabelZ] = worldToMap(0, -2490);
  ctx.fillText('燕山 · 万里长城', gwLabelX, clamp(gwLabelZ, 12, MAP_SIZE - 8));

  ctx.font = '500 8px "Noto Sans SC", sans-serif';
  ctx.fillStyle = 'rgba(191, 160, 101, 0.6)';
  const [xhX, xhZ] = worldToMap(-1780, -760);
  ctx.fillText('西山', xhX, xhZ);

  return off;
}

export function createMinimap(api: EngineAPI): MinimapHandle {
  const panel = document.createElement('section');
  panel.className = 'bj-minimap-panel bj-glass bj-corner-frame bj-hud-chrome';
  panel.setAttribute('aria-label', '北京实时雷达小地图');

  const head = document.createElement('div');
  head.className = 'bj-minimap-head';

  const title = document.createElement('div');
  title.className = 'bj-minimap-title';
  title.innerHTML = `
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="12" cy="12" r="9"></circle>
      <circle cx="12" cy="12" r="3"></circle>
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3"></path>
    </svg>
    <span>京城雷达</span>
  `;

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'bj-minimap-toggle';
  toggleBtn.title = '收起 / 展开雷达小地图';
  toggleBtn.setAttribute('aria-label', '收起或展开小地图');

  const renderToggleIcon = (collapsed: boolean) => {
    toggleBtn.innerHTML = collapsed
      ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"></polyline></svg>`
      : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
  };
  renderToggleIcon(false);

  head.append(title, toggleBtn);

  const body = document.createElement('div');
  body.className = 'bj-minimap-body';

  const canvas = document.createElement('canvas');
  canvas.className = 'bj-minimap-canvas';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(MAP_SIZE * dpr);
  canvas.height = Math.round(MAP_SIZE * dpr);
  body.appendChild(canvas);

  const foot = document.createElement('div');
  foot.className = 'bj-minimap-foot';
  const hintSpan = document.createElement('span');
  hintSpan.className = 'bj-minimap-hint';
  hintSpan.textContent = '点击或拖拽任意位置瞬移';
  const northSpan = document.createElement('span');
  northSpan.className = 'bj-minimap-north';
  northSpan.textContent = 'N ↑';
  foot.append(hintSpan, northSpan);

  panel.append(head, body, foot);

  const ctx = canvas.getContext('2d');
  const baseCanvas = buildStaticBaseCanvas(dpr);

  let collapsed = false;
  let isDragging = false;
  let lastDragFlyMs = 0;
  let hoverPos: [number, number] | null = null;
  let lastTelemetry: TelemetryData | null = null;
  let pulsePhase = 0;

  const setCollapsed = (next: boolean) => {
    collapsed = next;
    panel.classList.toggle('bj-collapsed', collapsed);
    renderToggleIcon(collapsed);
  };

  const onToggleClick = () => setCollapsed(!collapsed);
  toggleBtn.addEventListener('click', onToggleClick);

  const getLocalCoords = (e: PointerEvent): [number, number] => {
    const rect = canvas.getBoundingClientRect();
    const mx = clamp(((e.clientX - rect.left) / rect.width) * MAP_SIZE, 0, MAP_SIZE);
    const mz = clamp(((e.clientY - rect.top) / rect.height) * MAP_SIZE, 0, MAP_SIZE);
    return [mx, mz];
  };

  const flyToMapPoint = (mx: number, mz: number, duration: number) => {
    const [wx, wz] = mapToWorld(mx, mz);
    const clampedX = clamp(wx, -2200, 2200);
    const clampedZ = clamp(wz, -2520, 2050);
    const groundY = Math.max(0, getTerrainHeight(clampedX, clampedZ));
    const currentAlt = lastTelemetry ? lastTelemetry.cameraY : 220;
    const targetAlt = clamp(Math.max(currentAlt, groundY + 115), 110, 560);
    api.flyToWorldPos(clampedX, clampedZ, targetAlt, duration);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    isDragging = true;
    canvas.setPointerCapture(e.pointerId);
    const [mx, mz] = getLocalCoords(e);
    hoverPos = [mx, mz];
    lastDragFlyMs = performance.now();
    flyToMapPoint(mx, mz, 1.05);
  };

  const onPointerMove = (e: PointerEvent) => {
    const [mx, mz] = getLocalCoords(e);
    hoverPos = [mx, mz];
    const [wx, wz] = mapToWorld(mx, mz);
    hintSpan.textContent = getZoneLabel(wx, wz);

    if (isDragging) {
      const now = performance.now();
      if (now - lastDragFlyMs >= 85) {
        lastDragFlyMs = now;
        flyToMapPoint(mx, mz, 0.3);
      }
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!isDragging) return;
    isDragging = false;
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  const onPointerLeave = () => {
    if (!isDragging) {
      hoverPos = null;
      hintSpan.textContent = '点击或拖拽任意位置瞬移';
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);

  const update = (telemetry: TelemetryData) => {
    lastTelemetry = telemetry;
    if (collapsed || !ctx) return;

    pulsePhase = (pulsePhase + 0.045) % (Math.PI * 2);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Blit pre-rendered Beijing topographic & 5-ring base map
    ctx.drawImage(baseCanvas, 0, 0, MAP_SIZE, MAP_SIZE);

    // 2. Subtle hover reticle
    if (hoverPos) {
      const [hx, hz] = hoverPos;
      ctx.strokeStyle = 'rgba(230, 184, 106, 0.35)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(hx - 6, hz);
      ctx.lineTo(hx + 6, hz);
      ctx.moveTo(hx, hz - 6);
      ctx.lineTo(hx, hz + 6);
      ctx.stroke();
    }

    // 3. Camera target subtle reticle
    const [tx, tz] = worldToMap(telemetry.targetX, telemetry.targetZ);
    if (tx >= 2 && tx <= MAP_SIZE - 2 && tz >= 2 && tz <= MAP_SIZE - 2) {
      ctx.strokeStyle = 'rgba(245, 239, 228, 0.45)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(tx, tz, 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. Live Camera Position + Directional FOV Radar Cone
    const [rawCx, rawCz] = worldToMap(telemetry.cameraX, telemetry.cameraZ);
    const cx = clamp(rawCx, 6, MAP_SIZE - 6);
    const cz = clamp(rawCz, 6, MAP_SIZE - 6);

    // cameraYaw: 0 = North (-Z), +PI/2 = East (+X) -> Canvas angle: yaw - PI/2
    const heading = telemetry.cameraYaw - Math.PI * 0.5;
    const fovHalf = (28 * Math.PI) / 180;
    const coneRadius = 36;

    const coneGrad = ctx.createRadialGradient(cx, cz, 2, cx, cz, coneRadius);
    coneGrad.addColorStop(0, 'rgba(230, 184, 106, 0.56)');
    coneGrad.addColorStop(0.55, 'rgba(200, 62, 55, 0.24)');
    coneGrad.addColorStop(1, 'rgba(230, 184, 106, 0)');

    ctx.beginPath();
    ctx.moveTo(cx, cz);
    ctx.arc(cx, cz, coneRadius, heading - fovHalf, heading + fovHalf);
    ctx.closePath();
    ctx.fillStyle = coneGrad;
    ctx.fill();

    // Crisp FOV boundary rays
    ctx.strokeStyle = 'rgba(245, 212, 148, 0.42)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(cx, cz);
    ctx.lineTo(cx + Math.cos(heading - fovHalf) * (coneRadius * 0.85), cz + Math.sin(heading - fovHalf) * (coneRadius * 0.85));
    ctx.moveTo(cx, cz);
    ctx.lineTo(cx + Math.cos(heading + fovHalf) * (coneRadius * 0.85), cz + Math.sin(heading + fovHalf) * (coneRadius * 0.85));
    ctx.stroke();

    // Animated pulse halo around camera dot
    const pulseR = 5.5 + Math.sin(pulsePhase) * 2.2;
    ctx.beginPath();
    ctx.arc(cx, cz, pulseR, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(230, 184, 106, ${(0.42 - Math.sin(pulsePhase) * 0.18).toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Camera beacon dot
    ctx.beginPath();
    ctx.arc(cx, cz, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#e04840';
    ctx.fill();
    ctx.strokeStyle = '#fff5df';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.restore();
  };

  const destroy = () => {
    toggleBtn.removeEventListener('click', onToggleClick);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    panel.remove();
  };

  return {
    element: panel,
    update,
    setCollapsed,
    destroy,
  };
}

import type { BiomeId, HUDState } from '../types';
import {
  BONUS_BOARDS,
  DANGER_SIGNS,
  DRIFT_ZONES,
  EVENTS,
  ROAD_LIST,
  SPEED_TRAPS,
} from '../world/worldMath';

interface BakedRoad {
  id: string;
  closed: boolean;
  coords: Float32Array;
  widths: Float32Array;
  isBridge: Uint8Array;
  count: number;
}

const BIOME_TINTS: Record<BiomeId, { accent: string; glow: string }> = {
  festival: { accent: '#ff2e88', glow: 'rgba(255, 46, 136, 0.22)' },
  wangan: { accent: '#00e5ff', glow: 'rgba(0, 229, 255, 0.20)' },
  hakone: { accent: '#ff7eb8', glow: 'rgba(255, 126, 184, 0.22)' },
  kyoto: { accent: '#1ef29b', glow: 'rgba(30, 242, 155, 0.20)' },
};

/**
 * High-FPS Heading-Up Rotating GPS Radar Minimap.
 * Pre-bakes decimated road splines into flat TypedArrays for zero GC churn.
 */
export class Minimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly roads: BakedRoad[];
  private readonly cssSize = 188;
  private dpr = 1;
  private lastDrawTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D context for Minimap');
    }
    this.ctx = ctx;

    // Decimate road splines every 3 samples (~9m spacing) for razor-fast 60fps drawing
    this.roads = ROAD_LIST.map((road) => {
      const step = 3;
      const samples = road.samples;
      const indices: number[] = [];
      for (let i = 0; i < samples.length; i += step) {
        indices.push(i);
      }
      if (!road.closed && indices[indices.length - 1] !== samples.length - 1) {
        indices.push(samples.length - 1);
      }

      const count = indices.length;
      const coords = new Float32Array(count * 2);
      const widths = new Float32Array(count);
      const isBridge = new Uint8Array(count);

      for (let i = 0; i < count; i++) {
        const s = samples[indices[i]];
        coords[i * 2] = s.pos.x;
        coords[i * 2 + 1] = s.pos.z;
        widths[i] = s.width;
        isBridge[i] = s.isBridge ? 1 : 0;
      }

      return {
        id: road.id,
        closed: road.closed,
        coords,
        widths,
        isBridge,
        count,
      };
    });

    this.resize();
  }

  public resize(): void {
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    if (
      nextDpr === this.dpr &&
      this.canvas.width === Math.round(this.cssSize * nextDpr)
    ) {
      return;
    }
    this.dpr = nextDpr;
    const px = Math.round(this.cssSize * this.dpr);
    this.canvas.width = px;
    this.canvas.height = px;
  }

  public update(state: HUDState, nowMs: number): void {
    // Cap radar redraws to ~30-60Hz smoothly (every >= 22ms ~45fps)
    if (nowMs - this.lastDrawTime < 22) return;
    this.lastDrawTime = nowMs;

    const ctx = this.ctx;
    const size = this.cssSize;
    const half = size * 0.5;
    const cx = half;
    const cy = half + 10; // slight downward offset to see more road ahead!

    const { position, heading, speedKmh, currentBiome } = state.vehicle;
    const px = position.x;
    const pz = position.z;

    // Dynamic zoom-out at high speed (0.28 px/m slow -> 0.16 px/m at 340 km/h)
    const speedRatio = Math.min(1, Math.max(0, speedKmh / 340));
    const scale = 0.27 - speedRatio * 0.105;

    // Coordinate basis matching src/types.ts:
    // forward = (sin(heading), 0, cos(heading))
    // right   = (-cos(heading), 0, sin(heading))
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rx = -Math.cos(heading);
    const rz = Math.sin(heading);

    const toScreenX = (wx: number, wz: number): number =>
      cx + ((wx - px) * rx + (wz - pz) * rz) * scale;
    const toScreenY = (wx: number, wz: number): number =>
      cy - ((wx - px) * fx + (wz - pz) * fz) * scale;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    // 1. Background frosted radar base + biome radial glow
    const tint = BIOME_TINTS[currentBiome] ?? BIOME_TINTS.festival;
    const bgGrad = ctx.createRadialGradient(cx, cy, 8, half, half, half * 1.1);
    bgGrad.addColorStop(0, 'rgba(14, 22, 38, 0.92)');
    bgGrad.addColorStop(0.7, 'rgba(8, 13, 24, 0.96)');
    bgGrad.addColorStop(1, 'rgba(4, 7, 14, 0.98)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    // Subtle biome aura at top rim
    const auraGrad = ctx.createRadialGradient(half, 14, 4, half, 14, half);
    auraGrad.addColorStop(0, tint.glow);
    auraGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = auraGrad;
    ctx.fillRect(0, 0, size, size);

    // Radar concentric range rings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.lineWidth = 1;
    for (let r = 34; r <= 102; r += 34) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. Plot all 3 road splines
    const activeEvent = state.race.active
      ? EVENTS.find((e) => e.id === state.race.eventId) ?? null
      : null;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let r = 0; r < this.roads.length; r++) {
      const road = this.roads[r];
      const isEventRoad = activeEvent !== null && activeEvent.roadId === road.id;

      // Outer road shoulder
      ctx.beginPath();
      for (let i = 0; i < road.count; i++) {
        const sx = toScreenX(road.coords[i * 2], road.coords[i * 2 + 1]);
        const sy = toScreenY(road.coords[i * 2], road.coords[i * 2 + 1]);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      if (road.closed) ctx.closePath();

      ctx.strokeStyle = isEventRoad
        ? 'rgba(0, 229, 255, 0.42)'
        : 'rgba(130, 154, 196, 0.25)';
      ctx.lineWidth = Math.max(4.5, 19 * scale + 2.5);
      ctx.stroke();

      // Inner tarmac ribbon
      ctx.strokeStyle = isEventRoad
        ? 'rgba(0, 229, 255, 0.85)'
        : 'rgba(218, 232, 255, 0.54)';
      ctx.lineWidth = Math.max(2.6, 17 * scale);
      ctx.stroke();
    }

    // 3. Active Race Route Highlight & Next Checkpoint Beacon
    if (activeEvent && activeEvent.checkpoints.length > 0) {
      const cps = activeEvent.checkpoints;
      const curIdx = state.race.currentCheckpoint % cps.length;
      const nextIdx = (curIdx + 1) % cps.length;
      const curCp = cps[curIdx];
      const nextCp = cps[nextIdx];

      const sx1 = toScreenX(curCp.position.x, curCp.position.z);
      const sy1 = toScreenY(curCp.position.x, curCp.position.z);
      const sx2 = toScreenX(nextCp.position.x, nextCp.position.z);
      const sy2 = toScreenY(nextCp.position.x, nextCp.position.z);

      // Glowing route line to next checkpoint
      ctx.strokeStyle = 'rgba(255, 184, 0, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(sx1, sy1);
      ctx.lineTo(sx2, sy2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Next checkpoint pulsing ring
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
      ctx.beginPath();
      ctx.arc(sx1, sy1, 5.5 + pulse * 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 184, 0, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sx1, sy1, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffb800';
      ctx.fill();
    }

    // 4. Open-World Icons (clipped neatly inside canvas radius)
    const maxDrawDist = half + 12;

    // Unsmashed Bonus Boards (subtle violet-gold diamond pips)
    const smashedSet = state.smashedBoardIds;
    for (let i = 0; i < BONUS_BOARDS.length; i++) {
      const b = BONUS_BOARDS[i];
      if (smashedSet.includes(b.id)) continue;
      const sx = toScreenX(b.position.x, b.position.z);
      const sy = toScreenY(b.position.x, b.position.z);
      if (Math.abs(sx - half) > maxDrawDist || Math.abs(sy - half) > maxDrawDist) continue;
      ctx.fillStyle = b.kind === 'fast_travel' ? '#c084fc' : '#facc15';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 3);
      ctx.lineTo(sx + 3, sy);
      ctx.lineTo(sx, sy + 3);
      ctx.lineTo(sx - 3, sy);
      ctx.closePath();
      ctx.fill();
    }

    // Speed Traps (amber circles)
    for (let i = 0; i < SPEED_TRAPS.length; i++) {
      const st = SPEED_TRAPS[i];
      const sx = toScreenX(st.position.x, st.position.z);
      const sy = toScreenY(st.position.x, st.position.z);
      if (Math.abs(sx - half) > maxDrawDist || Math.abs(sy - half) > maxDrawDist) continue;
      ctx.fillStyle = '#ffb800';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drift Zones (sakura squares)
    for (let i = 0; i < DRIFT_ZONES.length; i++) {
      const dz = DRIFT_ZONES[i];
      const sx = toScreenX(dz.startPos.x, dz.startPos.z);
      const sy = toScreenY(dz.startPos.x, dz.startPos.z);
      if (Math.abs(sx - half) > maxDrawDist || Math.abs(sy - half) > maxDrawDist) continue;
      ctx.fillStyle = '#ff2e88';
      ctx.fillRect(sx - 3, sy - 3, 6, 6);
    }

    // Danger Signs (emerald triangles)
    for (let i = 0; i < DANGER_SIGNS.length; i++) {
      const ds = DANGER_SIGNS[i];
      const sx = toScreenX(ds.position.x, ds.position.z);
      const sy = toScreenY(ds.position.x, ds.position.z);
      if (Math.abs(sx - half) > maxDrawDist || Math.abs(sy - half) > maxDrawDist) continue;
      ctx.fillStyle = '#1ef29b';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 4);
      ctx.lineTo(sx + 3.8, sy + 3);
      ctx.lineTo(sx - 3.8, sy + 3);
      ctx.closePath();
      ctx.fill();
    }

    // World Events (glowing event pins)
    for (let i = 0; i < EVENTS.length; i++) {
      const ev = EVENTS[i];
      const sx = toScreenX(ev.startPos.x, ev.startPos.z);
      const sy = toScreenY(ev.startPos.x, ev.startPos.z);
      if (Math.abs(sx - half) > maxDrawDist || Math.abs(sy - half) > maxDrawDist) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, 5.2, 0, Math.PI * 2);
      ctx.fillStyle =
        ev.type === 'race' ? '#ff2e88' : ev.type === 'drift' ? '#ffb800' : '#00e5ff';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    // 5. AI Rival Dots
    const aiCars = state.aiCars;
    for (let i = 0; i < aiCars.length; i++) {
      const ai = aiCars[i];
      const sx = toScreenX(ai.state.position.x, ai.state.position.z);
      const sy = toScreenY(ai.state.position.x, ai.state.position.z);
      if (Math.abs(sx - half) > maxDrawDist || Math.abs(sy - half) > maxDrawDist) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#ff3b5c';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    // 6. Player Heading-Up Chevron (always pointing straight up!)
    ctx.save();
    ctx.translate(cx, cy);
    // Subtle forward radar cone
    const coneGrad = ctx.createRadialGradient(0, 0, 2, 0, -14, 34);
    coneGrad.addColorStop(0, 'rgba(0, 229, 255, 0.34)');
    coneGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 34, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    // Glowing player arrowhead
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -8.5);
    ctx.lineTo(6.2, 6.5);
    ctx.lineTo(0, 3.2);
    ctx.lineTo(-6.2, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#00e5ff';
    ctx.stroke();
    ctx.restore();

    // 7. Rotating North Compass Pip on rim
    // North in world XZ is (0, -1):
    // northRight = -rz = -Math.sin(heading)
    // northFwd   = -fz = -Math.cos(heading)
    // screenDir  = (northRight, -northFwd) = (-Math.sin(heading), Math.cos(heading))
    const ndx = -Math.sin(heading);
    const ndy = Math.cos(heading);
    const rimR = half - 11;
    const nx = half + ndx * rimR;
    const ny = half + ndy * rimR;

    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 12, 20, 0.9)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#ff2e88';
    ctx.stroke();

    ctx.fillStyle = '#ff2e88';
    ctx.font = '800 9px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    // Subtle inner bevel ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

    ctx.restore();
  }

  public dispose(): void {
    // Nothing persistent outside canvas DOM node
  }
}

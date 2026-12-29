import * as THREE from 'three';
import type { CityModuleHandle, Season, UpdateState } from '../../core/types';
import { buildCentralAxisLandmarks } from './centralAxis';
import { buildForbiddenCityAndJingshan } from './forbiddenCity';
import { createImperialContext, mergeStaticImperialMeshes } from './helpers';
import { buildSummerPalace } from './summerPalace';
import { buildTiananmenAndSquare } from './tiananmen';

/**
 * Builds all Imperial Beijing & Central Axis architectural landmarks:
 * - Tiananmen Rostrum, Golden Water Bridges, Tiananmen Square, Zhengyangmen & Yongdingmen
 * - Forbidden City (Walls, 4 Corner Watchtowers, Meridian Gate, Three Great Halls, Six Palaces, Shenwumen) & Jingshan Park
 * - Temple of Heaven (Hall of Prayer for Good Harvests, Danbi Bridge, Echo Wall, Circular Mound), Beihai White Dagoba, Drum & Bell Towers, NCPA
 * - Summer Palace (Tower of Buddhist Incense, Sea of Wisdom, Paiyun Hall, Long Corridor, Marble Boat, Seventeen-Arch Bridge & Nanhu Island)
 */
export function buildImperialLandmarks(): CityModuleHandle {
  const ctx = createImperialContext();
  const group = new THREE.Group();
  group.name = 'beijing-imperial-landmarks';

  group.add(buildTiananmenAndSquare(ctx));
  group.add(buildForbiddenCityAndJingshan(ctx));
  group.add(buildCentralAxisLandmarks(ctx));
  group.add(buildSummerPalace(ctx));

  // Merge all static single-material imperial meshes by material UUID:
  // collapses ~6,900 meshes & ~2,187 shadow-casters into ~40 total draw calls!
  mergeStaticImperialMeshes(group, ctx);

  let currentSnow = 0;

  const setSnow = (amount: number) => {
    const clamped = Math.max(0, Math.min(1, amount));
    currentSnow = clamped;
    ctx.uniforms.uImperialSnow.value = clamped;
  };

  const setSeason = (season: Season) => {
    for (let i = 0; i < ctx.seasonHooks.length; i++) {
      ctx.seasonHooks[i](season);
    }
  };

  const update = (state: UpdateState) => {
    const nf = Math.max(0, Math.min(1, state.nightFactor));
    // Smooth architectural floodlight ramp starting at dusk
    const nightRamp = nf * nf * (3 - 2 * nf);
    ctx.uniforms.uImperialNight.value = nightRamp;

    // Synchronize snow if driven via UpdateState
    if (Math.abs(state.snowAmount - currentSnow) > 0.002) {
      setSnow(state.snowAmount);
    }

    // Respect global trees layer toggle for all imperial park cypresses, willows & maples
    const showTrees = state.layers.trees;
    for (let i = 0; i < ctx.treeGroups.length; i++) {
      ctx.treeGroups[i].visible = showTrees;
    }

    // Subtle breathing glow on red lanterns & warm architectural uplights
    const lanternPulse = 1 + 0.05 * Math.sin(state.elapsed * 2.6);

    for (let i = 0; i < ctx.emissiveMaterials.length; i++) {
      const entry = ctx.emissiveMaterials[i];
      const base = THREE.MathUtils.lerp(entry.dayIntensity, entry.nightIntensity, nightRamp);
      entry.material.emissiveIntensity =
        entry.material === ctx.materials.lanternRed ? base * lanternPulse : base;
    }

    for (let i = 0; i < ctx.updateHooks.length; i++) {
      ctx.updateHooks[i](state.elapsed, nightRamp);
    }
  };

  const setSubwayXray = (on: boolean) => {
    // Keep imperial landmarks crisp and regal even in X-ray mode while dimming hero lights slightly
    ctx.uniforms.uImperialNight.value = on ? Math.max(ctx.uniforms.uImperialNight.value, 0.35) : ctx.uniforms.uImperialNight.value;
  };

  const dispose = () => {
    for (let i = 0; i < ctx.disposables.length; i++) {
      ctx.disposables[i].dispose();
    }
  };

  return {
    group,
    update,
    setSeason,
    setSnow,
    setSubwayXray,
    dispose,
  };
}

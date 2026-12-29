import * as THREE from 'three';
import type { CityModuleHandle, Season, UpdateState } from '../core/types';
import { buildTerrain } from './terrain';
import { buildGreatWall } from './greatWall';
import { buildWater } from './water';

export { buildTerrain } from './terrain';
export { buildGreatWall } from './greatWall';
export { buildWater } from './water';

export function buildWorld(): CityModuleHandle {
  const group = new THREE.Group();
  group.name = 'beijing-world';

  const terrain = buildTerrain();
  const greatWall = buildGreatWall();
  const water = buildWater();

  group.add(terrain.group);
  group.add(water.group);
  group.add(greatWall.group);

  function update(state: UpdateState): void {
    terrain.update?.(state);
    water.update?.(state);
    greatWall.update?.(state);
  }

  function setSeason(season: Season): void {
    terrain.setSeason?.(season);
    water.setSeason?.(season);
    greatWall.setSeason?.(season);
  }

  function setSnow(amount: number): void {
    terrain.setSnow?.(amount);
    water.setSnow?.(amount);
    greatWall.setSnow?.(amount);
  }

  function setSubwayXray(on: boolean): void {
    terrain.setSubwayXray?.(on);
    water.setSubwayXray?.(on);
    greatWall.setSubwayXray?.(on);
  }

  function dispose(): void {
    terrain.dispose?.();
    water.dispose?.();
    greatWall.dispose?.();
  }

  return {
    group,
    update,
    setSeason,
    setSnow,
    setSubwayXray,
    dispose,
  };
}

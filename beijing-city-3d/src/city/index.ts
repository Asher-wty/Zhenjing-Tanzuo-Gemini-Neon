import * as THREE from 'three';
import { buildRingRoads } from './ringRoads';
import { buildHutongs } from './hutongs';
import { buildUrbanBlocks } from './urbanBlocks';
import { buildTreesAndProps } from './treesAndProps';
import type { CityModuleHandle, Season, UpdateState } from '../core/types';

/**
 * Assembles Beijing's complete Urban Fabric:
 *  1. 2nd–6th Ring Roads, Chang'an Ave (+ 玉兰灯), Radial Expressways, 9 Stacked Interchanges, & Analytical Overlays
 *  2. 2,500+ Old Beijing Siheyuan Courtyard Houses & Hutong Lanterns inside 2nd Ring
 *  3. 12,000+ Rings 2–6 Metropolitan Skyscrapers, Residential Compounds, Penthouses & Aviation Beacons
 *  4. 25,000+ Dynamic 4-Season Trees (Ginkgo Avenues, Imperial Pines, Fragrant Hills Maples & Cherry Blossoms)
 */
export function buildCityFabric(): CityModuleHandle {
  const group = new THREE.Group();
  group.name = 'beijing-city-fabric';

  // Order matters: buildRingRoads() populates the shared road/interchange exclusion registry first
  const ringRoads = buildRingRoads();
  const hutongs = buildHutongs();
  const urbanBlocks = buildUrbanBlocks();
  const treesAndProps = buildTreesAndProps();

  const modules: CityModuleHandle[] = [ringRoads, hutongs, urbanBlocks, treesAndProps];
  for (const mod of modules) {
    group.add(mod.group);
  }

  const update = (state: UpdateState): void => {
    for (let i = 0; i < modules.length; i++) {
      modules[i].update?.(state);
    }
  };

  const setSeason = (season: Season): void => {
    for (let i = 0; i < modules.length; i++) {
      modules[i].setSeason?.(season);
    }
  };

  const setSnow = (amount: number): void => {
    for (let i = 0; i < modules.length; i++) {
      modules[i].setSnow?.(amount);
    }
  };

  const setSubwayXray = (on: boolean): void => {
    for (let i = 0; i < modules.length; i++) {
      modules[i].setSubwayXray?.(on);
    }
  };

  const dispose = (): void => {
    for (let i = 0; i < modules.length; i++) {
      modules[i].dispose?.();
    }
  };

  return { group, update, setSeason, setSnow, setSubwayXray, dispose };
}

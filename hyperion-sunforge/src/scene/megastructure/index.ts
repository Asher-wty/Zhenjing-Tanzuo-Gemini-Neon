import * as THREE from 'three';
import type { AtmospherePalette, ProceduralTextureSet, SimulationState } from '../../types';
import { AstrolabeRings } from './AstrolabeRings';
import { SolarPetals } from './SolarPetals';
import { CitadelArchitecture } from './CitadelArchitecture';

export { AstrolabeRings } from './AstrolabeRings';
export { SolarPetals } from './SolarPetals';
export { CitadelArchitecture } from './CitadelArchitecture';

/**
 * HYPERION: THE SUNFORGE — Complete Orbital Megastructure Assembly
 *
 * Unifies:
 * - 4 counter-rotating precision horological astrolabe rings (r = 9.2, 13.8, 19.2, 26.0)
 * - 16 two-tier articulating golden-foil curved solar collector petals
 * - Monumental floating Sanctuary Dais, underside gravity stabilizer, 6 soaring Gothic
 *   containment arches, 4 cantilevered viaduct bridges + landing pads, 12 levitating
 *   carved basalt monoliths, and floating holographic astrolabe projection.
 */
export class Megastructure {
  readonly group = new THREE.Group();
  readonly astrolabeRings: AstrolabeRings;
  readonly solarPetals: SolarPetals;
  readonly citadel: CitadelArchitecture;

  private readonly anchorCache: THREE.Vector3[] = [];

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'HyperionMegastructure';

    this.astrolabeRings = new AstrolabeRings(textures);
    this.solarPetals = new SolarPetals(textures);
    this.citadel = new CitadelArchitecture(textures);

    this.group.add(this.citadel.group, this.solarPetals.group, this.astrolabeRings.group);
  }

  update(dt: number, elapsed: number, state: SimulationState, palette: AtmospherePalette): void {
    this.astrolabeRings.update(dt, elapsed, state, palette);
    this.solarPetals.update(dt, elapsed, state, palette);
    this.citadel.update(dt, elapsed, state, palette);
  }

  /**
   * Return live world-space coordinates of key architectural arch crown spires,
   * mid-arch containment nodes, and rotating astrolabe ring electrodes so VFX
   * systems can arc plasma lightning directly onto exact physical emitter tips.
   */
  getAnchorPoints(): THREE.Vector3[] {
    this.anchorCache.length = 0;
    this.citadel.collectAnchorPoints(this.anchorCache);
    this.astrolabeRings.collectAnchorPoints(this.anchorCache);
    return this.anchorCache;
  }

  dispose(): void {
    this.astrolabeRings.dispose();
    this.solarPetals.dispose();
    this.citadel.dispose();
  }
}

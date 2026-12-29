import * as THREE from 'three';
import type { AtmospherePalette, SimulationState } from '../../types';
import { VolumetricLightShafts } from './VolumetricLightShafts';
import { OrbitalFleet } from './OrbitalFleet';
import { EmberField } from './EmberField';
import { ShockwaveEffects } from './ShockwaveEffects';

export { VolumetricLightShafts, OrbitalFleet, EmberField, ShockwaveEffects };

export class VfxSystem {
  readonly group: THREE.Group;

  private readonly lightShafts: VolumetricLightShafts;
  private readonly orbitalFleet: OrbitalFleet;
  private readonly emberField: EmberField;
  private readonly shockwaveEffects: ShockwaveEffects;

  constructor(anchorPoints?: THREE.Vector3[]) {
    this.group = new THREE.Group();
    this.group.name = 'VfxSystem';

    this.lightShafts = new VolumetricLightShafts();
    this.orbitalFleet = new OrbitalFleet();
    this.emberField = new EmberField();
    this.shockwaveEffects = new ShockwaveEffects(anchorPoints);

    this.group.add(
      this.lightShafts.group,
      this.orbitalFleet.group,
      this.emberField.group,
      this.shockwaveEffects.group,
    );
  }

  setAnchorPoints(points: THREE.Vector3[]): void {
    this.shockwaveEffects.setAnchorPoints(points);
  }

  triggerShockwave(): void {
    this.shockwaveEffects.triggerShockwave(0.0);
  }

  update(
    dt: number,
    elapsed: number,
    state: SimulationState,
    palette: AtmospherePalette,
    pointerNdc: THREE.Vector2,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0.0), 0.1);

    this.lightShafts.update(safeDt, elapsed, state, palette);
    this.orbitalFleet.update(safeDt, elapsed, state, palette);
    this.emberField.update(safeDt, elapsed, state, palette, pointerNdc);
    this.shockwaveEffects.update(safeDt, elapsed, state, palette);
  }

  dispose(): void {
    this.lightShafts.dispose();
    this.orbitalFleet.dispose();
    this.emberField.dispose();
    this.shockwaveEffects.dispose();
  }
}

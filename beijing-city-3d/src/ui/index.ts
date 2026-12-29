import './styles.css';
import type { EngineAPI, UIHandle } from '../core/types';
import { createHUD } from './hud';

export function createUI(api: EngineAPI): UIHandle {
  return createHUD(api);
}

export { createHUD } from './hud';
export { createMinimap } from './minimap';
export { createLabels } from './labels';

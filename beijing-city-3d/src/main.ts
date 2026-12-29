/// <reference types="vite/client" />
import { startBeijingEngine } from './core/engine';
import type { EngineAPI } from './core/types';

declare global {
  interface Window {
    __BEIJING_API__?: EngineAPI;
  }
}

const appRoot = document.getElementById('app');

if (!appRoot) {
  throw new Error('Missing #app container in index.html');
}

const engine = startBeijingEngine(appRoot);
window.__BEIJING_API__ = engine.api;

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    engine.dispose();
    delete window.__BEIJING_API__;
  });
}

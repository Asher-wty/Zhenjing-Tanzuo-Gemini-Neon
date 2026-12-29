import { GameEngine } from './engine/GameEngine';

function setBootProgress(pct: number, status: string): void {
  const bar = document.getElementById('boot-progress-bar');
  const text = document.getElementById('boot-status');
  if (bar) bar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
  if (text) text.textContent = status;
}

function hideBootSplash(): void {
  const splash = document.getElementById('boot-splash');
  if (!splash) return;
  splash.classList.add('hidden');
  window.setTimeout(() => {
    splash.style.display = 'none';
  }, 700);
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');

  if (!canvas || !uiRoot) {
    setBootProgress(100, 'FATAL: Missing #game-canvas or #ui-root mount elements.');
    return;
  }

  try {
    setBootProgress(12, 'BOOTING HORIZON VI: FUJI APEX...');
    const engine = new GameEngine(canvas, uiRoot, setBootProgress);
    engine.start(() => {
      setBootProgress(100, 'HORIZON VI: FUJI APEX READY');
      hideBootSplash();
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setBootProgress(100, `WEBGL INIT ERROR: ${message}`);
    console.error('[HORIZON VI] Failed to initialize engine:', err);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}

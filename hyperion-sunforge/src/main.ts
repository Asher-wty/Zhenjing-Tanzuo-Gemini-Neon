import { WorldScene } from './scene/WorldScene';

function mountApplication(): void {
  const root = document.getElementById('app');
  if (!root) {
    throw new Error('Missing #app mount element.');
  }

  let world: WorldScene | null = null;
  try {
    world = new WorldScene(root);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    root.innerHTML = `
      <div style="
        position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;
        justify-content:center;gap:14px;background:#060911;color:#f2ece1;
        font-family:'Space Grotesk',-apple-system,sans-serif;text-align:center;padding:32px;
      ">
        <div style="font-family:'Cinzel',serif;letter-spacing:0.32em;font-size:22px;color:#d9a75b;">
          HYPERION // THE SUNFORGE
        </div>
        <div style="max-width:460px;font-size:14px;color:#99a3b5;line-height:1.6;">
          WebGL2 graphics initialization failed in this browser environment.
        </div>
        <pre style="font-family:'JetBrains Mono',monospace;font-size:11px;color:#c98a5b;max-width:540px;white-space:pre-wrap;">${message}</pre>
      </div>
    `;
    return;
  }

  window.addEventListener('beforeunload', () => {
    world?.dispose();
    world = null;
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountApplication, { once: true });
} else {
  mountApplication();
}

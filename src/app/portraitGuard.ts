// Applies the always-portrait counter-rotation to #root (phase-3-ui §2.3). See orientation.ts.
import { deviceTurn, portraitFrame } from './orientation';

export function installPortraitGuard(root: HTMLElement): void {
  const html = document.documentElement;
  const update = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const f = vw > vh ? portraitFrame(deviceTurn(window as Window & { orientation?: number }), vw, vh) : null;
    html.classList.toggle('sp-turned', f !== null);
    if (!f) {
      root.removeAttribute('style');
      return;
    }
    Object.assign(root.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      width: `${f.width}px`,
      height: `${f.height}px`,
      transformOrigin: '0 0',
      transform: f.transform,
    });
    // The app's top and bottom safe areas come from the viewport's side insets.
    root.style.setProperty('--sp-safe-top', `env(safe-area-inset-${f.safeTop}, 0px)`);
    root.style.setProperty('--sp-safe-bottom', `env(safe-area-inset-${f.safeBottom}, 0px)`);
  };
  update();
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './fonts/fonts.css';
import { applyAppHeight } from './appHeight';
import { applyForcedInsets } from './insets';
import { installPortraitGuard } from './portraitGuard';
import { registerServiceWorker } from './pwa/register';

registerServiceWorker('01-main-menu');

// Dev builds only: `?insets` forces the iPhone safe areas so desktop screenshots show the notch's effect.
if (import.meta.env.DEV) applyForcedInsets(document.documentElement, window.location.search);

// The home-screen app fills the whole screen even when iOS reports a shorter page (Blake, 2026-12-05).
const fitHeight = () =>
  applyAppHeight(document.documentElement, {
    standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
  });
fitHeight();
window.addEventListener('resize', fitHeight);
window.addEventListener('orientationchange', fitHeight);

const root = document.getElementById('root')!;
installPortraitGuard(root);

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

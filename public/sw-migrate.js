// Imported by the generated sw.js (vite.config.ts workbox.importScripts).
// Hand-over from the Step 0 worker: that build used autoUpdate and never leaves the mark below.
// Its pages never send SKIP_WAITING, so a prompt-mode worker would wait behind it forever
// (iPhone re-test after Task 1.2). When this worker replaces an unmarked one, it activates
// at once; the old page reloads itself on activation. Every later update finds the mark and
// waits for the app to apply it off the game screens (src/app/pwa/swUpdate.ts).
var SPORBLES_MARK = 'sporbles-prompt-v1';

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.has(SPORBLES_MARK).then(function (marked) {
      if (!marked && self.registration.active) return self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.open(SPORBLES_MARK));
});

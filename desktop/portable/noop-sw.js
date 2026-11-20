// Octop desktop: no-op service worker.
// The dashboard is served by the local backend on 127.0.0.1, so the PWA cache
// must never intercept requests: a worker without a fetch handler lets every
// call go straight to the network. Replace the generated Workbox worker with
// this file before packing (see plan/runbooks/build-windows-amd64.md).
self.addEventListener("install", () => self.skipWaiting());

/**
 * Waits until a new service worker is installed (ready to take over), or failed.
 * @param {ServiceWorker} worker Service worker being installed.
 * @returns {Promise<void>} Settled.
 */
function installed(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    /**
     * Settles once the worker no longer installs.
     * @returns {void}
     */
    const check = () => {
      if (worker.state === 'installing') return;
      worker.removeEventListener('statechange', check);
      resolve();
    };
    worker.addEventListener('statechange', check);
    check();
  });
}

/**
 * Reloads the page on the version deployed. The installed app serves its pages from its cache: the new version is
 * looked for, and when there is one, it takes over first (the page reloads once it is active); else a plain reload.
 * @returns {Promise<void>} Reload asked.
 */
export async function reloadApp(): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  if (registration) {
    await registration.update().catch(() => undefined);
    if (registration.installing) await installed(registration.installing);
    const waiting = registration.waiting;
    if (waiting) {
      // Once it is active (a page it does not control, after a hard reload, never sees it take over), or replaced by a
      // newer one meanwhile.
      waiting.addEventListener('statechange', () => {
        if (waiting.state === 'activated' || waiting.state === 'redundant') window.location.reload();
      });
      // The message the service worker of vite-plugin-pwa takes over on.
      waiting.postMessage({ type: 'SKIP_WAITING' });
      return;
    }
  }
  window.location.reload();
}

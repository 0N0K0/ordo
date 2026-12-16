// Switch to the version deployed, written once for the app (`reloadApp`, src/lib/reload-app.ts) and for the rescue of a
// version broken while loading (public/boot-rescue.js). A classic script, outside the bundle (public/), loaded by
// index.html before both: the rescue runs before the app and cannot import it. It sets `ordoSwitchVersion` on window.
(function () {
  /**
   * Waits until a new service worker is installed (ready to take over), or failed.
   * @param {ServiceWorker} worker Service worker being installed.
   * @returns {Promise<void>} Settled.
   */
  function installed(worker) {
    return new Promise(function (resolve) {
      /**
       * Settles once the worker no longer installs.
       * @returns {void}
       */
      function check() {
        if (worker.state === 'installing') return;
        worker.removeEventListener('statechange', check);
        resolve();
      }
      worker.addEventListener('statechange', check);
      check();
    });
  }

  /**
   * Lets a waiting version take over (`SKIP_WAITING`, the message the service worker of vite-plugin-pwa listens to):
   * the page reloads once it is active (a page it does not control, after a hard reload, never sees it take over), or
   * replaced by a newer one meanwhile.
   * @param {ServiceWorker} waiting Installed service worker, waiting.
   * @returns {boolean} True: it takes over.
   */
  function takeOver(waiting) {
    /**
     * Reloads the page once the worker is active, or replaced.
     * @returns {void}
     */
    function reloadWhenDone() {
      if (waiting.state === 'activated' || waiting.state === 'redundant') window.location.reload();
    }
    waiting.addEventListener('statechange', reloadWhenDone);
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  }

  /**
   * Looks for the version deployed, through a registration: the version already waiting, else the one its update finds
   * (its failure ignored), once installed.
   * @param {ServiceWorkerRegistration} registration Registration of the service worker.
   * @returns {Promise<boolean>} Whether a new version takes over.
   */
  function switchThrough(registration) {
    if (registration.waiting) return Promise.resolve(takeOver(registration.waiting));
    /**
     * Nothing, for a failed update.
     * @returns {undefined}
     */
    function ignored() {
      return undefined;
    }
    /**
     * Waits for the version being installed, if any.
     * @returns {Promise<void> | undefined} Settled.
     */
    function whenInstalled() {
      return registration.installing ? installed(registration.installing) : undefined;
    }
    /**
     * Lets the version now waiting take over, if any.
     * @returns {boolean} Whether one takes over.
     */
    function takeOverWaiting() {
      return registration.waiting ? takeOver(registration.waiting) : false;
    }
    return registration.update().catch(ignored).then(whenInstalled).then(takeOverWaiting);
  }

  /**
   * Switches to the version deployed: a new version found takes over and the page then reloads by itself.
   * @returns {Promise<boolean>} Whether a new version takes over (false: no service worker, no new version, an error).
   */
  function ordoSwitchVersion() {
    if (!navigator.serviceWorker) return Promise.resolve(false);
    /**
     * Switches through the registration, if any.
     * @param {ServiceWorkerRegistration | undefined} registration Registration.
     * @returns {Promise<boolean> | boolean} Whether a new version takes over.
     */
    function through(registration) {
      return registration ? switchThrough(registration) : false;
    }
    /**
     * No switch, for an error.
     * @returns {boolean} False.
     */
    function failed() {
      return false;
    }
    return navigator.serviceWorker.getRegistration().then(through).catch(failed);
  }

  window.ordoSwitchVersion = ordoSwitchVersion;
})();

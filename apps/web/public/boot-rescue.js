// Rescue of a version broken while loading. A classic script, outside the bundle (public/), run before the app: an
// error before the app has started (main.tsx sets data-app-started on <html>) means its update toast can never show.
// Then the version deployed is switched to at once (`ordoSwitchVersion`, public/version-switch.js, loaded just before),
// and the page reloads into it. Once per tab session, so a version that still breaks cannot loop.
(function () {
  var KEY = 'ordo-boot-rescued';
  var tried = false;

  /**
   * On an error before the app has started: switches to the version deployed.
   * @returns {void}
   */
  function rescue() {
    if (tried || document.documentElement.hasAttribute('data-app-started') || !window.ordoSwitchVersion) return;
    tried = true;
    try {
      if (sessionStorage.getItem(KEY)) return;
      sessionStorage.setItem(KEY, '1');
    } catch (error) {
      return;
    }
    window.ordoSwitchVersion();
  }

  window.addEventListener('error', rescue);
  window.addEventListener('unhandledrejection', rescue);
})();

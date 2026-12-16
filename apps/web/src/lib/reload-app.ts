declare global {
  interface Window {
    /** Switch to the version deployed (public/version-switch.js, loaded by index.html): whether a new one takes over. */
    ordoSwitchVersion?: () => Promise<boolean>;
  }
}

/**
 * Reloads the page on the version deployed. The installed app serves its pages from its cache: the new version is
 * looked for, and when there is one, it takes over first and the page reloads once it is active
 * (`ordoSwitchVersion`, public/version-switch.js); else a plain reload.
 * @returns {Promise<void>} Reload asked.
 */
export async function reloadApp(): Promise<void> {
  if (await window.ordoSwitchVersion?.()) return;
  window.location.reload();
}

import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Version of this build, sent by its pages with every request (`x-ordo-version`): the API refuses the writes of a page
 * of another version than the one deployed with it.
 */
const VERSION = new Date().toISOString();

/**
 * Writes the version of the build beside it: `version.json`, read by the API when it starts (the version deployed),
 * and `version.js`, loaded by the service worker (the version of its own requests, push-sw.js).
 * @returns {Plugin} Plugin.
 */
function versionFiles(): Plugin {
  return {
    name: 'ordo-version-files',
    apply: 'build',
    /**
     * Adds both files to the build.
     * @returns {void}
     */
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: VERSION }) });
      this.emitFile({ type: 'asset', fileName: 'version.js', source: `self.ORDO_VERSION = ${JSON.stringify(VERSION)};\n` });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  define: { __ORDO_VERSION__: JSON.stringify(VERSION) },
  plugins: [
    react(),
    versionFiles(),
    // Installable app: the interface is cached (it opens without network), the data never is (/api always
    // goes to the server). A new version is offered, not forced (see UpdatePrompt).
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Ordo',
        short_name: 'Ordo',
        description: 'Projets, tâches, temps, agenda, mails et facturation.',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,webp,svg,woff2}'],
        // Pages of the app open the cached interface; the API and its downloads are never served from the cache.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // The app bundle is large (charts, calendar, editors…).
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        // Push notifications: the handlers of `push` and `notificationclick`, a classic script of public/, after the
        // version of the build its requests carry.
        importScripts: ['/version.js', '/push-sw.js'],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // The libraries every page needs, apart from the code of the app: a deployment that only changes the app leaves
        // them in the cache of the browser. Pages and the libraries of a few pages are split by their lazy imports.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
            { name: 'mantine', test: /node_modules[\\/](@mantine[\\/](core|hooks)|@floating-ui)[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});

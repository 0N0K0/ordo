/**
 * Push notifications of this device (Web Push): the service worker of the app (`public/push-sw.js`, imported by the
 * generated one) shows the rings the server pushes while the app is closed; this module reads this device (its support,
 * its subscription, its name, the key of the server as the Push API takes it). Subscribing this device, and telling the
 * API, is `api/push.ts`; what the service worker tells the open app is heard by `usePushListener`.
 */

/**
 * Whether this browser can receive push notifications (service worker, Push API, notifications).
 * @returns {boolean} Supported.
 */
export function pushSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
}

/**
 * Registration of the service worker of the app, if it runs one (none in development).
 * @returns {Promise<ServiceWorkerRegistration | undefined>} Registration.
 */
export async function pushRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  return pushSupported() ? navigator.serviceWorker.getRegistration() : undefined;
}

/**
 * Push subscription of this device, if any.
 * @returns {Promise<PushSubscription | null>} Subscription.
 */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
  return (await pushRegistration())?.pushManager.getSubscription() ?? null;
}

/** Browsers, as their user agents tell them (the first that matches: Edge and Opera say « Chrome » too). */
const BROWSERS: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

/** Systems, as the user agents tell them. */
const SYSTEMS: [RegExp, string][] = [
  [/Android/, 'Android'],
  [/iPhone|iPad/, 'iOS'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

/**
 * Device as the user reads it in the list (« Chrome · Android »), from the user agent.
 * @param {string} [userAgent] User agent. Optional. Default = this browser's.
 * @returns {string} Label.
 */
export function deviceLabel(userAgent: string = navigator.userAgent): string {
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1] ?? 'Navigateur';
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  return [browser, system].filter(Boolean).join(' · ');
}

/**
 * Key of the server as the Push API takes it (base64url to bytes).
 * @param {string} key Public VAPID key (base64url).
 * @returns {Uint8Array<ArrayBuffer>} Bytes.
 */
export function vapidKeyBytes(key: string): Uint8Array<ArrayBuffer> {
  const base64 = `${key}${'='.repeat((4 - (key.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

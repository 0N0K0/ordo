import { sendPushRemoval, sendPushSubscription, type PushDevice } from '.';
import { currentPushSubscription, deviceLabel, pushRegistration, pushSupported, vapidKeyBytes } from '../lib/push';

/**
 * Subscribes this device to the push notifications: the permission asked, the service worker subscribed with the key
 * of the server, the subscription given to the API.
 * @param {string} publicKey Public VAPID key of the server.
 * @returns {Promise<void>} Done.
 * @throws {Error} Unsupported, no service worker (development), permission refused: the message tells what to do.
 */
export async function subscribeThisDevice(publicKey: string): Promise<void> {
  if (!pushSupported()) throw new Error('Ce navigateur ne reçoit pas de notifications push.');
  const worker = await pushRegistration();
  if (!worker) throw new Error('Les notifications push demandent le service worker de l’app (l’app installée ou servie en production).');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Les notifications sont refusées pour Ordo : autorisez-les dans les réglages du site de ce navigateur.');
  const subscription = (await worker.pushManager.getSubscription()) ?? (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(publicKey) }));
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('Le navigateur n’a pas donné d’abonnement push.');
  await sendPushSubscription({ endpoint, p256dh: keys.p256dh, auth: keys.auth, label: deviceLabel() });
}

/**
 * Unsubscribes this device: its browser subscription ended and its device removed from the API.
 * @param {readonly PushDevice[]} devices Devices of the user (this one found by its endpoint).
 * @returns {Promise<void>} Done.
 */
export async function unsubscribeThisDevice(devices: readonly PushDevice[]): Promise<void> {
  const subscription = await currentPushSubscription();
  if (!subscription) return;
  const device = devices.find((item) => item.endpoint === subscription.endpoint);
  await subscription.unsubscribe();
  if (device) await sendPushRemoval(device.id);
}

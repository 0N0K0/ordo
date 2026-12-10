import { useEffect } from 'react';
import { loadRings, openRingTarget, ringPushed } from '../components/ringing';
import { pushSupported } from '../lib/push';

/** What the service worker tells the open tabs. */
type PushMessage = { type: 'ordo.push.ring'; key: string } | { type: 'ordo.push.changed' } | { type: 'ordo.push.open'; path: string; workspaceId: string | null };

/**
 * Hears the service worker while the app is open (from the mount to the unmount): a ring pushed while a tab is visible
 * sounds here (no notification then), a ring stopped or snoozed from a notification is followed, a notification opened
 * opens its page in its workspace.
 * @returns {void}
 */
export function usePushListener(): void {
  useEffect(() => listenToPushes(), []);
}

/**
 * Starts hearing the service worker (`usePushListener`).
 * @returns {() => void} Stops hearing.
 */
function listenToPushes(): () => void {
  if (!pushSupported()) return () => undefined;
  /**
   * Handles a message of the service worker.
   * @param {MessageEvent<PushMessage>} event Message.
   * @returns {void}
   */
  const onMessage = (event: MessageEvent<PushMessage>) => {
    const message = event.data;
    if (message?.type === 'ordo.push.ring') void ringPushed(message.key);
    else if (message?.type === 'ordo.push.changed') void loadRings();
    else if (message?.type === 'ordo.push.open') openRingTarget({ path: message.path, workspaceId: message.workspaceId });
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  return () => navigator.serviceWorker.removeEventListener('message', onMessage);
}

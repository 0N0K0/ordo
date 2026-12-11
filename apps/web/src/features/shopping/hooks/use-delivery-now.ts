import { useEffect, useState } from 'react';

/** Longest wait a timer of the browser holds (about 24 days): a later change is waited for again from there. */
const LONGEST_WAIT = 2 ** 31 - 1;

/**
 * Instant after which a delivery changes state by itself: the end of the period of the first delivery not received
 * still to come (it becomes « En retard » then); none when no delivery is waiting for its end.
 * @param {readonly { windowTo: string | null, receivedAt: string | null }[]} deliveries Deliveries.
 * @param {number} now Now (ms).
 * @returns {number | null} Instant (ms).
 */
export function nextDeliveryChange(deliveries: readonly { windowTo: string | null; receivedAt: string | null }[], now: number): number | null {
  const ends = deliveries.flatMap((delivery) => (delivery.receivedAt || !delivery.windowTo ? [] : [new Date(delivery.windowTo).getTime()])).filter((end) => end >= now);
  return ends.length ? Math.min(...ends) : null;
}

/**
 * Now, as the states of some deliveries read it: changed only when one of them changes state by itself (the end of
 * the period of one not received passes: « En retard »), never every minute; the page showing them is drawn again
 * then only.
 * @param {readonly { windowTo: string | null, receivedAt: string | null }[]} deliveries Deliveries shown.
 * @returns {number} Now (ms), as of the last change.
 */
export function useDeliveryNow(deliveries: readonly { windowTo: string | null; receivedAt: string | null }[]): number {
  const [now, setNow] = useState(() => Date.now());
  const next = nextDeliveryChange(deliveries, now);
  useEffect(() => {
    if (next === null) return;
    // Just after the end: its state is « En retard » from then (an end passed, strictly).
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.max(next - Date.now() + 1, 0), LONGEST_WAIT));
    return () => window.clearTimeout(timer);
  }, [next, now]);
  return now;
}

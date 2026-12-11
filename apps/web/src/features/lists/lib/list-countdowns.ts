import { listPath } from '../../../app/pages';
import type { CountdownItem } from '../../countdowns/lib/countdowns';

/**
 * A list as the timers launched for it (its saved timers) keep it: its ring links to its page.
 * @param {{ id: string, label: string }} list List.
 * @returns {CountdownItem} Item.
 */
export const listCountdownItem = (list: { id: string; label: string }): CountdownItem => ({ listId: list.id, subject: list.label, path: listPath(list.id), linkLabel: 'Ouvrir la liste' });

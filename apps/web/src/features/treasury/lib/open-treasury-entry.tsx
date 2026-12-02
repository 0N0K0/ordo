import { openFormPanel } from '../../../components/panels/panels';
import { TreasuryEntryPanel } from '../components/TreasuryEntryPanel';

/**
 * Opens an entry known by its id in the side panel (`TreasuryEntryPanel`): the actual entry realizing an occurrence of
 * a forecast, or that forecast.
 * @param {string} id Entry.
 * @returns {() => void} Closes the panel.
 */
export const openTreasuryEntry = (id: string): (() => void) => openFormPanel('Modifier le mouvement', (close) => <TreasuryEntryPanel id={id} onDone={close} />, 'lg');

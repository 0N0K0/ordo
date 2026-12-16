import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HouseIcon } from '@phosphor-icons/react';
import { ActionsMenu } from '../../src/components/actions/ActionsMenu';
import { IconAction } from '../../src/components/actions/IconAction';
import { ItemAvatar } from '../../src/components/items/ItemAvatar';
import { Themed } from './themed';

// A tree of entries ticked in a row (the saved places of an address field: a place, its zones): one `ActionsMenu`,
// a ticked entry read with the name of its tick, an entry kept open (`keepOpen`) leaving the menu open, the others closing it.

/**
 * The button opening the menu (`aria-expanded`: whether the menu is open).
 * @returns {HTMLElement} Button.
 */
const opener = () => screen.getByRole('button', { name: 'Choisir un lieu enregistré' });

/**
 * An entry of the menu, shown or in its opening transition (jsdom runs no transition).
 * @param {string | RegExp} name Its name.
 * @returns {HTMLElement} Entry.
 */
const entry = (name: string | RegExp) => screen.getByRole('menuitem', { name, hidden: true });

/**
 * The menu of a place and its zone, opened.
 * @param {{ onPlace: () => void, onZone: () => void, zoneTicked: boolean }} props What a click on each does, and whether the zone is ticked.
 * @returns {Promise<void>} Once open.
 */
async function openMenu({ onPlace, onZone, zoneTicked }: { onPlace: () => void; onZone: () => void; zoneTicked: boolean }) {
  render(
    <Themed>
      <ActionsMenu
        withinPortal={false}
        target={
          <IconAction label="Lieux enregistrés" size="sm" aria-label="Choisir un lieu enregistré">
            <HouseIcon aria-hidden />
          </IconAction>
        }
        items={[
          { section: 'Lieux enregistrés' },
          { label: 'Maison', icon: <ItemAvatar name="Maison" />, description: '1 rue A', onClick: onPlace },
          { label: 'Cuisine', icon: <ItemAvatar name="Cuisine" />, indent: 1, checked: zoneTicked, checkedLabel: 'Zone choisie', keepOpen: true, onClick: onZone },
        ]}
      />
    </Themed>,
  );
  await act(() => opener().click());
  // Its entries rendered once its opening starts.
  await act(() => new Promise((done) => setTimeout(done, 50)));
}

describe('a tree of ticked entries in ActionsMenu', () => {
  it('a zone ticked: read with its tick, the menu left open after it', async () => {
    const onZone = vi.fn();
    await openMenu({ onPlace: vi.fn(), onZone, zoneTicked: true });
    // Its tick after its label, read with it.
    const zone = entry(/Cuisine.*Zone choisie/);
    await act(() => zone.click());
    expect(onZone).toHaveBeenCalledTimes(1);
    expect(opener().getAttribute('aria-expanded')).toBe('true');
  });

  it('a place: no tick, its address under it, the menu closed after it', async () => {
    const onPlace = vi.fn();
    await openMenu({ onPlace, onZone: vi.fn(), zoneTicked: false });
    const place = entry(/Maison/);
    expect(place.textContent).toContain('1 rue A');
    // Not ticked: nothing read but its label.
    expect(entry(/Cuisine/)).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: /Zone choisie/, hidden: true })).toBeNull();
    await act(() => place.click());
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(opener().getAttribute('aria-expanded')).toBe('false');
  });
});

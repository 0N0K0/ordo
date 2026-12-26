import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TIME_SPENT_DRAFT_MESSAGE } from '@ordo/shared';
import { PlusIcon } from '@phosphor-icons/react';
import { ActionButton } from '../../src/components/actions/ActionButton';
import { DraftButton } from '../../src/components/actions/DraftButton';
import { newDraftEntry } from '../../src/components/actions/draft-entries';
import { Themed } from './themed';

// The state button « Brouillon » / « Actif » of the header of a panel, and « Nouveau brouillon » of the menu of
// « Nouveau » (`docs/business-rules/cross-cutting/drafts.md`, « À l’écran »).

const sent = vi.hoisted(() => [] as { ids: readonly string[]; draft: boolean }[]);
vi.mock('../../src/hooks/use-set-draft', () => ({
  useSetDraft: () => ({
    isPending: false,
    mutateAsync: (variables: { ids: readonly string[]; draft: boolean }) => {
      sent.push(variables);
      return Promise.resolve();
    },
  }),
}));
const refusal = vi.hoisted(() => ({ message: null as string | null }));
vi.mock('../../src/hooks/use-draft-refusal', () => ({ useDraftRefusal: () => refusal.message }));
vi.mock('../../src/components/feedback/notify', () => ({ notifyWithUndo: vi.fn(), onMutationError: vi.fn(), notifyFailure: vi.fn() }));

describe('DraftButton', () => {
  it('named after its state, pressed for a draft; a click makes it active', async () => {
    render(
      <Themed>
        <DraftButton kind="TASK" item={{ id: 't', label: 'Bilan', draft: true }} type="Tâche" feminine />
      </Themed>,
    );
    const button = screen.getByRole('button', { name: 'Brouillon, Bilan' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    await act(() => button.click());
    expect(sent.at(-1)).toEqual({ ids: ['t'], draft: false, leaveRefused: true });
  });

  it('an active one: « Active », not pressed; a click makes it a draft', async () => {
    render(
      <Themed>
        <DraftButton kind="ROUTINE" item={{ id: 'r', label: 'Arroser', draft: false }} type="Routine" feminine />
      </Themed>,
    );
    const button = screen.getByRole('button', { name: 'Active, Arroser' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    await act(() => button.click());
    expect(sent.at(-1)).toEqual({ ids: ['r'], draft: true, leaveRefused: true });
  });

  it('read only (archived): disabled', () => {
    render(
      <Themed>
        <DraftButton kind="LIST" item={{ id: 'l', label: 'Valise', draft: false }} type="Liste" feminine readOnly />
      </Themed>,
    );
    expect((screen.getByRole('button', { name: 'Active, Valise' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a refusal the API foresees (time spent): disabled, nothing sent', async () => {
    refusal.message = TIME_SPENT_DRAFT_MESSAGE;
    const before = sent.length;
    render(
      <Themed>
        <DraftButton kind="TASK" item={{ id: 'x', label: 'Chrono', draft: false }} type="Tâche" feminine />
      </Themed>,
    );
    const button = screen.getByRole('button', { name: 'Active, Chrono' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    await act(() => button.click());
    expect(sent.length).toBe(before);
    refusal.message = null;
  });
});

describe('« Nouveau » and « Nouveau brouillon »', () => {
  it('the button creates active, the entry of its menu creates a draft', async () => {
    const create = vi.fn();
    render(
      <Themed>
        <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => create(false)} menu={[newDraftEntry(() => create(true))]}>
          Nouvelle tâche
        </ActionButton>
      </Themed>,
    );
    await act(() => screen.getByRole('button', { name: 'Nouvelle tâche' }).click());
    expect(create).toHaveBeenLastCalledWith(false);
    await act(() => screen.getByRole('button', { name: 'Autres façons « Nouvelle tâche »' }).click());
    await act(() => new Promise((done) => setTimeout(done, 50)));
    await act(() => screen.getByRole('menuitem', { name: /Nouveau brouillon/, hidden: true }).click());
    expect(create).toHaveBeenLastCalledWith(true);
  });
});

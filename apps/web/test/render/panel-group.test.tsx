import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PanelGroup } from '../../src/components/panels/DetailLayout';
import { Themed } from './themed';

// A folded group of a panel keeps its fields mounted but does not draw them again while folded (`FoldedFields`); a
// field in error unfolds it, with the values of the form as they are now.

/**
 * A folded group whose field shows a value, in error or not.
 * @param {{ value: string, invalid: boolean }} props Value of its field, and whether it is in error.
 * @returns {JSX.Element} Group.
 */
function Folded({ value, invalid }: { value: string; invalid: boolean }) {
  return (
    <PanelGroup title="Classement" collapsible defaultExpanded={false} invalid={invalid}>
      <input aria-label="Priorité" value={value} readOnly />
    </PanelGroup>
  );
}

describe('a folded group of a panel', () => {
  it('unfolds on an error, its field showing the value changed while folded', () => {
    const { rerender } = render(<Folded value="Basse" invalid={false} />, { wrapper: Themed });
    const heading = screen.getByRole('button', { name: /Classement/ });
    expect(heading.getAttribute('aria-expanded')).toBe('false');
    rerender(<Folded value="Haute" invalid={false} />);
    rerender(<Folded value="Urgente" invalid />);
    expect(screen.getByRole('button', { name: /Classement/ }).getAttribute('aria-expanded')).toBe('true');
    expect((screen.getByLabelText('Priorité') as HTMLInputElement).value).toBe('Urgente');
  });

  it('stays unfolded once the error is fixed', () => {
    const { rerender } = render(<Folded value="Basse" invalid />, { wrapper: Themed });
    rerender(<Folded value="Basse" invalid={false} />);
    expect(screen.getByRole('button', { name: /Classement/ }).getAttribute('aria-expanded')).toBe('true');
  });
});

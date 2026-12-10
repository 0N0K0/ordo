import { Group, List, Radio, Stack, Text } from '@mantine/core';
import { TrashIcon, XIcon } from '@phosphor-icons/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { ActionButton } from '../actions/ActionButton';
import { DialogFooter } from './DialogFooter';
import { focusUntouched } from './focus-untouched';

interface DestructiveActionsProps {
  onConfirm: () => void;
  onCancel: () => void;
  /** The action runs (its button waits). Optional. Default = false. */
  loading?: boolean;
  /** Label of the confirmation (« Supprimer », « Retirer »…). Optional. Default = « Supprimer ». */
  confirmLabel?: string;
  /** Icon before the confirmation label. Optional. Default = a trash. */
  confirmIcon?: ReactNode;
  /** The confirmation waits for a choice of the dialog (a field still empty) or for what it loads; disabled when the dialog opens, it gets the focus once enabled, unless the user moved it meanwhile. Optional. Default = false. */
  disabled?: boolean;
}

/**
 * Buttons of every destructive dialog, bottom-right: the confirmation first (filled red), then Cancel (light); in the
 * footer of the modal, always visible (`DialogFooter`).
 * @param {DestructiveActionsProps} props Component props.
 * @returns {JSX.Element} Buttons.
 */
export function DestructiveActions({ onConfirm, onCancel, loading = false, confirmLabel = 'Supprimer', confirmIcon = <TrashIcon aria-hidden />, disabled = false }: DestructiveActionsProps) {
  const group = useRef<HTMLDivElement>(null);
  // Disabled at opening (what it waits for loads): the focus it could not take then, given once enabled, unless the
  // user moved it meanwhile (`focusUntouched`).
  const waiting = useRef(disabled);
  // Where the focus was once the dialog opened (after its own first focus, the next frame).
  const opening = useRef<Element | null | undefined>(undefined);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      opening.current = document.activeElement;
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!waiting.current || disabled) return;
    waiting.current = false;
    const button = group.current?.querySelector<HTMLButtonElement>('button');
    if (button && focusUntouched(document.activeElement, { body: document.body, dialog: button.closest('[role="dialog"]'), opening: opening.current })) button.focus();
  }, [disabled]);
  return (
    <DialogFooter>
      <Group ref={group} justify="flex-end" gap="sm">
        <ActionButton danger icon={confirmIcon} onClick={onConfirm} loading={loading} disabled={disabled} data-autofocus>
          {confirmLabel}
        </ActionButton>
        <ActionButton priority="secondary" icon={<XIcon aria-hidden />} onClick={onCancel}>
          Annuler
        </ActionButton>
      </Group>
    </DialogFooter>
  );
}

/**
 * « Supprimer » button of a form (its trash icon, filled red); the deletion asks for a confirmation (confirmDestructive).
 * @param {{ onClick: () => void, loading?: boolean, children?: ReactNode }} props Component props: the label defaults to « Supprimer ».
 * @returns {JSX.Element} Button.
 */
export function DeleteButton({ onClick, loading = false, children = 'Supprimer' }: { onClick: () => void; loading?: boolean; children?: ReactNode }) {
  return (
    <ActionButton danger icon={<TrashIcon aria-hidden />} onClick={onClick} loading={loading}>
      {children}
    </ActionButton>
  );
}

/** Last sentence of every destructive confirmation. */
// eslint-disable-next-line no-restricted-syntax -- the one place the sentence is written.
const IRREVERSIBLE = 'Cette action est irréversible.';

/**
 * Risks of a destructive dialog, the same everywhere: what the action does and loses, then « Cette action est
 * irréversible. » (unless it can be undone by the opposite action: a conversion).
 * @param {{ children: ReactNode, reversible?: boolean }} props Component props: the risks (a sentence, or more), and whether the opposite action undoes it.
 * @returns {JSX.Element} Text.
 */
export function DestructiveRisks({ children, reversible = false }: { children: ReactNode; reversible?: boolean }) {
  return (
    <Text size="sm" component="div">
      {children}
      {!reversible && ` ${IRREVERSIBLE}`}
    </Text>
  );
}

/**
 * A list inside the risks of a destructive dialog (what is lost, what is kept), after its heading (« Elle perd : »);
 * nothing without items.
 * @param {{ heading: string, items: readonly string[] }} props Component props: the heading, then the items, one per line.
 * @returns {JSX.Element | null} Heading and list.
 */
export function RiskList({ heading, items }: { heading: string; items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <>
      {' '}
      {heading}
      <List size="sm" mt={4} mb={4}>
        {items.map((item) => (
          <List.Item key={item}>{item}</List.Item>
        ))}
      </List>
    </>
  );
}

/** What a deletion does with what hangs from the element: kept (detached), or deleted along. */
type CascadeMode = 'detach' | 'delete';

/**
 * Choice of a deletion for what hangs from the element (sub-tasks, projects…): keep it, or delete it along, for good.
 * @param {{ label: string, keepLabel: string, value: CascadeMode, onChange: (mode: CascadeMode) => void }} props Question, what keeping does, choice and its change.
 * @returns {JSX.Element} Choice.
 */
export function CascadeChoice({ label, keepLabel, value, onChange }: { label: string; keepLabel: string; value: CascadeMode; onChange: (mode: CascadeMode) => void }) {
  return (
    <Radio.Group label={label} value={value} onChange={(mode) => onChange(mode as CascadeMode)}>
      <Stack gap="xs" mt="xs">
        <Radio value="detach" label={keepLabel} />
        <Radio value="delete" label="Les supprimer aussi, définitivement" color="red" />
      </Stack>
    </Radio.Group>
  );
}

import { Stack, Text } from '@mantine/core';
import { useId, type ReactNode } from 'react';
import { ActionButton } from '../actions/ActionButton';
import { FormActions } from './FormActions';

/** One answer of a question: its button. */
export interface Choice<T> {
  value: T;
  label: string;
  icon: ReactNode;
  /** Destructive answer (red). Optional. Default = false. */
  danger?: boolean;
}

/**
 * Answers of a question asked in a modal: the question, then, in the footer always visible (`FormActions`), one button
 * per answer (one under the other, a group named by the question) and « Annuler » bottom-right. With an answer that
 * deletes (`danger`), « Annuler » takes the focus when the modal opens: Entrée does not delete without a choice.
 * @param {{ question: ReactNode, choices: readonly Choice<T>[], onAnswer: (value: T | null) => void }} props Question, answers, and what to do with the answer (null: cancelled).
 * @returns {JSX.Element} Choices.
 */
export function ChoiceList<T>({ question, choices, onAnswer }: { question: ReactNode; choices: readonly Choice<T>[]; onAnswer: (value: T | null) => void }) {
  const questionId = useId();
  return (
    <Stack gap="md">
      <Text size="sm" id={questionId}>
        {question}
      </Text>
      <FormActions
        onCancel={() => onAnswer(null)}
        submitLabel={null}
        focusCancel={choices.some((choice) => choice.danger)}
        above={
          <Stack gap="xs" role="group" aria-labelledby={questionId}>
            {choices.map((choice) => (
              <ActionButton key={String(choice.value)} danger={choice.danger} icon={choice.icon} onClick={() => onAnswer(choice.value)}>
                {choice.label}
              </ActionButton>
            ))}
          </Stack>
        }
      />
    </Stack>
  );
}

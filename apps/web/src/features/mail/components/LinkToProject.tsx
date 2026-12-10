import { formCallbacks } from '../../../components/feedback/form-feedback';
import { Popover, Stack } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { FolderSimplePlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ProjectSelect } from '../../tasks/components/task-ui';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useMailActions } from '../api';
import { ActionButton } from '../../../components/actions/ActionButton';

/**
 * "Lier à un projet": a copy of the mail is kept in the chosen project, and the next messages of the
 * conversation follow it.
 * @param {{ accountId: string, folder: string, uid: number, linkedProjectIds: string[] }} props Mail location.
 * @returns {JSX.Element} Button with its popover.
 */
export function LinkToProject({ accountId, folder, uid, linkedProjectIds }: { accountId: string; folder: string; uid: number; linkedProjectIds: string[] }) {
  const { context } = useTaskContext();
  const { link } = useMailActions();
  const [opened, { toggle, close }] = useDisclosure(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  return (
    <Popover opened={opened} onChange={(value) => !value && close()} width={340} position="bottom-end" shadow="md" trapFocus>
      <Popover.Target>
        <ActionButton priority="secondary" size="xs" icon={<FolderSimplePlusIcon aria-hidden />} onClick={toggle}>
          Lier à un projet
        </ActionButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm">
          {context && <ProjectSelect context={context} label="Projet" value={projectId} onChange={setProjectId} comboboxProps={{ withinPortal: false }} data-autofocus />}
          <ActionButton
            icon={<FolderSimplePlusIcon aria-hidden />}
            disabled={!projectId || linkedProjectIds.includes(projectId)}
            loading={link.isPending}
            onClick={() =>
              projectId &&
              link.mutate(
                { accountId, folder, uid, projectId },
                formCallbacks(null, 'Mail lié au projet : les réponses suivantes le seront aussi.', () => {
                  setProjectId(null);
                  close();
                }),
              )
            }
          >
            Lier
          </ActionButton>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

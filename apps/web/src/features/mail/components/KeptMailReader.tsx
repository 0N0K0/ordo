import { Badge, Group, Stack, Text } from '@mantine/core';
import { LinkBreakIcon } from '@phosphor-icons/react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { Comments } from '../../comments/components/Comments';
import { useConfirmUnlink } from '../hooks/use-confirm-unlink';
import type { LinkedMail } from '../api';
import { MailBody } from './MailBody';
import { MailFiles, MailHeader } from './MailHeader';
import { ARCHIVED_PROJECT_HINT } from './MailReader';

interface KeptMailReaderProps {
  /** Copy kept in the project. */
  mail: LinkedMail;
  projectId: string;
  /** The project is archived: read only. */
  archived: boolean;
  /** The copy unlinked (deleted). */
  onDeleted: () => void;
}

/**
 * A mail of a project read from its copy kept in Ordo (its box removed, or the mail gone from the server): header with
 * a « Copie » badge, files, body and comments (read only: a comment is added to a mail checked on its server); no reply
 * (no box to send from); « Détacher du projet », disabled in an archived project.
 * @param {KeptMailReaderProps} props Component props.
 * @returns {JSX.Element} Reader.
 */
export function KeptMailReader({ mail, projectId, archived, onDeleted }: KeptMailReaderProps) {
  const confirmUnlink = useConfirmUnlink(onDeleted);
  return (
    <Stack gap="md">
      <MailHeader
        subject={mail.subject}
        from={mail.from}
        to={mail.to}
        cc={mail.cc}
        date={mail.date}
        extra={
          <Group gap={4} mt={4}>
            <Badge size="sm" variant="light" color="gray">
              Copie
            </Badge>
          </Group>
        }
      />
      <Text size="sm" c="dimmed">
        Ce mail n’est plus dans une boîte mail : il est lu depuis sa copie gardée dans le projet.
      </Text>
      <Group gap="xs">
        <ActionButton danger size="xs" icon={<LinkBreakIcon aria-hidden />} disabled={archived} hint={archived ? ARCHIVED_PROJECT_HINT : undefined} onClick={() => confirmUnlink(mail.id)}>
          Détacher du projet
        </ActionButton>
      </Group>
      <MailFiles files={mail.attachments.filter((file) => !file.inline).map((file) => ({ key: file.id, name: file.filename, size: file.size, url: file.url }))} />
      <MailBody html={mail.html} text={mail.text} />
      {/* Read only: a comment is added to a mail checked at its place on its server, which a kept copy no longer has. */}
      <Comments target="MAIL" id={mail.messageId} projectId={projectId} readOnly />
    </Stack>
  );
}

import { IconAction } from '../../../components/actions/IconAction';
import { projectPath } from '../../../app/pages';
import { RemoveButton } from '../../../components/actions/RemoveButton';

import { ErrorAlert } from '../../../components/feedback/ErrorAlert';
import { DetailSkeleton } from '../../../components/feedback/Skeletons';
import { ItemBadge } from '../../../components/items/ItemBadge';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { Badge, Group, Stack } from '@mantine/core';
import {
  ArrowBendDoubleUpLeftIcon,
  ArrowBendUpLeftIcon,
  ArrowBendUpRightIcon,
  CheckCircleIcon,
  FlagIcon,
  EnvelopeSimpleIcon,
  LinkBreakIcon,
  PencilSimpleLineIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useOwnAddresses } from '../hooks/use-own-addresses';
import { Link } from 'react-router';

import { ON_ERROR } from '../../../components/feedback/notify';
import { useProjectTree } from '../../projects/api';
import { fetchMailDraft, mailQueryKey, useMailActions, useMailLabels, useMailMessage, useProjectMails, type MailView } from '../api';
import { MailOrganizeActions } from './MailOrganizeActions';
import { forwardOptions, replyOptions, splitDraftHtml, type SourceMail } from '../lib/compose-options';
import { escapeText } from '@ordo/shared';
import { LinkToProject } from './LinkToProject';
import { MailBody } from './MailBody';
import { MailFiles, MailHeader } from './MailHeader';
import { useMailComposer } from '../hooks/use-mail-composer';
import { useConfirmUnlink } from '../hooks/use-confirm-unlink';
import { useDeleteMails } from '../hooks/use-delete-mails';
import { Comments } from '../../comments/components/Comments';
import { useAsyncAction } from '../../../hooks/use-async-action';
import { ActionButton } from '../../../components/actions/ActionButton';

/**
 * Message read on the server, as a source of reply or forward.
 * @param {MailView} mail Message.
 * @returns {SourceMail} Source.
 */
function sourceOf(mail: MailView): SourceMail {
  return { ...mail, date: mail.date, location: { accountId: mail.accountId, folder: mail.folder, uid: mail.uid } };
}

/** Why the actions of a mail of an archived project are disabled. */
export const ARCHIVED_PROJECT_HINT = 'Projet archivé : en lecture seule.';

interface MailReaderProps {
  accountId: string;
  folder: string;
  uid: number;
  /** Mail of the drafts folder: it is resumed rather than answered. */
  isDraft?: boolean;
  /** Called once the mail is deleted (or moved away). */
  onDeleted: () => void;
  /** Opens the flags settings. */
  onManageLabels: () => void;
  /**
   * Project the mail is read from (its mails tab): unlinked from it rather than linked to a project, no move to
   * another folder (the folders are not shown), replies and forwards linked to it. Optional.
   */
  projectId?: string;
  /** Read from an archived project: no reply, forward, unlink nor comment change (read only). Optional. */
  archived?: boolean;
}

/**
 * Mail read live on the server: header, body, files and flags; reply, reply all, forward, done / to do,
 * flags, spam, move, mark as unread, delete, link to a project (from a project: unlink from it, no move).
 * @param {MailReaderProps} props Component props.
 * @returns {JSX.Element} Reader.
 */
export function MailReader({ accountId, folder, uid, isDraft, onDeleted, onManageLabels, projectId, archived = false }: MailReaderProps) {
  const { data: mail, isPending, error } = useMailMessage({ accountId, folder, uid });
  const { data: workspace } = useProjectTree();
  const { data: labels } = useMailLabels();
  const { setSeen, deleteDraft } = useMailActions();
  // « Supprimer »: to the trash at once (with « Annuler »), deleted for good once confirmed.
  const { deleteMails, busy: deleting } = useDeleteMails(onDeleted);
  // From a project, its copy of the mail (to unlink it).
  const { data: projectMails } = useProjectMails(projectId ?? '', Boolean(projectId));
  const compose = useMailComposer();
  const own = useOwnAddresses();
  const queryClient = useQueryClient();

  // Opening marks the mail as read: lists and counts are refreshed.
  useEffect(() => {
    if (mail) void queryClient.invalidateQueries({ queryKey: [...mailQueryKey], predicate: (query) => query.queryKey[1] !== 'message' });
  }, [mail, queryClient]);

  const copy = mail && projectMails?.find((item) => item.messageId === mail.messageId);

  // Unlinking from the project (its copy in Ordo deleted), confirmed.
  const confirmUnlink = useConfirmUnlink(onDeleted);

  // Opens the draft in the writing form; its next save replaces it.
  const { run: resume, loading: resuming } = useAsyncAction(
    async () => {
      const draft = await fetchMailDraft({ accountId, folder, uid });
      const parts = splitDraftHtml(draft.html ?? `<p>${escapeText(draft.text ?? '').replace(/\n/g, '<br>')}</p>`);
      compose({
        accountId,
        to: draft.to.map((item) => item.address),
        cc: draft.cc.map((item) => item.address),
        bcc: draft.bcc.map((item) => item.address),
        subject: draft.subject,
        body: parts.body,
        withSignature: parts.withSignature,
        quote: parts.quote,
        inReplyTo: draft.inReplyTo,
        references: draft.references,
        projectId: draft.projectId,
        sourceFiles: {
          from: { accountId, folder, uid },
          files: draft.attachments.filter((file) => !file.inline).map(({ index, filename, size }) => ({ index, filename, size })),
        },
        draft: { accountId, folder, uid },
      });
    },
    { fallback: 'Brouillon illisible.' },
  );

  if (isPending) return <DetailSkeleton fields={0} />;
  if (error || !mail) {
    return <ErrorAlert>{error?.message ?? 'Mail introuvable.'}</ErrorAlert>;
  }

  const files = mail.attachments.filter((file) => !file.inline);
  // An archived project is read only: its mail is answered from the page Mails.
  const readOnly = archived ? { disabled: true, hint: ARCHIVED_PROJECT_HINT } : {};

  /**
   * Asks for confirmation before deleting the draft for good.
   * @returns {void}
   */
  const confirmDeleteDraft = () => {
    confirmDestructive({
      title: 'Supprimer le brouillon',
      risks: <>Le brouillon « {mail.subject} » sera supprimé définitivement de la boîte.</>,
      run: () => deleteDraft.mutateAsync({ accountId, folder, uid }).then(() => onDeleted()),
      done: 'Brouillon supprimé.',
    });
  };
  const base = `/api/mail/${accountId}/attachment?folder=${encodeURIComponent(folder)}&uid=${uid}`;

  return (
    <Stack gap="md">
      <MailHeader
        subject={mail.subject}
        from={mail.from}
        to={mail.to}
        cc={mail.cc}
        date={mail.date}
        actions={
          <Group gap={4} wrap="nowrap">
            {!isDraft && (
              <MailOrganizeActions
                groups={[{ accountId, folder, uids: [uid] }]}
                done={mail.done}
                labelIds={mail.labelIds}
                onMoved={onDeleted}
                onManageLabels={onManageLabels}
                noMove={Boolean(projectId)}
              />
            )}
            <IconAction label="Marquer comme non lu" onClick={() => setSeen.mutate({ accountId, folder, uids: [uid], seen: false }, ON_ERROR)}>
              <EnvelopeSimpleIcon aria-hidden />
            </IconAction>
            <RemoveButton label="Supprimer" aria-label="Supprimer le mail" loading={deleting} onClick={() => deleteMails([{ accountId, folder, uids: [uid] }])} />
          </Group>
        }
        extra={
          (mail.linkedProjectIds.length > 0 || mail.labelIds.length > 0 || mail.done) && (
            <Group gap={4} mt={4}>
              {mail.done && (
                <Badge size="sm" variant="light" color="green" leftSection={<CheckCircleIcon weight="fill" aria-hidden />}>
                  Traité
                </Badge>
              )}
              {mail.labelIds
                .map((id) => labels?.find((label) => label.id === id))
                .filter((label) => label !== undefined)
                .map((label) => (
                  <ItemBadge key={label.id} item={label} size="sm" leftSection={<FlagIcon weight="fill" aria-hidden />} />
                ))}
              {mail.linkedProjectIds.map((projectId) => (
                <Badge key={projectId} size="sm" variant="light" component={Link} to={projectPath(projectId, 'mail')} style={{ cursor: 'pointer' }}>
                  {workspace?.projects.find((project) => project.id === projectId)?.label ?? 'Projet'}
                </Badge>
              ))}
            </Group>
          )
        }
      />
      {isDraft ? (
        <Group gap="xs">
          <ActionButton priority="secondary" size="xs" icon={<PencilSimpleLineIcon aria-hidden />} loading={resuming} onClick={() => void resume()}>
            Reprendre le brouillon
          </ActionButton>
          <ActionButton danger size="xs" icon={<TrashIcon aria-hidden />} onClick={confirmDeleteDraft}>
            Supprimer le brouillon
          </ActionButton>
        </Group>
      ) : (
        <Group gap="xs">
          <ActionButton priority="secondary" size="xs" icon={<ArrowBendUpLeftIcon aria-hidden />} {...readOnly} onClick={() => compose(replyOptions(sourceOf(mail), false, own, projectId))}>
            Répondre
          </ActionButton>
          <ActionButton priority="secondary" size="xs" icon={<ArrowBendDoubleUpLeftIcon aria-hidden />} {...readOnly} onClick={() => compose(replyOptions(sourceOf(mail), true, own, projectId))}>
            Répondre à tous
          </ActionButton>
          <ActionButton priority="secondary" size="xs" icon={<ArrowBendUpRightIcon aria-hidden />} {...readOnly} onClick={() => compose(forwardOptions(sourceOf(mail), files, projectId))}>
            Transférer
          </ActionButton>
          {projectId ? (
            copy && (
              <ActionButton danger size="xs" icon={<LinkBreakIcon aria-hidden />} {...readOnly} onClick={() => confirmUnlink(copy.id)}>
                Détacher du projet
              </ActionButton>
            )
          ) : (
            <LinkToProject accountId={accountId} folder={folder} uid={uid} linkedProjectIds={mail.linkedProjectIds} />
          )}
        </Group>
      )}
      <MailFiles files={files.map((file) => ({ key: String(file.index), name: file.filename, size: file.size, url: `${base}&index=${file.index}` }))} />
      <MailBody html={mail.html} text={mail.text} />
      {/* A draft takes no comments: it gets another Message-ID at each save. */}
      {!isDraft && mail.messageId && <Comments target="MAIL" id={mail.messageId} mail={{ accountId, folder, uid }} projectId={projectId ?? null} readOnly={archived} />}
    </Stack>
  );
}

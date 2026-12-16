import { formCallbacks } from '../../../components/feedback/form-feedback';
import { Stack, Text } from '@mantine/core';
import { CLIENT_WITH_DOCUMENTS } from '@ordo/shared';
import { FormActions } from '../../../components/dialogs/FormActions';
import { useState, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { CascadeChoice, DestructiveActions, DestructiveRisks, RiskList } from '../../../components/dialogs/DestructiveActions';
import { TextSkeleton } from '../../../components/feedback/Skeletons';
import { useClientDocumentCount, useDeleteClient, useDeleteProject, useProjectLosses, type Client, type Project, type ProjectLosses } from '../api';
import { projectLossItems } from '../lib/project-losses';
import { countWith } from '../../../lib/text';

/**
 * What a deleted project takes along and what leaves it, without the numbers (they could not be counted): the
 * sentence of its confirmation.
 * @param {boolean} many Several projects (« leurs » instead of « ses »).
 * @returns {string} Sentence.
 */
function uncountedLosses(many: boolean): string {
  const [its, it] = many ? ['Leurs', 'eux'] : ['Ses', 'lui'];
  return (
    `${its} jalons, sprints, lien GitHub, vues, tableaux de bord, ressources, mails liés, dossiers de recherche de mails et temps passés rattachés à rien d’autre (non facturés) sont supprimés avec ${it}. ` +
    `${its} tâches ne sont pas supprimées : elles sortent ${many ? 'des projets' : 'du projet'} et perdent leur numéro, leur jalon, leurs sprints, leur lien GitHub et leurs liens avec les tâches restées dans un projet ; ` +
    `${many ? 'leurs' : 'ses'} routines, évènements, alarmes, listes, autres temps passés, documents de facturation, mouvements de trésorerie et envois programmés restent, sans projet.`
  );
}

/**
 * What the deleted projects take along and what leaves them, counted when the dialog opens: a skeleton while
 * counting, the two lists once counted, the sentence without numbers when counting failed (told in a toast).
 * @param {{ losses: UseQueryResult<ProjectLosses>, many: boolean }} props Component props: the count, and whether several projects are deleted.
 * @returns {JSX.Element} Risks.
 */
function ProjectLossesRisk({ losses, many }: { losses: UseQueryResult<ProjectLosses>; many: boolean }) {
  if (losses.isError) return <> {uncountedLosses(many)}</>;
  if (!losses.data) return <TextSkeleton lines={2} />;
  const { deleted, kept } = projectLossItems(losses.data, many);
  return (
    <>
      <RiskList heading={`Ce qui est supprimé avec ${many ? 'eux' : 'lui'} :`} items={deleted} />
      <RiskList heading="Ce qui reste, sans projet :" items={kept} />
    </>
  );
}

interface DeleteClientDialogProps {
  client: Client;
  projectCount: number;
  /** « Archiver » action of the client (with its projects and contacts, told with its undo): offered instead. */
  onArchive: { label: string; icon: ReactNode; onClick: () => void };
  onDone: (deleted: boolean) => void;
}

/**
 * Client deletion confirmation, asking what to do with its projects; deleted along, what they take with them and what
 * leaves them is counted (the confirmation waits for the count). Its accounting documents are counted first: a client
 * that has some cannot be deleted, the dialog tells why (`CLIENT_WITH_DOCUMENTS`) and offers to archive it instead
 * (« Archiver », not on a client already archived) or to close it; while
 * counting, a skeleton in place of its texts, « Annuler » shown and « Supprimer » disabled; a count that failed: the
 * deletion offered as usual, the server refusing it then.
 * @param {DeleteClientDialogProps} props Component props.
 * @param {Client} props.client Client to delete.
 * @param {number} props.projectCount Number of its projects (archived included).
 * @param {{ label: string, icon: ReactNode, onClick: () => void }} props.onArchive « Archiver » action of the client, offered instead.
 * @param {(deleted: boolean) => void} props.onDone Called when the dialog closes.
 * @returns {JSX.Element} Dialog content.
 */
export function DeleteClientDialog({ client, projectCount, onArchive, onDone }: DeleteClientDialogProps) {
  const deleteClient = useDeleteClient();
  const [mode, setMode] = useState<'detach' | 'delete'>('detach');
  const withProjects = mode === 'delete' && projectCount > 0;
  // Counted once the projects are to be deleted with it.
  // Not counted again once the deletion runs or is done (the dialog closing).
  const losses = useProjectLosses(withProjects ? { clientId: client.id } : null, deleteClient.isPending || deleteClient.isSuccess);
  const documents = useClientDocumentCount(client.id, deleteClient.isPending || deleteClient.isSuccess);

  /**
   * Deletes the client with the chosen mode.
   * @returns {void}
   */
  const handleConfirm = () => {
    deleteClient.mutate(
      { id: client.id, deleteProjects: mode === 'delete' },
      formCallbacks(null, `Client « ${client.name} » supprimé.`, () => onDone(true)),
    );
  };

  if (documents.data) {
    return (
      <Stack gap="md">
        <Text size="sm">{CLIENT_WITH_DOCUMENTS}</Text>
        <Text size="sm">
          Le client « {client.name} » ne peut pas être supprimé : {countWith(documents.data, 'document comptable', ['son', 'ses'], 'documents comptables')} {documents.data > 1 ? 'le gardent' : 'le garde'} (acheteur,
          numéros). Archivé, il quitte les listes sans rien perdre.
        </Text>
        <FormActions
          submitLabel={client.archived ? null : onArchive.label}
          submitIcon={onArchive.icon}
          onSubmit={() => {
            onDone(false);
            onArchive.onClick();
          }}
          onCancel={() => onDone(false)}
          cancelLabel="Fermer"
        />
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      {/* Its documents being counted: the texts wait, « Annuler » stays and « Supprimer » waits too. */}
      {documents.isLoading ? (
        <TextSkeleton lines={2} />
      ) : (
        <>
          <DestructiveRisks>
            Le client « {client.name} »{withProjects ? ` et ${countWith(projectCount, 'projet', ['son', 'ses'])} (avec leurs sous-projets) seront supprimés` : ' sera supprimé'}{' '}
            définitivement. Pour le retirer de la liste sans perdre ses données, archivez-le plutôt.
            {withProjects && <ProjectLossesRisk losses={losses} many={projectCount > 1} />}
          </DestructiveRisks>
          {projectCount > 0 && <CascadeChoice label={`Que faire de ${countWith(projectCount, 'projet', ['son', 'ses'])} ?`} keepLabel="Les conserver, sans client" value={mode} onChange={setMode} />}
        </>
      )}
      <DestructiveActions onConfirm={handleConfirm} onCancel={() => onDone(false)} loading={deleteClient.isPending} disabled={losses.isLoading || documents.isLoading} />
    </Stack>
  );
}

interface DeleteProjectDialogProps {
  project: Project;
  /** Number of sub-projects, deleted along. */
  subProjectCount: number;
  onDone: (deleted: boolean) => void;
}

/**
 * Project deletion confirmation, with what it and its sub-projects take with them and what leaves them, counted when
 * it opens (the confirmation waits for the count).
 * @param {DeleteProjectDialogProps} props Component props.
 * @param {Project} props.project Project to delete.
 * @param {number} props.subProjectCount Number of sub-projects deleted along.
 * @param {(deleted: boolean) => void} props.onDone Called when the dialog closes.
 * @returns {JSX.Element} Dialog content.
 */
export function DeleteProjectDialog({ project, subProjectCount, onDone }: DeleteProjectDialogProps) {
  const deleteProject = useDeleteProject();
  // Not counted again once the deletion runs or is done (the dialog closing).
  const losses = useProjectLosses({ projectId: project.id }, deleteProject.isPending || deleteProject.isSuccess);

  /**
   * Deletes the project.
   * @returns {void}
   */
  const handleConfirm = () => {
    deleteProject.mutate(
      { id: project.id },
      formCallbacks(null, `Projet « ${project.label} » supprimé.`, () => onDone(true)),
    );
  };

  return (
    <Stack gap="md">
      <DestructiveRisks>
        Le projet « {project.label} »{subProjectCount > 0 && ` et ${countWith(subProjectCount, 'sous-projet', ['son', 'ses'])}`} {subProjectCount > 0 ? 'seront supprimés' : 'sera supprimé'}{' '}
        définitivement. Pour {subProjectCount > 0 ? 'les' : 'le'} retirer de la liste sans perdre de données, {subProjectCount > 0 ? 'archivez-les' : 'archivez-le'} plutôt.
        <ProjectLossesRisk losses={losses} many={subProjectCount > 0} />
      </DestructiveRisks>
      <DestructiveActions onConfirm={handleConfirm} onCancel={() => onDone(false)} loading={deleteProject.isPending} disabled={losses.isLoading} />
    </Stack>
  );
}

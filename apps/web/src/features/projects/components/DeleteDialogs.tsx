import { formCallbacks } from '../../../lib/form';
import { Stack } from '@mantine/core';
import { useState } from 'react';
import { CascadeChoice, DestructiveActions, DestructiveRisks } from '../../../components/dialogs/DestructiveActions';
import { useDeleteClient, useDeleteProject, type Client, type Project } from '../api';
import { countWith } from '../../../lib/text';

/**
 * What a deleted project takes along and what leaves it (the same for a project and for the projects of a client):
 * the sentence of its confirmation.
 * @param {boolean} many Several projects (« leurs » instead of « ses »).
 * @returns {string} Sentence.
 */
function projectLosses(many: boolean): string {
  const [its, it] = many ? ['Leurs', 'eux'] : ['Ses', 'lui'];
  return (
    `${its} jalons, sprints, lien GitHub, vues de tâches, tableaux de bord, ressources, copies de mails et temps passés rattachés à rien d’autre (non facturés) sont supprimés avec ${it}. ` +
    `${its} tâches ne sont pas supprimées : elles sortent ${many ? 'des projets' : 'du projet'} et perdent leur numéro, leur jalon, leurs sprints, leur lien GitHub et leurs liens avec les tâches restées dans un projet ; ` +
    `${many ? 'leurs' : 'ses'} routines, évènements, alarmes, fiches, autres temps passés, documents de facturation et mouvements de trésorerie restent, sans projet.`
  );
}

interface DeleteClientDialogProps {
  client: Client;
  projectCount: number;
  onDone: (deleted: boolean) => void;
}

/**
 * Client deletion confirmation, asking what to do with its projects.
 * @param {DeleteClientDialogProps} props Component props.
 * @param {Client} props.client Client to delete.
 * @param {number} props.projectCount Number of its projects (archived included).
 * @param {(deleted: boolean) => void} props.onDone Called when the dialog closes.
 * @returns {JSX.Element} Dialog content.
 */
export function DeleteClientDialog({ client, projectCount, onDone }: DeleteClientDialogProps) {
  const deleteClient = useDeleteClient();
  const [mode, setMode] = useState<'detach' | 'delete'>('detach');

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

  return (
    <Stack gap="md">
      <DestructiveRisks>
        Le client « {client.name} »{mode === 'delete' && projectCount > 0 ? ` et ${countWith(projectCount, 'projet', ['son', 'ses'])} (avec leurs sous-projets) seront supprimés` : ' sera supprimé'}{' '}
        définitivement.{mode === 'delete' && projectCount > 0 && ` ${projectLosses(true)}`} Pour le retirer de la liste sans perdre ses données, archivez-le plutôt.
      </DestructiveRisks>
      {projectCount > 0 && <CascadeChoice label={`Que faire de ${countWith(projectCount, 'projet', ['son', 'ses'])} ?`} keepLabel="Les conserver, sans client" value={mode} onChange={setMode} />}
      <DestructiveActions onConfirm={handleConfirm} onCancel={() => onDone(false)} loading={deleteClient.isPending} />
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
 * Project deletion confirmation.
 * @param {DeleteProjectDialogProps} props Component props.
 * @param {Project} props.project Project to delete.
 * @param {number} props.subProjectCount Number of sub-projects deleted along.
 * @param {(deleted: boolean) => void} props.onDone Called when the dialog closes.
 * @returns {JSX.Element} Dialog content.
 */
export function DeleteProjectDialog({ project, subProjectCount, onDone }: DeleteProjectDialogProps) {
  const deleteProject = useDeleteProject();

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
        définitivement. {projectLosses(subProjectCount > 0)} Pour {subProjectCount > 0 ? 'les' : 'le'} retirer de la liste sans perdre de données, {subProjectCount > 0 ? 'archivez-les' : 'archivez-le'} plutôt.
      </DestructiveRisks>
      <DestructiveActions onConfirm={handleConfirm} onCancel={() => onDone(false)} loading={deleteProject.isPending} />
    </Stack>
  );
}

import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { ProjectLosses } from '../src/features/projects/api';
import { projectLossesQueryKey, projectTreeQueryKey } from '../src/api/query-keys';
import { projectLossItems } from '../src/features/projects/lib/project-losses';

/** Nothing deleted, nothing left. */
const NONE: ProjectLosses = {
  milestones: 0,
  sprints: 0,
  githubLinks: 0,
  views: 0,
  dashboards: 0,
  resources: 0,
  mails: 0,
  mailSearches: 0,
  times: 0,
  comments: 0,
  tasks: 0,
  keptTimes: 0,
  routines: 0,
  events: 0,
  alarms: 0,
  lists: 0,
  shoppingLists: 0,
  shoppingOrders: 0,
  documents: 0,
  treasuryEntries: 0,
  scheduledMails: 0,
};

// The confirmation of the deletion of a project counts what goes with it and what stays, without project
// (`docs/features/cross-cutting/projects.md`).
describe('projectLossItems', () => {
  it('leaves out what the projects do not have', () => {
    expect(projectLossItems(NONE, false)).toEqual({ deleted: [], kept: [] });
  });

  it('counts each kind with the determiner of one project, agreed with its gender and number', () => {
    const { deleted, kept } = projectLossItems({ ...NONE, milestones: 3, sprints: 1, views: 1, dashboards: 2, mails: 2, mailSearches: 1, times: 5, comments: 2, routines: 1, events: 2, scheduledMails: 1 }, false);
    expect(deleted).toEqual([
      'ses 3 jalons',
      'son sprint',
      'sa vue',
      'ses 2 tableaux de bord',
      'ses 2 mails liés',
      'son dossier de recherche de mails',
      'ses 5 temps passés rattachés à rien d’autre (non facturés)',
      'les 2 commentaires de ces temps',
    ]);
    expect(kept).toEqual(['sa routine', 'ses 2 évènements', 'son envoi programmé']);
  });

  it('says « son » before a feminine word that elides', () => {
    expect(projectLossItems({ ...NONE, alarms: 1, lists: 1 }, false).kept).toEqual(['son alarme', 'sa liste']);
  });

  it('counts the shopping lists and orders left without their project', () => {
    expect(projectLossItems({ ...NONE, shoppingLists: 2, shoppingOrders: 1 }, false).kept).toEqual(['ses 2 listes d’achats', 'sa commande']);
  });

  it('says « leur » for several projects', () => {
    const { deleted, kept } = projectLossItems({ ...NONE, githubLinks: 1, resources: 4, tasks: 12, treasuryEntries: 3 }, true);
    expect(deleted).toEqual(['leur lien GitHub', 'leurs 4 ressources']);
    expect(kept).toEqual([
      'leurs 12 tâches (elles perdent leur numéro, leur jalon, leurs sprints, leur lien GitHub et leurs liens avec les tâches restées dans un projet)',
      'leurs 3 mouvements de trésorerie',
    ]);
  });

  it('tells what a single task loses, and the comment of a single time', () => {
    const { deleted, kept } = projectLossItems({ ...NONE, times: 1, comments: 1, tasks: 1 }, false);
    expect(deleted).toEqual(['son temps passé rattaché à rien d’autre (non facturé)', 'le commentaire de ce temps']);
    expect(kept).toEqual(['sa tâche (elle perd son numéro, son jalon, ses sprints, son lien GitHub et ses liens avec les tâches restées dans un projet)']);
  });

  it('calls the times kept « autres » only beside times deleted', () => {
    expect(projectLossItems({ ...NONE, keptTimes: 4 }, false).kept).toEqual(['ses 4 temps passés']);
    expect(projectLossItems({ ...NONE, times: 1, keptTimes: 4 }, false).kept).toEqual(['ses 4 autres temps passés']);
  });
});

describe('projectLossesQueryKey', () => {
  it('is out of the project tree: its refresh after a deletion never counts again on the projects gone', async () => {
    const client = new QueryClient();
    const key = projectLossesQueryKey({ projectId: 'p1' });
    client.setQueryData(key, NONE);
    await client.invalidateQueries({ queryKey: projectTreeQueryKey });
    expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  });
});

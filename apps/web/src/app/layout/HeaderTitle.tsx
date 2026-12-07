import { Anchor, Text } from '@mantine/core';
import { ancestorsOf, mapById } from '@ordo/shared';
import { Fragment, type ReactNode } from 'react';
import { Link, useLocation, useMatch } from 'react-router';
import { useProjectTree } from '../../features/projects/api';
import { WorkspaceSwitcher } from '../../features/workspaces/components/WorkspaceSwitcher';
import classes from './HeaderTitle.module.css';
import { CLIENT_ROUTE, clientPath, pageOfPath, PROJECT_ROUTE, projectPath } from '../pages';

interface Crumb {
  label: string;
  /** Link, or none for the page shown. */
  to?: string;
}

/**
 * Where the page is, after the workspace: the client and the projects above a project (each a link), the client of
 * a client page, or the name of the page.
 * @returns {Crumb[]} Crumbs.
 */
function useCrumbs(): Crumb[] {
  const { pathname } = useLocation();
  const projectId = useMatch(PROJECT_ROUTE)?.params.id;
  const clientId = useMatch(CLIENT_ROUTE)?.params.id;
  const { data: tree } = useProjectTree();

  if (projectId) {
    const project = tree?.projects.find((item) => item.id === projectId);
    if (!project || !tree) return [];
    // Its parents, top first (a cycle stops them).
    const parents = ancestorsOf(mapById(tree.projects), project.id).reverse();
    const crumbs: Crumb[] = [...parents.map((parent) => ({ label: parent.label, to: projectPath(parent.id) })), { label: project.label }];
    const client = tree.clients.find((item) => item.id === project.clientId);
    if (client) crumbs.unshift({ label: client.name, to: clientPath(client.id) });
    return crumbs;
  }
  if (clientId) {
    const client = tree?.clients.find((item) => item.id === clientId);
    return [{ label: client?.name ?? 'Client' }];
  }
  const label = pageOfPath(pathname)?.label;
  return label ? [{ label }] : [];
}

/**
 * Middle of the header, from the tablet on: the workspace (its menu on hover to switch or manage them), then, each
 * after a pipe, the name of the page, or the client and projects above a project, as links.
 * @returns {JSX.Element} Title.
 */
export function HeaderTitle() {
  const crumbs = useCrumbs();
  const separator: ReactNode = (
    <Text span c="dimmed" aria-hidden>
      |
    </Text>
  );
  return (
    <nav className={classes.title} aria-label="Emplacement">
      <WorkspaceSwitcher variant="text" />
      {crumbs.map((crumb, index) => (
        // eslint-disable-next-line no-restricted-syntax -- crumbs of the page, read only: its place is its key.
        <Fragment key={`${crumb.label}-${index}`}>
          {separator}
          {crumb.to ? (
            <Anchor component={Link} to={crumb.to} size="sm" c="inherit" className={classes.crumb}>
              {crumb.label}
            </Anchor>
          ) : (
            <Text span size="sm" className={classes.crumb} aria-current="page">
              {crumb.label}
            </Text>
          )}
        </Fragment>
      ))}
    </nav>
  );
}

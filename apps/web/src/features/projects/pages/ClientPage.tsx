import { subtreeOf } from '@ordo/shared';
import { useSettingsTab } from '../../../components/tabs/use-settings-tab';
import { SectionHeader } from '../../../components/page/SectionHeader';
import { countOf } from '../../../lib/text';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Stack, Text } from '@mantine/core';
import { FolderPlusIcon, FoldersIcon } from '@phosphor-icons/react';
import { useParams } from 'react-router';
import { ClientBillingSection } from '../../accounting/components/ClientBillingSection';
import { ProjectBillingPanel } from '../../accounting/components/ProjectBillingPanel';
import { PageSettings } from '../../../components/page/PageSettings';
import { SettingsTabPanel, SettingsTabs } from '../../../components/tabs/SettingsTabs';
import { ClientForm } from '../components/ClientForm';
import { useProjectTree } from '../api';
import { useEntityActions } from '../hooks/use-entity-actions';
import { EntityHeader } from '../components/EntityHeader';
import { EntitySkeleton } from '../components/EntityState';
import { DetailNotFound } from '../../../components/feedback/DetailNotFound';
import { ProjectList } from '../components/ProjectList';

/** Tabs of the settings sidebar. */
const SETTINGS_TABS = ['billing', 'client'] as const;

/**
 * Client detail page: header, its projects, then the accounting documents of the client and of its projects (and
 * sub-projects). Its billing data (details, services, contacts) and its name, color and icon: in the settings
 * sidebar.
 * @returns {JSX.Element} Page.
 */
export function ClientPage() {
  const { id } = useParams();
  const { data, isPending } = useProjectTree();
  const actions = useEntityActions();
  const [settingsTab, setSettingsTab] = useSettingsTab(SETTINGS_TABS);

  if (isPending) return <EntitySkeleton />;
  const client = data?.clients.find((item) => item.id === id);
  if (!data || !client) return <DetailNotFound what="Ce client" />;

  const projects = data.projects.filter((project) => project.clientId === client.id);
  // Its projects and their sub-projects: their documents show with its own.
  const projectIds = new Set(projects.flatMap((project) => [...subtreeOf(data.projects, project.id)]));

  return (
    <Stack gap="xl">
      <EntityHeader
        entity={{ type: 'client', item: client }}
        subtitle={
          <Text size="sm" c="dimmed">
            {countOf(projects.length, 'projet')}
          </Text>
        }
        extraActions={
          !client.archived && (
            <ActionButton icon={<FolderPlusIcon aria-hidden />} onClick={() => actions.openProjectForm(undefined, { clientId: client.id })}>
              Nouveau projet
            </ActionButton>
          )
        }
      />

      <PageSettings title="Paramètres du client">
        <SettingsTabs
          value={settingsTab}
          onChange={setSettingsTab}
          tabs={[
            { value: 'billing', label: 'Facturation' },
            { value: 'client', label: 'Nom, couleur et icône' },
          ]}
        >
          <SettingsTabPanel value="billing">
            <ClientBillingSection clientId={client.id} readOnly={client.archived} />
          </SettingsTabPanel>
          <SettingsTabPanel value="client">
            <ClientForm key={client.id} client={client} />
          </SettingsTabPanel>
        </SettingsTabs>
      </PageSettings>

      <Stack gap="sm">
        <SectionHeader title="Projets" />
        {projects.length === 0 ? (
          <EmptyState icon={<FoldersIcon aria-hidden />} message="Aucun projet pour ce client." />
        ) : (
          <ProjectList projects={projects} allProjects={data.projects} rootParentId={null} clientId={client.id} statuses={data.projectStatuses} />
        )}
      </Stack>

      <ProjectBillingPanel clientId={client.id} projectIds={projectIds} />
    </Stack>
  );
}

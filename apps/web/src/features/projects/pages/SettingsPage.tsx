import { PAGES, settingsPath } from '../../../app/pages';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { countBy } from '@ordo/shared';
import { PageHeader } from '../../../components/page/PageHeader';
import { teamWords } from '../../../components/people/people-options';
import { Stack } from '@mantine/core';
import { FoldersIcon, GithubLogoIcon, MapPinIcon, SquaresFourIcon, TagIcon, UsersIcon } from '@phosphor-icons/react';
import { Navigate } from 'react-router';
import { SettingsList } from '../../../components/settings/SettingsList';
import { GithubSettings } from '../../github/components/GithubSettings';
import { PlacesManager } from '../../geo/components/PlacesManager';
import { useTasksData } from '../../tasks/api';
import { ContributorsManager } from '../../people/components/ContributorsManager';
import { TeamMembers, TeamRelations } from '../../treasury/components/TeamPanel';
import { useActiveWorkspace } from '../../workspaces/api';
import { WorkspacesManager } from '../../workspaces/components/WorkspacesManager';
import { useProjectTree } from '../api';
import { useProjectStatusItems } from '../hooks/use-label-items';
import { CategoriesSettings } from '../../categories/components/CategoriesSettings';
import { SettingsGrid } from '../../../components/settings/SettingsGrid';
import { PageTabs } from '../../../components/tabs/PageTabs';

/** Tabs of the settings page. */
const SETTINGS_PAGE_TABS = ['projects', 'contributors', 'places', 'categories', 'github', 'workspaces'] as const;

/**
 * Settings of the whole workspace, in tabs: projects (statuses, categories), team or household, contributors and
 * relations, places (of the events, routines, travel times…), every category (what each one is usable for), GitHub and
 * the workspaces. The tab is kept in the URL (?tab=). The settings of the tasks (in every view of
 * tasks), the document tracking and the company (the invoicing), the calendar and the mail accounts are in the settings
 * sidebar of their views (old links lead there).
 * @returns {JSX.Element} Page.
 */
export function SettingsPage() {
  const { data } = useProjectTree();
  const statusItems = useProjectStatusItems();

  const { data: taskData } = useTasksData();
  const { perso } = useActiveWorkspace();
  const [tab, setTab, asked] = usePageTab(SETTINGS_PAGE_TABS);
  const assigneeUsage = countBy(taskData?.tasks ?? [], (task) => task.assigneeIds);

  const projects = data?.projects ?? [];
  const categoryUsage = countBy(projects, (project) => project.categories.map((category) => category.id));
  const statusUsage = countBy(projects, (project) => project.statusId);

  // Settings moved to their views.
  const moved: Record<string, string> = {
    tracking: perso ? PAGES.home.path : settingsPath(PAGES.accounting.path),
    company: perso ? PAGES.home.path : settingsPath(PAGES.accounting.path, 'company'),
    calendar: settingsPath(PAGES.calendar.path),
    mail: settingsPath(PAGES.mail.path),
    // In every view of tasks.
    tasks: settingsPath(PAGES.tasks.path),
  };
  if (asked && moved[asked]) return <Navigate to={moved[asked]} replace />;

  return (
    <Stack gap="lg">
      <PageHeader title={PAGES.settings.label} />
      <PageTabs value={tab} onChange={(value) => setTab(value, {}, { only: true })} keepMounted={false}>
        <PageTabs.List>
          <PageTabs.Tab value="projects" leftSection={<FoldersIcon aria-hidden />}>
            Projets
          </PageTabs.Tab>
          <PageTabs.Tab value="contributors" leftSection={<UsersIcon aria-hidden />}>
            {`${teamWords(perso).noun} et contributeurs`}
          </PageTabs.Tab>
          <PageTabs.Tab value="places" leftSection={<MapPinIcon aria-hidden />}>
            Lieux
          </PageTabs.Tab>
          <PageTabs.Tab value="categories" leftSection={<TagIcon aria-hidden />}>
            Catégories
          </PageTabs.Tab>
          <PageTabs.Tab value="github" leftSection={<GithubLogoIcon aria-hidden />}>
            GitHub
          </PageTabs.Tab>
          <PageTabs.Tab value="workspaces" leftSection={<SquaresFourIcon aria-hidden />}>
            Espaces
          </PageTabs.Tab>
        </PageTabs.List>
        <PageTabs.Panel value="projects">
          <SettingsGrid>
            <SettingsList
              title="Statuts de projet"
              description="Un projet a au plus un statut. L’ordre est celui des listes de sélection."
              noun="le statut"
              usageNoun={{ one: 'du projet', many: 'projets' }}
              items={data?.projectStatuses ?? []}
              usage={statusUsage}
              {...statusItems}
            />
            <CategoriesSettings
              usage="PROJECTS"
              colorRequired
              storageKey="project-categories"
              description="Un projet peut avoir plusieurs catégories. Une catégorie est partagée avec les autres fonctionnalités pour lesquelles elle est utilisable."
              usageNoun={{ one: 'du projet', many: 'projets' }}
              counts={categoryUsage}
            />
          </SettingsGrid>
        </PageTabs.Panel>
        <PageTabs.Panel value="contributors">
          <SettingsGrid>
            <TeamMembers />
            <TeamRelations />
            <ContributorsManager contributors={taskData?.contributors ?? []} usage={assigneeUsage} />
          </SettingsGrid>
        </PageTabs.Panel>
        {/* Places of the events, the routines, the travel times… of the whole app. */}
        <PageTabs.Panel value="places">
          <PlacesManager />
        </PageTabs.Panel>
        {/* Every category of the workspace, and what each one is usable for. */}
        <PageTabs.Panel value="categories">
          <CategoriesSettings
            storageKey="all-categories"
            description="Une seule liste pour toute l’application : cochez ce pour quoi chaque catégorie est utilisable. Une sous-catégorie n’est utilisable que pour ce pour quoi sa catégorie parente l’est."
          />
        </PageTabs.Panel>
        <PageTabs.Panel value="github">
          <GithubSettings />
        </PageTabs.Panel>
        <PageTabs.Panel value="workspaces">
          <WorkspacesManager />
        </PageTabs.Panel>
      </PageTabs>
    </Stack>
  );
}

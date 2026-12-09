import { MailHeaderActions } from './MailHeaderActions';
import { settingsPath, PAGES } from '../../../app/pages';
import { SectionHeader } from '../../../components/page/SectionHeader';
import { MailListControls } from './MailListControls';
import { MAIL_SORTS_ACROSS, shownKeptMails, type DoneFilter } from '../lib/mail-list';

import { Box, Grid, Paper, Stack, Text } from '@mantine/core';

import { EMPTY_MAIL_SEARCH, type MailSearchCriteria, type MailSearchSortBy } from '@ordo/shared';
import { useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import { notifySuccess } from '../../../components/feedback/notify';
import { useFillHeight } from '../../../hooks/use-fill-height';
import { AdvancedSearchHeader, AdvancedSearchPanel } from './AdvancedSearchPanel';
import { useKeptProjectMails, useMailAccounts } from '../api';
import classes from '../pages/MailPage.module.css';
import { ARCHIVED_PROJECT_HINT, MailReader } from './MailReader';
import { KeptMailReader } from './KeptMailReader';
import { MailListItem } from './MailListItem';
import { useOwnAddresses } from '../hooks/use-own-addresses';
import { MailSearchList } from './MailSearchFolders';
import { openSearchForm } from './open-search-form';
import panel from './ProjectMailsPanel.module.css';
import { useMailComposer } from '../hooks/use-mail-composer';
import { useMailSearch } from '../hooks/use-mail-search';
import { unarchived } from '../../../lib/archive';
import { MailSearchBar } from './MailSearchBar';

/**
 * Mails of a project read live in the boxes (every folder, the sent ones too: those whose copy is in the
 * project), with the options of the page Mails but the boxes and folders: search, advanced search, order, done
 * state, selection and its actions (done, flags, move, spam, delete…), paging, and the reader of the mail open; under
 * them, the mails kept in Ordo only (their box removed or archived, or gone from the server), read from their copy,
 * narrowed by the quick search and hidden during an advanced search or a done filter.
 * @param {{ projectId: string, archived: boolean }} props Component props (an archived project is read only).
 * @returns {JSX.Element} Mails.
 */
function ProjectLiveMails({ projectId, archived }: { projectId: string; archived: boolean }) {
  const navigate = useNavigate();
  // Text and advanced search, in the URL (apart from the other parameters of the project page).
  const mailSearch = useMailSearch('mail');
  const { text: search, debouncedText: debouncedSearch, advanced, advancedOpen, setAdvancedOpen } = mailSearch;
  const [sortParam, setSortParam] = useState('date-desc');
  const [doneFilter, setDoneFilter] = useState<DoneFilter>('all');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<{ accountId: string; folder: string; uid: number } | null>(null);
  // A mail kept in Ordo only, open from its copy.
  const [openCopy, setOpenCopy] = useState<string | null>(null);
  const kept = useKeptProjectMails(projectId);
  const own = useOwnAddresses();
  const keptOpen = kept.find((copy) => copy.id === openCopy) ?? null;
  const [fillRef, fillHeight] = useFillHeight(400);
  const [sortBy, direction] = sortParam.split('-') as [MailSearchSortBy, string];
  // The mails of the project, in every folder (the sent ones too); the advanced criteria narrow them.
  // The kept ones narrowed as the live list (quick search), none with criteria a copy cannot answer.
  const keptShown = shownKeptMails(kept, { text: debouncedSearch, advanced: Boolean(advanced), done: doneFilter });
  const criteria: MailSearchCriteria = advanced ? { ...advanced, projectId } : { ...EMPTY_MAIL_SEARCH, scope: 'all', state: doneFilter, text: debouncedSearch, projectId };
  // Flags are managed in the settings of the page Mails.
  const manageLabels = () => void navigate(settingsPath(PAGES.mail.path));

  /**
   * Back to the first page, the mail open closed (another list).
   * @returns {void}
   */
  const reset = () => {
    setPage(1);
    setOpen(null);
  };

  return (
    <div ref={fillRef} className={panel.panes} style={{ '--fill-height': fillHeight ? `${fillHeight}px` : undefined } as CSSProperties}>
      <Grid gap="md" classNames={{ root: panel.grid, inner: classes.gridInner }}>
        <Grid.Col span={{ base: 12, xl: 5 }} className={classes.column}>
          <Paper withBorder radius="md" className={classes.pane}>
            <Stack gap={6} p="xs" className={classes.listHeader}>
              {advanced ? (
                <AdvancedSearchHeader
                  open={advancedOpen}
                  onToggle={() => setAdvancedOpen(!advancedOpen)}
                  onQuit={() => {
                    mailSearch.setAdvanced(null);
                    reset();
                  }}
                />
              ) : (
                <MailSearchBar
                  label="Rechercher dans les mails du projet"
                  value={search}
                  onChange={(text) => {
                    mailSearch.setText(text);
                    reset();
                  }}
                  advancedOpen={advancedOpen}
                  onToggleAdvanced={() => setAdvancedOpen(!advancedOpen)}
                />
              )}
              {advancedOpen && (
                <AdvancedSearchPanel
                  value={advanced ?? { ...EMPTY_MAIL_SEARCH, scope: 'all' }}
                  onSearch={(next) => {
                    mailSearch.setAdvanced(next);
                    reset();
                  }}
                  onClear={() => {
                    mailSearch.setAdvanced(null);
                    reset();
                  }}
                  onSave={(next) => openSearchForm(undefined, () => notifySuccess('Dossier de recherche créé (page Mails).'), { ...next, projectId })}
                />
              )}
              <MailListControls
                sorts={MAIL_SORTS_ACROSS}
                sort={sortParam}
                onSort={(value) => {
                  setSortParam(value);
                  setPage(1);
                }}
                done={doneFilter}
                onDone={
                  advanced
                    ? undefined
                    : (value) => {
                        setDoneFilter(value);
                        reset();
                      }
                }
              />
            </Stack>
            <MailSearchList
              query={{ criteria, sort: sortBy, ascending: direction === 'asc' }}
              empty={
                debouncedSearch || advanced
                  ? 'Aucun mail du projet ne répond à la recherche.'
                  : doneFilter === 'todo'
                    ? 'Aucun mail à traiter.'
                    : doneFilter === 'done'
                      ? 'Aucun mail traité.'
                      : 'Aucun mail du projet dans les boîtes.'
              }
              page={page}
              onPage={(value) => {
                setPage(value);
                setOpen(null);
              }}
              open={open}
              onOpen={(mail) => {
                setOpenCopy(null);
                setOpen({ accountId: mail.accountId, folder: mail.folder, uid: mail.uid });
              }}
              onOpenGone={() => setOpen(null)}
              onManageLabels={manageLabels}
              noMove
            />
            {keptShown.length > 0 && (
              <Stack gap={0}>
                <Text size="xs" c="dimmed" fw={600} px="xs" pt="xs">
                  Gardés dans Ordo ({keptShown.length})
                </Text>
                {keptShown.map((copy) => (
                  <MailListItem
                    key={copy.id}
                    message={{ ...copy, seen: true, done: false, hasAttachments: copy.attachments.some((file) => !file.inline) }}
                    labels={[]}
                    ownAddresses={own}
                    active={copy.id === openCopy}
                    onOpen={() => {
                      setOpen(null);
                      setOpenCopy(copy.id);
                    }}
                  />
                ))}
              </Stack>
            )}
          </Paper>
        </Grid.Col>
        <Grid.Col span={{ base: 12, xl: 7 }} className={classes.column}>
          <Paper withBorder radius="md" p="md" className={`${classes.pane} ${panel.scroll}`}>
            {open ? (
              <MailReader key={`${open.accountId}-${open.folder}-${open.uid}`} {...open} projectId={projectId} archived={archived} onDeleted={() => setOpen(null)} onManageLabels={manageLabels} />
            ) : keptOpen ? (
              <KeptMailReader key={keptOpen.id} mail={keptOpen} projectId={projectId} archived={archived} onDeleted={() => setOpenCopy(null)} />
            ) : (
              <Box py="xl">
                <Text size="sm" c="dimmed" ta="center">
                  Sélectionnez un mail pour le lire.
                </Text>
              </Box>
            )}
          </Paper>
        </Grid.Col>
      </Grid>
    </div>
  );
}

/**
 * Mails tab of a project: its mails read live in the boxes, with the options of the page Mails (but the boxes,
 * folders and moves); a refresh, and new mails linked to the project; an archived project is read only (no new mail,
 * reply, forward nor unlink).
 * @param {{ projectId: string, archived?: boolean }} props Component props.
 * @returns {JSX.Element} Panel.
 */
export function ProjectMailsPanel({ projectId, archived = false }: { projectId: string; archived?: boolean }) {
  const { data: accounts } = useMailAccounts();
  const compose = useMailComposer();
  return (
    <Stack gap="md">
      <SectionHeader
        description="Mails liés au projet depuis la page Mails, envoyés depuis ce projet, ou faisant suite à une conversation liée."
        actions={
          <>
            <MailHeaderActions composeDisabled={archived || !unarchived(accounts ?? []).length} composeHint={archived ? ARCHIVED_PROJECT_HINT : undefined} onCompose={() => compose({ projectId })} />
          </>
        }
      />
      <ProjectLiveMails projectId={projectId} archived={archived} />
    </Stack>
  );
}

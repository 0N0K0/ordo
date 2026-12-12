import { EmptyState } from '../../../components/feedback/EmptyState';
import { FormSkeleton } from '../../../components/feedback/Skeletons';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { Anchor, Badge, Group, PasswordInput, Table, Text, TextInput } from '@mantine/core';
import { GithubLogoIcon, PlugsIcon, KeyIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { formFailureMessage, notifySuccess } from '../../../components/feedback/notify';
import { useGithubContributors, useGithubLogin, useGithubMutations, useGithubPendingCommentDeletions } from '../api';
import { NoticeAlert } from '../../../components/feedback/NoticeAlert';
import { pendingDeletionsText, type PendingDeletions } from '../lib/pending-deletions';
import { SettingsGrid } from '../../../components/settings/SettingsGrid';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { EXTERNAL_LINK } from '../../../components/actions/link-props';
import { ActionButton } from '../../../components/actions/ActionButton';

/**
 * GitHub login of a contributor, saved when the field is left.
 * @param {{ id: string, login: string | null }} props Contributor and current login.
 * @returns {JSX.Element} Field.
 */
function LoginField({ id, login }: { id: string; login: string | null }) {
  const { setLogin } = useGithubMutations();
  const [value, setValue] = useState(login ?? '');
  const [error, setError] = useState<string | null>(null);
  return (
    <TextInput
      size="xs"
      placeholder="login GitHub"
      leftSection="@"
      value={value}
      error={error}
      onChange={(event) => setValue(event.currentTarget.value)}
      onBlur={() => {
        const next = value.trim().replace(/^@/, '') || null;
        if (next === login) return;
        setLogin.mutate({ id, login: next }, { onSuccess: () => setError(null), onError: (saveError) => setError(formFailureMessage(saveError)) });
      }}
    />
  );
}

/**
 * Pending GitHub comment deletions of the workspace: how many and since when (information), with the last error and
 * its number of tries once one failed (warning: tried again at every sync).
 * @param {{ pending: PendingDeletions }} props Pending deletions.
 * @returns {JSX.Element} Notice.
 */
function PendingDeletionsNotice({ pending }: { pending: PendingDeletions }) {
  const { title, since, error } = pendingDeletionsText(pending);
  return (
    <NoticeAlert kind={error ? 'warning' : 'info'} title={title} mt="sm">
      <Text size="sm">{since}</Text>
      {error && <Text size="sm">{error}</Text>}
    </NoticeAlert>
  );
}

/**
 * GitHub settings: the personal access token the boards are synchronized with (and the comment deletions still pending
 * on GitHub), and the GitHub login of each contributor (assignees go through it).
 * @returns {JSX.Element} Settings.
 */
export function GithubSettings() {
  const { data: login, isPending } = useGithubLogin();
  const { data: contributors } = useGithubContributors();
  const { data: pending } = useGithubPendingCommentDeletions();
  const { setToken, removeToken } = useGithubMutations();
  const [token, setTokenValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  /**
   * Asks for confirmation before disconnecting GitHub.
   * @returns {void}
   */
  const confirmRemove = () => {
    confirmDestructive({
      title: 'Déconnecter GitHub',
      risks: 'Le jeton sera oublié et les synchronisations s’arrêteront. Les liens entre projets et tableaux sont conservés : ils reprendront avec un nouveau jeton.',
      confirmLabel: 'Déconnecter',
      confirmIcon: <PlugsIcon aria-hidden />,
      run: () => removeToken.mutateAsync(undefined),
      done: 'GitHub déconnecté.',
    });
  };

  if (isPending) return <FormSkeleton fields={3} />;
  return (
    <SettingsGrid>
      <SettingsSection
        title={
          <Group gap="xs" component="span">
            <GithubLogoIcon aria-hidden size={20} />
            Connexion
            {login && (
              <Badge variant="light" color="green">
                Connecté : @{login}
              </Badge>
            )}
          </Group>
        }
        description={
          <>
            Ordo se connecte avec un{' '}
            <Anchor href="https://github.com/settings/tokens" {...EXTERNAL_LINK} size="sm">
              jeton d’accès personnel
            </Anchor>{' '}
            : jeton « classic » avec les droits <code>project</code> et <code>repo</code>, ou jeton « fine-grained » avec l’accès aux projets et aux issues des dépôts concernés. Il est chiffré en
            base.
          </>
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setToken.mutate(token, {
              onSuccess: (account) => {
                setTokenValue('');
                setError(null);
                notifySuccess(`GitHub connecté : @${account}.`);
              },
              onError: (saveError) => setError(formFailureMessage(saveError)),
            });
          }}
        >
          <Group align="flex-start" gap="sm">
            <PasswordInput
              label={login ? 'Remplacer le jeton' : 'Jeton'}
              placeholder="ghp_… ou github_pat_…"
              value={token}
              error={error}
              onChange={(event) => setTokenValue(event.currentTarget.value)}
              style={{ flex: 1, maxWidth: 480 }}
              autoComplete="off"
            />
            <ActionButton type="submit" mt={25} icon={<KeyIcon aria-hidden />} loading={setToken.isPending} disabled={!token.trim()}>
              {login ? 'Remplacer' : 'Connecter'}
            </ActionButton>
            {login && (
              <ActionButton danger mt={25} icon={<PlugsIcon aria-hidden />} onClick={confirmRemove}>
                Déconnecter
              </ActionButton>
            )}
          </Group>
        </form>
        {pending && <PendingDeletionsNotice pending={pending} />}
      </SettingsSection>

      <SettingsSection
        title="Contributeurs sur GitHub"
        description="Les assignés d’une issue sont ceux des contributeurs qui ont son login GitHub ; les autres logins sont laissés tels quels des deux côtés."
      >
        {!contributors?.length ? (
          <EmptyState compact message="Aucun contributeur." />
        ) : (
          <Table verticalSpacing={4} maw={560}>
            <Table.Tbody>
              {contributors.map((contributor) => (
                <Table.Tr key={contributor.id}>
                  <Table.Td>
                    <Text size="sm">{contributor.name}</Text>
                  </Table.Td>
                  <Table.Td w={260}>
                    <LoginField id={contributor.id} login={contributor.githubLogin ?? null} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </SettingsSection>
    </SettingsGrid>
  );
}

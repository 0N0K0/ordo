import { unarchived } from '../../../lib/archive';
import { TextInput } from '@mantine/core';
import { contributorFormSchema, NO_CONTRIBUTOR_LINK, suggestHandle, type ContributorLinkValues } from '@ordo/shared';
import { useState } from 'react';
import { useAppForm } from '../../../hooks/use-app-form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useFieldSave } from '../../../hooks/use-field-save';

import { useProjectTree } from '../../projects/api';
import { IconField } from '../../../components/inputs/IconField';
import { formIconProps } from '../../../components/inputs/icon-field';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { projectOptions } from '../../projects/lib/tree';
import { useContributorMutations, useContributors, type Contributor } from '../api';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { FormActions } from '../../../components/dialogs/FormActions';
import { ContributorLinkField } from './ContributorLinkField';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';

interface ContributorFormProps {
  contributor?: Contributor;
  /** Projects of a new contributor. */
  defaultProjectIds?: string[];
  onDone: () => void;
}

/** Values of the contributor form: its fields, what its details come from, its projects, and the avatar chosen or removed (a file sent with the values). */
type ContributorValues = { name: string; handle: string; link: ContributorLinkValues; projectIds: string[]; avatar: File | null; removeAvatar: boolean };

/**
 * Values of the form of a contributor (or of a new one, with its projects).
 * @param {Contributor} [contributor] Contributor. Optional.
 * @param {string[]} [defaultProjectIds] Projects of a new contributor. Optional.
 * @returns {ContributorValues} Values.
 */
function contributorValues(contributor?: Contributor, defaultProjectIds: string[] = []): ContributorValues {
  return {
    name: contributor?.name ?? '',
    handle: contributor?.handle ?? '',
    link: contributor ? { kind: contributor.link, relationId: contributor.relationId ?? null, contactId: contributor.contactId ?? null } : NO_CONTRIBUTOR_LINK,
    projectIds: contributor?.projectIds ?? defaultProjectIds,
    avatar: null,
    removeAvatar: false,
  };
}

/**
 * Contributor form (name, mention handle, avatar, what its details come from — membership, relation, contact or
 * nothing, those details shown read only — and projects), in the side panel: a new contributor, added by its button;
 * an existing one, saved field by field, read only once archived. Laid out by `DetailLayout`: its name in the header;
 * its mention handle and avatar in the main column; the groups « Coordonnées » (what its details come from) and
 * « Projets » on the side.
 * @param {ContributorFormProps} props Component props.
 * @param {Contributor} [props.contributor] Contributor to edit. Optional.
 * @param {string[]} [props.defaultProjectIds] Projects of a new contributor. Optional.
 * @param {() => void} props.onDone Called after adding or cancelling.
 * @returns {JSX.Element} Form.
 */
export function ContributorForm({ contributor, defaultProjectIds = [], onDone }: ContributorFormProps) {
  const { create, update } = useContributorMutations();
  const { data: workspace } = useProjectTree();
  const contributors = useContributors();
  const current = contributor && (contributors?.find((item) => item.id === contributor.id) ?? contributor);
  const readOnly = Boolean(current?.archived);
  // The handle follows the name until it is edited by hand.
  const [handleTouched, setHandleTouched] = useState(Boolean(contributor));
  const base = useAppForm<ContributorValues>({ initialValues: contributorValues(contributor, defaultProjectIds), schema: contributorFormSchema });
  const { form, saving } = useFieldSave(base, {
    // Only the fields changed: the avatar is not sent again.
    save: contributor ? (changes) => update.mutateAsync({ id: contributor.id, input: changes }) : null,
    schema: contributorFormSchema,
    saved: current && contributorValues(current),
    onBlur: ['name', 'handle'],
    readOnly,
  });

  // A new contributor only: an existing one is saved field by field (Enter saves the text typed).
  const handleSubmit = form.onSubmit(({ name, handle, avatar, projectIds, link }) => create.mutate({ name, handle, avatar, projectIds, link }, formCallbacks(form, 'Contributeur ajouté.', onDone)));

  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        title={{
          label: 'Nom',
          ...form.getInputProps('name'),
          onChange: (event) => {
            const name = event.currentTarget.value;
            form.setFieldValue('name', name);
            if (!handleTouched) form.setFieldValue('handle', suggestHandle(name));
          },
        }}
        focusTitle
        readOnly={readOnly}
        saving={contributor && !readOnly ? saving : undefined}
        main={
          <>
            <TextInput
              label="Identifiant de mention"
              description="Utilisé dans le markdown : @identifiant."
              leftSection="@"
              required
              {...form.getInputProps('handle')}
              onChange={(event) => {
                setHandleTouched(true);
                form.setFieldValue('handle', event.currentTarget.value);
              }}
            />
            <IconField {...formIconProps(form, 'avatar', 'removeAvatar')} currentUrl={current?.avatarUrl ?? null} name={form.values.name} />
          </>
        }
        side={
          <>
            <PanelGroup title={PANEL_GROUPS.contact}>
              <ContributorLinkField value={form.values.link} onChange={(link) => form.setFieldValue('link', link)} contributor={current} errors={form.errors} />
            </PanelGroup>
            {/* The app user belongs to every project. */}
            {!contributor?.isMe && (
              <PanelGroup title={PANEL_GROUPS.projects}>
                <BatchMultiSelect
                  label="Projets"
                  description="Le contributeur est aussi rattaché à leurs sous-projets."
                  placeholder={form.values.projectIds.length ? undefined : 'Aucun'}
                  {...treeSelectProps(projectOptions(workspace, unarchived(workspace?.projects ?? [], form.values.projectIds)))}
                  value={form.values.projectIds}
                  onChange={(projectIds) => form.setFieldValue('projectIds', projectIds)}
                  searchable
                  clearable
                  nothingFoundMessage="Aucun projet"
                />
              </PanelGroup>
            )}
          </>
        }
        footer={!contributor && <FormActions onCancel={onDone} submitLabel="Ajouter" loading={create.isPending} />}
      />
    </form>
  );
}

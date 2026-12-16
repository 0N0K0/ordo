import { Select, Textarea } from '@mantine/core';
import { agreed, treasuryRelationSchema } from '@ordo/shared';
import { FormActions } from '../../../components/dialogs/FormActions';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { PersonDetailsFields } from '../../../components/people/PersonDetailsFields';
import { NO_PERSON_DETAILS_VALUES, PERSON_DETAILS_ON_BLUR, personDetailsProps, personDetailsValues } from '../../../components/people/person-details';
import { relationWords } from '../../../components/people/people-options';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { unarchived } from '../../../lib/archive';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useActiveWorkspace } from '../../workspaces/api';
import { useTreasurySettings, useTreasuryTeamMutations, type RelationValues, type TreasuryRelation } from '../api';

/**
 * Values of a relation (a new one: the name typed).
 * @param {TreasuryRelation | undefined} relation Relation, as the cache holds it.
 * @param {string} name Name of a new one.
 * @returns {RelationValues} Values.
 */
const relationValues = (relation: TreasuryRelation | undefined, name: string): RelationValues => ({
  name: relation?.name ?? name,
  note: relation?.note ?? null,
  contributorId: relation?.contributorId ?? null,
  ...(relation ? personDetailsValues(relation) : NO_PERSON_DETAILS_VALUES),
});

/**
 * Fields of a relation as saved: blanks are none.
 * @param {Partial<RelationValues>} changes Fields changed (all of them for a new relation).
 * @returns {Partial<RelationValues>} Fields saved.
 */
const relationChanges = (changes: Partial<RelationValues>): Partial<RelationValues> => ({
  ...changes,
  ...(changes.note !== undefined && { note: changes.note || null }),
  ...(changes.contributorId !== undefined && { contributorId: changes.contributorId ?? null }),
});

/**
 * Relation form: name, contributor, note, and its details (birth date, birthday reminders, email addresses, phones). A new relation is a form with « Ajouter »; an existing one, its panel, saves each field
 * as soon as it changes, that field only (texts on leaving them, `useFieldSave`), the one of the cache followed; archived,
 * it is read only. Laid out by `DetailLayout`: its name in the header; its contributor and description in the main
 * column; the groups « Coordonnées » (email addresses, phones) and « Anniversaire » (birth date, its reminders) on the side.
 * @param {{ relation?: TreasuryRelation, name?: string, onDone: (createdId?: string) => void }} props Component props (the name typed in a select, for a new one); the form closes with the id of the relation created.
 * @returns {JSX.Element} Form.
 */
export function RelationForm({ relation, name = '', onDone }: { relation?: TreasuryRelation; name?: string; onDone: (createdId?: string) => void }) {
  const { createRelation, updateRelation } = useTreasuryTeamMutations();
  const { data: settings } = useTreasurySettings();
  const { context } = useTaskContext();
  const words = relationWords(useActiveWorkspace().perso);
  const base = useAppForm<RelationValues>({ initialValues: relationValues(relation, name), schema: treasuryRelationSchema });
  const current = relation && (settings?.treasuryRelations.find((item) => item.id === relation.id) ?? relation);
  const readOnly = Boolean(current?.archived);
  const { form, saving, commit, fieldProps } = useFieldSave(base, {
    save: relation ? (changes) => updateRelation.mutateAsync({ id: relation.id, input: relationChanges(changes) }) : null,
    schema: treasuryRelationSchema,
    saved: current && relationValues(current, ''),
    onBlur: ['name', 'note', ...PERSON_DETAILS_ON_BLUR],
    readOnly,
  });
  // Contributors linked to nothing (no member, no contact, no other relation), and the current one; archived ones are
  // not offered (the current one stays).
  const contributors = unarchived(context?.contributors ?? [], form.values.contributorId).filter(
    (contributor) => contributor.link === 'NONE' || contributor.id === form.values.contributorId || (relation && contributor.relationId === relation.id),
  );
  return (
    // A new relation only: an existing one is saved field by field (Enter saves the text typed).
    <form
      noValidate
      onSubmit={form.onSubmit((input) =>
        createRelation.mutate(
          relationChanges(input) as RelationValues,
          formCallbacks(form, `${words.noun} ${agreed('ajouté', words.feminine)}.`, (relation: { id: string }) => onDone(relation.id)),
        ),
      )}
    >
      <DetailLayout
        title={{ label: 'Nom', placeholder: 'Paul, Mamie, Association du quartier…', ...form.getInputProps('name') }}
        focusTitle={!relation}
        readOnly={readOnly}
        saving={relation && !readOnly ? saving : undefined}
        main={
          <>
            <Select
              label="Contributeur"
              description="Si cette personne intervient aussi sur des projets ou des tâches : le contributeur a alors ses coordonnées et son anniversaire."
              placeholder="Aucun"
              clearable
              searchable
              data={contributors.map((item) => ({ value: item.id, label: item.name }))}
              {...form.getInputProps('contributorId')}
              onChange={(contributorId) => {
                const chosen = contributors.find((contributor) => contributor.id === contributorId);
                // Without a name yet, it takes the contributor's (saved with it).
                base.setValues({ contributorId, ...(chosen && !form.values.name.trim() ? { name: chosen.name } : {}) });
                commit(['contributorId', 'name']);
              }}
            />
            <Textarea label="Description" placeholder="Facultative" autosize minRows={2} {...form.getInputProps('note')} value={form.values.note ?? ''} />
          </>
        }
        side={
          <>
            <PanelGroup title={PANEL_GROUPS.contact}>
              <PersonDetailsFields part="contact" {...personDetailsProps(form, fieldProps)} />
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.birthday}>
              <PersonDetailsFields part="birthday" {...personDetailsProps(form, fieldProps)} />
            </PanelGroup>
          </>
        }
        footer={!relation && <FormActions onCancel={() => onDone()} submitLabel="Ajouter" loading={createRelation.isPending} />}
      />
    </form>
  );
}

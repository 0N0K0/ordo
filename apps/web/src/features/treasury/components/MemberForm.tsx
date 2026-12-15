import { personDetailsSchema } from '@ordo/shared';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { PersonDetailsFields } from '../../../components/people/PersonDetailsFields';
import { PersonAvatar } from '../../../components/people/people-rows';
import { PERSON_DETAILS_ON_BLUR, personDetailsProps, personDetailsValues, type PersonDetailsValues } from '../../../components/people/person-details';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import type { Contributor } from '../../people/api';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useTreasuryTeamMutations } from '../api';

/**
 * Form of a member of the team or household (« Moi » included): its details (birth date, birthday reminders, email
 * addresses, phones), the only place they are edited (a contributor that is not a member has none of its own), each
 * saved as soon as it changes (texts on leaving them, `useFieldSave`), the member of the cache followed; archived, it
 * is read only. Its name, handle, avatar and projects are those of the contributor (its own form). Laid out by
 * `DetailLayout`: its avatar and name in the header (fixed); its email addresses and phones in the main column; the
 * group « Anniversaire » (birth date, its reminders) on the side.
 * @param {{ member: Contributor }} props Component props.
 * @returns {JSX.Element} Form.
 */
export function MemberForm({ member }: { member: Contributor }) {
  const { updateMember } = useTreasuryTeamMutations();
  const { context } = useTaskContext();
  const current = context?.contributors.find((item) => item.id === member.id) ?? member;
  const readOnly = current.archived;
  const base = useAppForm<PersonDetailsValues>({ initialValues: personDetailsValues(member), schema: personDetailsSchema });
  const { form, saving, fieldProps } = useFieldSave(base, {
    save: (changes) => updateMember.mutateAsync({ contributorId: member.id, input: changes }),
    schema: personDetailsSchema,
    saved: personDetailsValues(current),
    onBlur: PERSON_DETAILS_ON_BLUR,
    readOnly,
  });
  return (
    <DetailLayout
      status={<PersonAvatar name={current.name} avatarUrl={current.avatarUrl} size="md" />}
      title={current.name}
      readOnly={readOnly}
      saving={readOnly ? undefined : saving}
      main={<PersonDetailsFields part="contact" {...personDetailsProps(form, fieldProps)} />}
      side={
        <PanelGroup title={PANEL_GROUPS.birthday}>
          <PersonDetailsFields part="birthday" {...personDetailsProps(form, fieldProps)} />
        </PanelGroup>
      }
    />
  );
}

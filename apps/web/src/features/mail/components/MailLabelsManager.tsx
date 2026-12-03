import { labelFormSchema } from '@ordo/shared';
import { createdId } from '../../../components/settings/settings-api';
import { SettingsList } from '../../../components/settings/SettingsList';
import { mailQueryKey, useMailLabelMutations, useMailLabels } from '../api';

/**
 * Flags of mails, as every settings list: added, edited (label, color, image), deleted, reordered by drag and drop.
 * They are set on the mails as IMAP keywords (or kept in Ordo for servers without keywords).
 * @returns {JSX.Element} Manager.
 */
export function MailLabelsManager() {
  const { data: labels } = useMailLabels();
  const { create, update, remove } = useMailLabelMutations();
  return (
    <SettingsList
      kind="MAIL_LABEL"
      shownIn={[mailQueryKey]}
      title="Drapeaux"
      description="Les drapeaux sont posés sur les mails côté serveur (mots-clés IMAP), ou gardés dans Ordo quand le serveur ne les accepte pas."
      noun="le drapeau"
      items={labels ?? []}
      schema={labelFormSchema}
      create={async (values) => createdId(await create.mutateAsync({ label: values.label, color: values.color }))}
      update={(id, values) => update.mutateAsync({ id, input: { label: values.label, color: values.color } })}
      remove={(id) => remove.mutateAsync(id)}
      deleteMessage={(label) => <>Le drapeau « {label.label} » sera supprimé définitivement et retiré des mails qui l’ont.</>}
    />
  );
}

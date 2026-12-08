import { ArrowsClockwiseIcon, PencilSimpleLineIcon } from '@phosphor-icons/react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { useMailRefresh } from '../api';

/**
 * Actions of a mail list header: fetch the mails now, and write a new one.
 * @param {object} props Component props.
 * @param {() => void} props.onCompose Opens the composer.
 * @param {boolean} [props.composeDisabled] No account to write from (or a project archived). Optional.
 * @param {string} [props.composeHint] Why it is disabled. Optional.
 * @returns {JSX.Element} Actions.
 */
export function MailHeaderActions({ onCompose, composeDisabled = false, composeHint }: { onCompose: () => void; composeDisabled?: boolean; composeHint?: string }) {
  const { refresh, fetching } = useMailRefresh();
  return (
    <>
      <ActionButton priority="secondary" icon={<ArrowsClockwiseIcon aria-hidden />} hint="Relever les mails maintenant (sinon toutes les 10 minutes)" loading={fetching} onClick={refresh}>
        Relever
      </ActionButton>
      <ActionButton icon={<PencilSimpleLineIcon aria-hidden />} disabled={composeDisabled} hint={composeDisabled ? composeHint : undefined} onClick={onCompose}>
        Nouveau mail
      </ActionButton>
    </>
  );
}

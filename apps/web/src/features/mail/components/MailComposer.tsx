import { IconAction } from '../../../components/actions/IconAction';
import { openModal } from '../../../components/panels/open-modal';
import { addDays, canScheduleAt, earliestSchedule, SCHEDULE_IN_PAST, SCHEDULE_MIN_DELAY_MS, scheduleInstant, WEEKDAY_LABELS, weekdayOfDate, twoDigits } from '@ordo/shared';
import { parisInstant, parisParts, parisToday } from '../../../lib/dates';
import { useNow } from '../../../hooks/use-now';
import { FileBadge } from '../../../components/items/FileBadge';
import { Checkbox, Collapse, FileButton, Group, Paper, Popover, Select, Stack, TagsInput, Text, TextInput } from '@mantine/core';
import { DateTimeField } from '../../../components/inputs/DateTimeField';
import { ClockCountdownIcon, ClockIcon, FloppyDiskIcon, PaperPlaneTiltIcon, PaperclipIcon, TrashIcon, XIcon, PencilSimpleLineIcon, PlusIcon } from '@phosphor-icons/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LazyRichEditor } from './LazyRichEditor';
import { notifySuccess, onMutationError } from '../../../components/feedback/notify';
import { useMailActions, useMailAccounts } from '../api';
import { mailHtml, type ComposeOptions, type MailLocation, type SourceFiles } from '../lib/compose-options';
import { MailBody } from './MailBody';
import * as fmt from '../../../lib/format';
import { currentWeek } from '../../../api/current-week';
import { unarchived } from '../../../lib/archive';
import { FormActions } from '../../../components/dialogs/FormActions';
import { DialogFooter } from '../../../components/dialogs/DialogFooter';
import { ActionButton } from '../../../components/actions/ActionButton';
import { accountLabel } from '../lib/mail-format';
import { FoldHeading } from '../../../components/actions/FoldHeading';
import { useItemKeys } from '../../../hooks/use-item-keys';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Delay after the last change before the draft is saved. */
const AUTOSAVE_MS = 4000;

/**
 * Usual moments to send a mail later: this afternoon (in the morning), tomorrow morning, next Monday morning.
 * @returns {{ label: string, at: Date }[]} Moments to come.
 */
function schedulePresets(): { label: string; at: Date }[] {
  const today = parisToday();
  /**
   * A whole hour some days from today.
   * @param {number} days Days from today.
   * @param {number} hour Hour.
   * @returns {Date} Instant.
   */
  const at = (days: number, hour: number) => parisInstant(addDays(today, days), `${twoDigits(hour)}:00`);
  // First day of the next week of the workspace.
  const week = currentWeek();
  const nextStart = (week.start - weekdayOfDate(today) + 7) % 7 || 7;
  return [
    ...(parisParts(new Date()).time < '13:00' ? [{ label: 'Cet après-midi', at: at(0, 14) }] : []),
    { label: 'Demain matin', at: at(1, 8) },
    { label: `${fmt.capitalize(WEEKDAY_LABELS[week.start - 1])} matin`, at: at(nextStart, 8) },
  ];
}

/**
 * Recipient field: addresses as chips, separated by commas, semicolons or spaces.
 * @param {object} props Component props.
 * @param {string} props.label Label.
 * @param {string[]} props.value Addresses.
 * @param {(value: string[]) => void} props.onChange Change handler.
 * @param {boolean} [props.autoFocus] Focus on open. Optional.
 * @returns {JSX.Element} Field.
 */
function RecipientsInput({ label, value, onChange, autoFocus }: { label: string; value: string[]; onChange: (value: string[]) => void; autoFocus?: boolean }) {
  const invalid = value.filter((address) => !EMAIL.test(address));
  return (
    <TagsInput
      label={label}
      value={value}
      onChange={(next) => onChange([...new Set(next.map((address) => address.trim()).filter(Boolean))])}
      splitChars={[',', ';', ' ']}
      acceptValueOnBlur
      clearable
      data-autofocus={autoFocus || undefined}
      error={invalid.length ? `Adresse invalide : ${invalid.join(', ')}` : undefined}
    />
  );
}

type SaveState = { status: 'idle' } | { status: 'saving' } | { status: 'saved'; at: Date } | { status: 'error' };

/**
 * Mail writing form: sender account, recipients, subject, rich body, signature, files, and the quoted or
 * forwarded mail under it. The draft is saved in the drafts folder a few seconds after each change;
 * closing asks whether to keep it.
 * @param {{ options: ComposeOptions, onDone: () => void }} props Component props.
 * @returns {JSX.Element} Form.
 */
export function MailComposer({ options, onDone }: { options: ComposeOptions; onDone: () => void }) {
  // The archived accounts do not send.
  const { data: allAccounts } = useMailAccounts();
  const accounts = allAccounts && unarchived(allAccounts);
  const { send, saveDraft, deleteDraft, schedule } = useMailActions();
  const [scheduling, setScheduling] = useState(false);
  const [sendAt, setSendAt] = useState<{ day: string; time: string } | null>(null);
  // A moment already passed, refused when « Programmer l'envoi » is clicked.
  const [sendAtError, setSendAtError] = useState<string | null>(null);
  // Now, refreshed at each least delay while « Envoyer plus tard » is open: the earliest minute offered stays to come
  // until the next refresh.
  const now = useNow(scheduling, SCHEDULE_MIN_DELAY_MS);
  const [accountId, setAccountId] = useState<string | null>(options.accountId ?? null);
  const [to, setTo] = useState(options.to ?? []);
  const [cc, setCc] = useState(options.cc ?? []);
  const [bcc, setBcc] = useState(options.bcc ?? []);
  const [showCopies, setShowCopies] = useState((options.cc?.length ?? 0) + (options.bcc?.length ?? 0) > 0);
  const [subject, setSubject] = useState(options.subject ?? '');
  const [body, setBody] = useState(options.body ?? '');
  const [withSignature, setWithSignature] = useState(options.withSignature ?? true);
  const [files, setFiles] = useState<File[]>(options.files ?? []);
  const fileKeys = useItemKeys<File>().keysOf(files);
  const [sourceFiles, setSourceFiles] = useState<SourceFiles | null>(options.sourceFiles ?? null);
  const [showQuote, setShowQuote] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>(options.draft ? { status: 'saved', at: new Date() } : { status: 'idle' });

  // Saved version of the draft; saves run one after the other.
  const draft = useRef<MailLocation | null>(options.draft ?? null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  // The closing question is open (shown over this form's modal, which stays mounted).
  const closing = useRef(false);

  const account = accounts?.find((item) => item.id === accountId) ?? accounts?.[0];
  const signature = withSignature ? account?.signature : null;
  const recipients = [...to, ...cc, ...bcc];
  const invalid = recipients.some((address) => !EMAIL.test(address));
  const hasContent = recipients.length > 0 || subject.trim() !== '' || body.replace(/<[^>]*>/g, '').trim() !== '' || files.length > 0;
  // Content as saved in a draft (files by name and size, wherever they are kept).
  const snapshot = JSON.stringify({
    accountId,
    to,
    cc,
    bcc,
    subject,
    body,
    withSignature,
    files: [...(sourceFiles?.files ?? []).map((file) => `${file.filename}:${file.size}`), ...files.map((file) => `${file.name}:${file.size}`)].sort(),
  });
  // Content of the last saved version (or of the opened draft).
  const [savedSnapshot, setSavedSnapshot] = useState(() => (options.draft ? snapshot : null));
  const unsaved = hasContent && snapshot !== savedSnapshot;

  /**
   * Fields shared by sending and saving.
   * @returns {object} Mail fields.
   */
  const fields = () => ({
    to,
    cc,
    bcc,
    subject,
    html: mailHtml(body, signature, options.quote),
    attachments: files,
    attachmentsFrom: sourceFiles?.files.length ? { ...sourceFiles.from, indexes: sourceFiles.files.map((file) => file.index) } : null,
    inReplyTo: options.inReplyTo ?? null,
    references: options.references ?? [],
    projectId: options.projectId ?? null,
  });

  /**
   * Saves the draft (after the saves already running): the new version replaces the previous one, and
   * the files sent become files of the draft.
   * @returns {Promise<void>}
   */
  const save = useCallback(() => {
    if (!account) return Promise.resolve();
    const content = snapshot;
    const run = saving.current.then(async () => {
      const sentFiles = files;
      setSaveState({ status: 'saving' });
      try {
        const saved = await saveDraft.mutateAsync({ ...fields(), accountId: account.id, replace: draft.current });
        draft.current = { accountId: saved.accountId, folder: saved.folder, uid: saved.uid };
        setSourceFiles({
          from: draft.current,
          files: saved.attachments.filter((file) => !file.inline).map(({ index, filename, size }) => ({ index, filename, size })),
        });
        setFiles((current) => (sentFiles.length ? current.filter((file) => !sentFiles.includes(file)) : current));
        setSavedSnapshot(content);
        setSaveState({ status: 'saved', at: new Date() });
      } catch (error) {
        setSaveState({ status: 'error' });
        throw error;
      }
    });
    saving.current = run.catch(() => undefined);
    return run;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the latest values are read at call time.
  }, [account, to, cc, bcc, subject, body, signature, files, sourceFiles, snapshot]);

  // Autosave a few seconds after the last change.
  useEffect(() => {
    if (!unsaved) return;
    const timer = window.setTimeout(() => void save().catch(() => undefined), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saved when the content changes only.
  }, [snapshot, unsaved]);

  // Leaving the page with unsaved changes asks for confirmation.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  /**
   * Sends the mail, from its saved draft (deleted once sent).
   * @returns {Promise<void>}
   */
  const submit = async () => {
    if (!account) return;
    await saving.current;
    send.mutate(
      { ...fields(), accountId: account.id, draft: draft.current },
      {
        onSuccess: (projectIds) => {
          setSavedSnapshot(snapshot);
          notifySuccess(projectIds.length ? 'Mail envoyé et lié au projet.' : 'Mail envoyé.');
          options.onSent?.();
          onDone();
        },
        onError: onMutationError,
      },
    );
  };

  /**
   * Schedules the mail (built now with its files, sent at its time); its draft is removed.
   * @param {Date} sendAt Time to send it.
   * @returns {Promise<void>}
   */
  const scheduleAt = async (sendAt: Date) => {
    if (!account) return;
    await saving.current;
    schedule.mutate(
      { input: { ...fields(), accountId: account.id, draft: draft.current }, sendAt: sendAt.toISOString() },
      {
        onSuccess: () => {
          setSavedSnapshot(snapshot);
          notifySuccess(`Envoi programmé le ${fmt.dateTimeShort(sendAt)}.`);
          onDone();
        },
        onError: onMutationError,
      },
    );
  };

  /**
   * Schedules the mail at the moment typed in « Date et heure », unless it is already passed (its error then under the
   * field, as the API's).
   * @param {Date} at Moment chosen.
   * @returns {void}
   */
  const scheduleChosen = (at: Date) => {
    if (!canScheduleAt(at)) setSendAtError(SCHEDULE_IN_PAST);
    else void scheduleAt(at);
  };

  /**
   * Deletes the saved draft, if any.
   * @returns {Promise<void>}
   */
  const discard = async () => {
    await saving.current;
    if (draft.current) await deleteDraft.mutateAsync(draft.current);
  };

  /**
   * Closing: with something written, asks whether to keep the draft.
   * @returns {void}
   */
  const requestClose = () => {
    if (!hasContent && !draft.current) {
      onDone();
      return;
    }
    closing.current = true;
    openModal(
      'Fermer le mail',
      (close) => (
        <Stack gap="md">
          <Text size="sm">Enregistrez le brouillon pour reprendre ce mail plus tard (dossier Brouillons de la boîte), ou supprimez-le : il sera alors perdu définitivement.</Text>
          <DialogFooter>
            <Group justify="flex-end" gap="sm">
              <ActionButton
                danger
                icon={<TrashIcon aria-hidden />}
                onClick={() => {
                  close();
                  void discard()
                    .then(() => {
                      notifySuccess('Brouillon supprimé.');
                      onDone();
                    })
                    .catch(onMutationError)
                    .finally(() => {
                      closing.current = false;
                    });
                }}
              >
                Supprimer le brouillon
              </ActionButton>
              <ActionButton
                icon={<FloppyDiskIcon aria-hidden />}
                onClick={() => {
                  close();
                  void save()
                    .then(() => {
                      notifySuccess('Brouillon enregistré.');
                      onDone();
                    })
                    .catch(onMutationError)
                    .finally(() => {
                      closing.current = false;
                    });
                }}
              >
                Enregistrer le brouillon
              </ActionButton>
              <ActionButton
                priority="secondary"
                icon={<PencilSimpleLineIcon aria-hidden />}
                onClick={() => {
                  close();
                }}
              >
                Continuer la rédaction
              </ActionButton>
            </Group>
          </DialogFooter>
        </Stack>
      ),
      // Closed without an answer: writing goes on.
      { onClose: () => (closing.current = false) },
    );
  };

  // Escape asks to close (unless a list or the closing question handles it).
  const requestCloseRef = useRef(() => undefined as void);
  useEffect(() => {
    requestCloseRef.current = requestClose;
  });
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || closing.current) return;
      // An open list (recipients, account…) closes first.
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('[aria-expanded="true"]')) return;
      requestCloseRef.current();
    };
    // Capture: the modal stops Escape before it reaches the window.
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, []);

  if (accounts && accounts.length === 0) {
    return (
      <Stack gap="md">
        <Text size="sm">Configurez d’abord une boîte mail dans les paramètres (onglet « Mails »).</Text>
        <FormActions onCancel={onDone} cancelLabel="Fermer" submitLabel={null} />
      </Stack>
    );
  }

  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Text size="xs" c={saveState.status === 'error' ? 'red' : 'dimmed'} aria-live="polite">
          {saveState.status === 'saving' && 'Enregistrement du brouillon…'}
          {saveState.status === 'saved' && `Brouillon enregistré à ${fmt.time(saveState.at)}`}
          {saveState.status === 'error' && 'Brouillon non enregistré : nouvel essai à la prochaine modification.'}
        </Text>
        <IconAction label="Fermer" aria-label="Fermer le mail" onClick={requestClose}>
          <XIcon aria-hidden />
        </IconAction>
      </Group>
      <Select label="De" data={(accounts ?? []).map((item) => ({ value: item.id, label: accountLabel(item) }))} value={account?.id ?? null} onChange={setAccountId} allowDeselect={false} />
      <Group gap="xs" align="flex-end" wrap="nowrap">
        <div style={{ flex: 1 }}>
          <RecipientsInput label="À" value={to} onChange={setTo} autoFocus={to.length === 0} />
        </div>
        {!showCopies && (
          <ActionButton priority="tertiary" icon={<PlusIcon aria-hidden />} mb={8} onClick={() => setShowCopies(true)}>
            Cc / Cci
          </ActionButton>
        )}
      </Group>
      {showCopies && (
        <>
          <RecipientsInput label="Cc" value={cc} onChange={setCc} />
          <RecipientsInput label="Cci" value={bcc} onChange={setBcc} />
        </>
      )}
      <TextInput label="Objet" value={subject} onChange={(event) => setSubject(event.currentTarget.value)} />
      <LazyRichEditor value={body} onChange={setBody} minHeight={220} autoFocus={to.length > 0} />
      {account?.signature && (
        <Stack gap={4}>
          <Checkbox label="Ajouter la signature" checked={withSignature} onChange={(event) => setWithSignature(event.currentTarget.checked)} />
          {withSignature && (
            <Paper withBorder p="xs" radius="sm">
              <MailBody html={account.signature} text={null} />
            </Paper>
          )}
        </Stack>
      )}
      {options.quote && (
        <Stack gap={4}>
          <FoldHeading inline expanded={showQuote} onToggle={() => setShowQuote((value) => !value)}>
            Message {options.forwarding ? 'transféré' : 'cité'}
          </FoldHeading>
          <Collapse expanded={showQuote}>
            <Paper withBorder p="xs" radius="sm">
              <MailBody html={options.quote} text={null} />
            </Paper>
          </Collapse>
        </Stack>
      )}
      {(files.length > 0 || (sourceFiles?.files.length ?? 0) > 0) && (
        <Group gap="xs">
          {sourceFiles?.files.map((file) => (
            <FileBadge
              key={`source-${file.index}`}
              filename={file.filename}
              size={file.size}
              onRemove={() => setSourceFiles({ ...sourceFiles, files: sourceFiles.files.filter((item) => item.index !== file.index) })}
            />
          ))}
          {files.map((file, index) => (
            <FileBadge key={fileKeys[index]} filename={file.name} size={file.size} onRemove={() => setFiles(files.filter((_, item) => item !== index))} />
          ))}
        </Group>
      )}
      <FormActions
        onCancel={requestClose}
        cancelLabel="Fermer"
        submitLabel="Envoyer"
        submitIcon={<PaperPlaneTiltIcon aria-hidden />}
        onSubmit={() => void submit()}
        loading={send.isPending}
        disabled={!account || recipients.length === 0 || invalid}
        secondary={
          <>
            <FileButton multiple onChange={(picked) => setFiles([...files, ...picked])}>
              {(props) => (
                <ActionButton priority="secondary" icon={<PaperclipIcon aria-hidden />} {...props}>
                  Joindre des fichiers
                </ActionButton>
              )}
            </FileButton>
            <Popover opened={scheduling} onChange={setScheduling} position="top-start" shadow="md" withinPortal={false} trapFocus>
              <Popover.Target>
                <ActionButton
                  priority="secondary"
                  icon={<ClockCountdownIcon aria-hidden />}
                  disabled={!account || recipients.length === 0 || invalid}
                  loading={schedule.isPending}
                  onClick={() => setScheduling((open) => !open)}
                >
                  Programmer
                </ActionButton>
              </Popover.Target>
              <Popover.Dropdown>
                <Stack gap="xs" w={260}>
                  <Text size="sm" fw={600}>
                    Envoyer plus tard
                  </Text>
                  {schedulePresets().map((preset) => (
                    <ActionButton
                      key={preset.label}
                      priority="secondary"
                      size="xs"
                      justify="space-between"
                      icon={<ClockIcon aria-hidden />}
                      onClick={() => void scheduleAt(preset.at)}
                      after={
                        <Text size="xs" c="dimmed">
                          {fmt.dateTimeShort(preset.at)}
                        </Text>
                      }
                    >
                      {preset.label}
                    </ActionButton>
                  ))}
                  <DateTimeField
                    label="Date et heure"
                    placeholder="Choisir…"
                    minInstant={earliestSchedule(now)}
                    day={sendAt?.day ?? null}
                    time={sendAt?.time ?? null}
                    onChange={(day, time) => {
                      setSendAt(day && time ? { day, time } : null);
                      setSendAtError(null);
                    }}
                    error={sendAtError}
                    popoverProps={{ withinPortal: false }}
                  />
                  <ActionButton size="xs" icon={<ClockIcon aria-hidden />} disabled={!sendAt} onClick={() => sendAt && scheduleChosen(scheduleInstant(sendAt.day, sendAt.time))}>
                    Programmer l’envoi
                  </ActionButton>
                </Stack>
              </Popover.Dropdown>
            </Popover>
          </>
        }
      />
    </Stack>
  );
}

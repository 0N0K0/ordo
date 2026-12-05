import { EMPTY_MAIL_SEARCH, twoDigits } from '@ordo/shared';
import { idOf, type Refs } from './load-workspace';
import { parisAt, relativeDay, weekDay, type DemoPro } from './scenario';
import { ImapFlow } from 'imapflow';
import MailComposer from 'nodemailer/lib/mail-composer';
import { prisma } from '../../src/db';
import { closeImap, isInbox } from '../../src/services/mail/imap';
import { copyToProject } from '../../src/services/mail/linked';
import { mailLabels, markMails } from '../../src/services/mail/organize';
import { fetchParsed } from '../../src/services/mail/reader';
import { scheduleMail } from '../../src/services/mail/scheduled';
import { createSearch } from '../../src/services/mail/searches';
import { encryptSecret } from '../../src/services/mail/secret';

/** Mailbox of the fixtures: IMAP on GreenMail, sending through Mailpit (see docker-compose.yml). */
const DEMO_MAILBOX = {
  email: 'moi@atelier-demo.fr',
  password: 'ordo-dev',
  imap: { host: 'localhost', port: 3143 },
  smtp: { host: 'localhost', port: 1025 },
};
const ME = { name: 'Atelier Ordo (démo)', address: DEMO_MAILBOX.email };
/** Names servers give in French ("Archive" is the name recognized as the archive folder). */
const FOLDERS = { sent: 'Envoyés', drafts: 'Brouillons', archive: 'Archive', trash: 'Corbeille' };

interface Mail {
  folder: string;
  from: { name: string; address: string };
  to: { name: string; address: string }[];
  subject: string;
  text: string;
  /** YYYY-MM-DD and hour. */
  date: string;
  hour: number;
  seen?: boolean;
  flagged?: boolean;
  /** Message replied to (key of another mail). */
  replyTo?: string;
  key?: string;
  attachment?: { filename: string; content: string; contentType: string };
  /** Copied into this project. */
  projectId?: string | null;
}

/**
 * Small PDF with one line of text.
 * @param {string} text Text.
 * @returns {string} PDF source.
 */
export function tinyPdf(text: string): string {
  const stream = `BT /F1 14 Tf 72 760 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  return `${body}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

/**
 * PDF file of the fixtures, with one line of text.
 * @param {string} name File name.
 * @param {string} text Text (ASCII).
 * @returns {File} File.
 */
export const pdfFile = (name: string, text: string): File => new File([tinyPdf(text)], name, { type: 'application/pdf' });

/**
 * Mailbox of the agency: the Ordo account (IMAP on GreenMail, SMTP on Mailpit) and its messages with the clients of
 * the story, received, sent, drafted and archived, those about a project linked to it. The GreenMail mailbox is
 * emptied first. Skipped with a warning when MAIL_ENCRYPTION_KEY is missing or GreenMail is not running.
 * @param {DemoPro} pro Professional workspace of the story.
 * @param {Refs} refs Its references.
 * @param {string} today Today.
 * @returns {Promise<void>}
 */
export async function seedMailbox(pro: DemoPro, refs: Refs, today: string): Promise<void> {
  if (!process.env.MAIL_ENCRYPTION_KEY) {
    console.warn('Boîte mail de démo non créée : MAIL_ENCRYPTION_KEY manque dans .env.');
    return;
  }
  const client = new ImapFlow({ ...DEMO_MAILBOX.imap, secure: false, auth: { user: DEMO_MAILBOX.email, pass: DEMO_MAILBOX.password }, logger: false });
  try {
    await client.connect();
  } catch {
    console.warn('Boîte mail de démo non créée : GreenMail ne répond pas (docker compose up -d greenmail).');
    return;
  }

  // --- Empty mailbox (folders are emptied, not deleted: Ordo may have them open) -----------------------
  const existing = new Set((await client.list()).map((folder) => folder.path));
  for (const folder of Object.values(FOLDERS)) if (!existing.has(folder)) await client.mailboxCreate(folder);
  for (const folder of ['INBOX', ...Object.values(FOLDERS)]) {
    const lock = await client.getMailboxLock(folder);
    try {
      if (client.mailbox && client.mailbox.exists > 0) await client.messageDelete('1:*');
    } finally {
      lock.release();
    }
  }

  // --- Ordo account ----------------------------------------------------------------------------------
  await prisma.mailAccount.deleteMany({ where: { email: DEMO_MAILBOX.email } });
  const account = await prisma.mailAccount.create({
    data: {
      label: 'Démo',
      email: DEMO_MAILBOX.email,
      displayName: ME.name,
      imapHost: DEMO_MAILBOX.imap.host,
      imapPort: DEMO_MAILBOX.imap.port,
      imapSecure: false,
      imapUser: DEMO_MAILBOX.email,
      imapPassword: encryptSecret(DEMO_MAILBOX.password),
      smtpHost: DEMO_MAILBOX.smtp.host,
      smtpPort: DEMO_MAILBOX.smtp.port,
      smtpSecure: false,
      smtpUser: DEMO_MAILBOX.email,
      smtpPassword: encryptSecret(DEMO_MAILBOX.password),
      saveSent: true,
      signature: '<p>--<br>Atelier Ordo (démo)<br>04 78 00 00 00 · atelier-demo.fr</p>',
      position: (await prisma.mailAccount.count()) + 1,
    },
  });

  // --- Correspondents: contacts of the clients of the story, and their projects ----------------------------
  /**
   * A contact of a client of the story, as a correspondent: its address, its first name, its company, a project.
   * @param {string} clientKey Client.
   * @param {string} lastName Last name of the contact.
   * @param {string} projectKey Project the mails are about.
   * @returns {{ person: { name: string, address: string }, firstName: string, company: string, projectId: string }} Correspondent.
   */
  const correspondent = (clientKey: string, lastName: string, projectKey: string) => {
    const client = pro.clients.find((item) => item.key === clientKey)!;
    const contact = client.contacts.find((item) => item.lastName === lastName)!;
    return { person: { name: `${contact.firstName} ${contact.lastName}`, address: contact.email }, firstName: contact.firstName, company: client.name, projectId: idOf(refs.projects, projectKey, 'projet') };
  };
  const nadia = correspondent('rhone', 'Benali', 'rhone-intranet');
  const marc = correspondent('fournil', 'Dubois', 'fournil');
  const julie = correspondent('julie', 'Fontaine', 'julie-portfolio');
  const karine = correspondent('cabinet', 'Petit', 'cabinet-maintenance');
  const thomas = correspondent('cabinet', 'Mercier', 'cabinet-maintenance');
  const on = relativeDay(today);
  const w = weekDay(today);

  const mails: Mail[] = [
    {
      key: 'brief',
      folder: 'INBOX',
      from: nadia.person,
      to: [ME],
      subject: 'Intranet RH : cahier des charges',
      text: `Bonjour,\n\nComme convenu, voici notre cahier des charges pour l’intranet RH. Les points prioritaires sont les demandes de congés et les notes de frais.\n\nPouvez-vous nous faire un retour d’ici la fin de semaine ?\n\nBien cordialement,\n${nadia.person.name}\n${nadia.company}`,
      date: w(-3, 2),
      hour: 9,
      seen: true,
      attachment: { filename: 'cahier-des-charges.pdf', content: tinyPdf('Intranet RH - cahier des charges'), contentType: 'application/pdf' },
      projectId: nadia.projectId,
    },
    {
      key: 'brief-reply',
      folder: FOLDERS.sent,
      from: ME,
      to: [nadia.person],
      replyTo: 'brief',
      subject: 'Re: Intranet RH : cahier des charges',
      text: `Bonjour ${nadia.firstName},\n\nMerci pour le cahier des charges. Nous vous proposons de vous présenter notre devis dans vos locaux.\n\nBonne journée,\nAtelier Ordo`,
      date: w(-3, 2),
      hour: 14,
      projectId: nadia.projectId,
    },
    {
      key: 'brief-answer',
      folder: 'INBOX',
      from: nadia.person,
      to: [ME],
      replyTo: 'brief-reply',
      subject: 'Re: Intranet RH : cahier des charges',
      text: `Parfait, merci. Mardi prochain à 10 h vous conviendrait-il ?\n\n${nadia.firstName}`,
      date: w(-3, 3),
      hour: 11,
      seen: true,
      projectId: nadia.projectId,
    },
    {
      folder: FOLDERS.sent,
      from: ME,
      to: [nadia.person],
      subject: 'Devis : intranet RH',
      text: `Bonjour ${nadia.firstName},\n\nSuite à notre rendez-vous, vous trouverez notre devis dans votre espace. Nous restons disponibles pour en parler.\n\nCordialement,\nAtelier Ordo`,
      date: w(-2, 3),
      hour: 15,
      projectId: nadia.projectId,
    },
    {
      folder: FOLDERS.sent,
      from: ME,
      to: [julie.person],
      subject: 'Proposition pour votre portfolio',
      text: `Bonjour ${julie.firstName},\n\nVous trouverez ci-joint notre proposition pour votre portfolio en ligne. Nous restons disponibles pour en discuter.\n\nCordialement,\nAtelier Ordo`,
      date: w(-12, 2),
      hour: 10,
      projectId: julie.projectId,
    },
    {
      folder: 'INBOX',
      from: marc.person,
      to: [ME],
      subject: 'Retours sur la page produit',
      text: `Bonjour,\n\nL’équipe a regardé la page produit sur le serveur de recette : nous aimons beaucoup. Deux remarques :\n- le bandeau est un peu sombre ;\n- le choix du créneau de retrait pourrait être plus visible.\n\nMerci !\n${marc.person.name}`,
      date: w(-1, 2),
      hour: 16,
      seen: true,
      flagged: true,
      projectId: marc.projectId,
    },
    {
      folder: FOLDERS.sent,
      from: ME,
      to: [marc.person],
      subject: 'Nouvelle version du bandeau',
      text: `Bonjour ${marc.firstName},\n\nHugo vous propose une variante plus claire du bandeau ; le choix du créneau arrive avec la version bêta.\n\nBonne journée,\nAtelier Ordo`,
      date: w(-1, 4),
      hour: 11,
      projectId: marc.projectId,
    },
    {
      folder: 'INBOX',
      from: julie.person,
      to: [ME],
      subject: 'Question sur votre devis',
      text: `Bonjour,\n\nMerci pour la nouvelle proposition. L’hébergement est-il obligatoire chez vous, ou puis-je garder mon hébergeur actuel ?\n\nCordialement,\n${julie.person.name}`,
      date: w(-1, 4),
      hour: 10,
      projectId: julie.projectId,
    },
    {
      folder: 'INBOX',
      from: thomas.person,
      to: [ME],
      subject: 'Règlement de votre facture',
      text: `Bonjour,\n\nLe virement de votre facture des interventions hors forfait est programmé pour la fin du mois.\n\nBien à vous,\n${thomas.person.name}\n${thomas.company}`,
      date: on(-2),
      hour: 15,
      projectId: thomas.projectId,
    },
    {
      folder: 'INBOX',
      from: karine.person,
      to: [ME],
      subject: 'Accès à l’interface d’administration',
      text: `Bonjour,\n\nPourriez-vous me créer un accès à l’interface du site ? Je dois mettre à jour les horaires d’ouverture du cabinet.\n\nMerci d’avance,\n${karine.firstName}`,
      date: on(-1),
      hour: 8,
      projectId: karine.projectId,
    },
    {
      folder: 'INBOX',
      from: marc.person,
      to: [ME],
      subject: 'Bug sur le formulaire de commande',
      text: `Bonjour,\n\nUne cliente nous signale que le bouton « Commander » ne répond pas sur son téléphone. Pouvez-vous regarder en priorité ?\n\nMerci,\n${marc.firstName}`,
      date: on(-1),
      hour: 17,
      flagged: true,
      projectId: marc.projectId,
    },
    {
      folder: FOLDERS.drafts,
      from: ME,
      to: [julie.person],
      subject: 'Re: Question sur votre devis',
      text: 'Bonjour,\n\nVous pouvez tout à fait garder votre hébergeur actuel : nous retirerons la ligne',
      date: on(-1),
      hour: 18,
    },
    {
      folder: 'INBOX',
      from: { name: 'URSSAF', address: 'ne-pas-repondre@urssaf-demo.fr' },
      to: [ME],
      subject: 'Votre échéancier de cotisations est disponible',
      text: 'Bonjour,\n\nVotre échéancier de cotisations est disponible dans votre espace en ligne.\n\nL’URSSAF',
      date: on(-9),
      hour: 7,
      seen: true,
    },
    {
      folder: 'INBOX',
      from: { name: 'Hébergeur Démo', address: 'facturation@hebergeur-demo.fr' },
      to: [ME],
      subject: 'Votre facture du mois est disponible',
      text: 'Bonjour,\n\nVotre facture d’hébergement est disponible dans votre espace client. Elle sera prélevée sous 5 jours.\n\nL’équipe Hébergeur Démo',
      date: on(-12),
      hour: 6,
      seen: true,
      attachment: { filename: 'facture-hebergement.pdf', content: tinyPdf('Facture hebergement - 25,00 EUR'), contentType: 'application/pdf' },
    },
    {
      folder: 'INBOX',
      from: { name: 'Claire Martin', address: 'claire.martin@prospect-demo.fr' },
      to: [ME],
      subject: 'Demande de devis pour une application mobile',
      text: 'Bonjour,\n\nNous cherchons un prestataire pour développer une application mobile de réservation. Seriez-vous disponible pour un premier échange la semaine prochaine ?\n\nCordialement,\nClaire Martin',
      date: on(-4),
      hour: 17,
    },
    {
      folder: FOLDERS.archive,
      from: marc.person,
      to: [ME],
      subject: 'Bon de commande signé',
      text: `Bonjour,\n\nVeuillez trouver notre devis signé, bon pour accord. Nous avons hâte de commencer !\n\nCordialement,\n${marc.person.name}`,
      date: w(-10, 4),
      hour: 14,
      seen: true,
      attachment: { filename: 'devis-signe.pdf', content: tinyPdf('Devis signe - bon pour accord'), contentType: 'application/pdf' },
      projectId: marc.projectId,
    },
    {
      folder: FOLDERS.archive,
      from: { name: 'Salon du numérique', address: 'inscriptions@salon-demo.fr' },
      to: [ME],
      subject: 'Confirmation de votre inscription',
      text: 'Bonjour,\n\nVotre inscription au Salon du numérique est confirmée. Votre badge vous sera envoyé une semaine avant l’évènement.',
      date: on(-45),
      hour: 9,
      seen: true,
    },
    {
      folder: FOLDERS.trash,
      from: { name: 'Offres exceptionnelles', address: 'promo@spam-demo.fr' },
      to: [ME],
      subject: 'Dernier jour : -70 % sur tout le site',
      text: 'Ne manquez pas nos offres exceptionnelles !',
      date: on(-7),
      hour: 22,
      seen: true,
    },
  ];

  // --- Messages, in date order (threads refer to the Message-ID of earlier ones) --------------------
  const ids = new Map<string, string>();
  const linked: { folder: string; uid: number; projectId: string; sent: boolean }[] = [];
  const inbox = new Map<string, number>();
  const ordered = [...mails].sort((x, y) => `${x.date}${twoDigits(x.hour)}`.localeCompare(`${y.date}${twoDigits(y.hour)}`));
  for (const [index, mail] of ordered.entries()) {
    const date = parisAt(mail.date, mail.hour, (index * 17) % 60);
    const messageId = `<demo-${index}-${mail.date}@${mail.from.address.split('@')[1]}>`;
    if (mail.key) ids.set(mail.key, messageId);
    const parent = mail.replyTo ? ids.get(mail.replyTo) : undefined;
    const raw = await new MailComposer({
      from: mail.from,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      date,
      messageId,
      ...(parent && { inReplyTo: parent, references: [parent] }),
      attachments: mail.attachment ? [mail.attachment] : [],
    })
      .compile()
      .build();
    const flags = [...(mail.seen || !isInbox(mail.folder) ? ['\\Seen'] : []), ...(mail.flagged ? ['\\Flagged'] : []), ...(mail.folder === FOLDERS.drafts ? ['\\Draft'] : [])];
    const appended = await client.append(mail.folder, raw, flags, date);
    if (isInbox(mail.folder) && appended && appended.uid) inbox.set(mail.subject, appended.uid);
    if (mail.projectId && appended && appended.uid) linked.push({ folder: mail.folder, uid: appended.uid, projectId: mail.projectId, sent: mail.folder === FOLDERS.sent });
  }
  await client.logout();

  // --- Copies in the projects -------------------------------------------------------------------------
  for (const item of linked) {
    await copyToProject(await fetchParsed(account.id, item.folder, item.uid), { projectId: item.projectId, accountId: account.id, sent: item.sent });
  }

  // --- Flags, done mails and search folders (reused when they exist: the kept mail accounts may use them) ------
  const label = async (text: string, color: string) => (await prisma.mailLabel.findFirst({ where: { label: text } })) ?? (await mailLabels.create({ label: text, color }));
  const urgent = (await label('Urgent', '#fa5252')).id;
  const billing = (await label('À facturer', '#fab005')).id;
  await label('Personnel', '#e64980');
  const mark = async (subjects: string[], change: Parameters<typeof markMails>[3]) => {
    const uids = subjects.map((subject) => inbox.get(subject)).filter((uid): uid is number => uid !== undefined);
    if (uids.length) await markMails(account.id, 'INBOX', uids, change);
  };
  await mark(['Bug sur le formulaire de commande', 'Accès à l’interface d’administration'], { labelId: urgent, on: true });
  await mark(['Règlement de votre facture', 'Question sur votre devis'], { labelId: billing, on: true });
  await mark(['Votre échéancier de cotisations est disponible', 'Votre facture du mois est disponible', 'Règlement de votre facture'], { done: true });
  for (const search of [
    { ...EMPTY_MAIL_SEARCH, label: 'À traiter', state: 'todo' as const },
    { ...EMPTY_MAIL_SEARCH, label: 'Mails urgents', scope: 'all' as const, labelIds: [urgent] },
    { ...EMPTY_MAIL_SEARCH, label: 'Avec pièces jointes', scope: 'all' as const, attachments: true },
  ]) {
    if (!(await prisma.mailSearch.findFirst({ where: { label: search.label } }))) await createSearch(search);
  }

  // --- A mail scheduled for tomorrow morning ------------------------------------------------------------
  await scheduleMail(
    {
      accountId: account.id,
      to: [marc.person.address],
      subject: 'Version bêta de la boutique',
      html: `<p>Bonjour ${marc.firstName},</p><p>La version bêta arrive en fin de semaine prochaine : je vous propose de la découvrir ensemble au point du jeudi.</p><p>Bonne journée,</p>`,
      projectId: marc.projectId,
    },
    parisAt(on(1), 8, 30),
  );
  closeImap(account.id);
}

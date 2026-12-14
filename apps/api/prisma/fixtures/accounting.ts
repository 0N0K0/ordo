import { type AccountingDocumentType, type AccountingLineInput, type CompanyProfileInput, formatDay, parseDay, round2, sumOf, twoDigits } from '@ordo/shared';
import { prisma } from '../../src/db';
import type { CatalogItem } from '../../src/generated/prisma/client';
import { createDocument, createFromDocument, defaultFields, finalizeDocument, updateDocument } from '../../src/services/accounting/accounting-documents';
import { createCatalogItem } from '../../src/services/accounting/catalog';
import { createClientContact, createClientService } from '../../src/services/accounting/client-parties';
import { updateClientDetails } from '../../src/services/projects/clients';
import { setCompanyLogo, updateCompanyProfile } from '../../src/services/accounting/company';
import { statusOf } from '../../src/services/accounting/document-statuses';
import { acceptQuote, addReminder, documentBalances, markSent, recordPayment, setTrackingStatus } from '../../src/services/accounting/document-tracking';
import { importDocument } from '../../src/services/accounting/imported-documents';
import { createRecurringInvoice, issueRecurringInvoice } from '../../src/services/accounting/recurring-invoices';
import { setArchived } from '../../src/services/workspaces/archive';
import { createClient, setClientFavorite } from '../../src/services/projects/clients';
import { importStatement } from '../../src/services/treasury/treasury-import';
import { createEntry, EMPTY_ENTRY, rule } from './factories';
import { initialsFile, logoFile } from './images';
import { idOf, type Refs, type TreasurySettings } from './load-workspace';
import { pdfFile } from './mail';
import { parisAt, relativeDay, type DemoDocument, type DemoLine, type DemoPro } from './scenario';

/** Seller of the fixture documents: the company of the agency. */
const DEMO_COMPANY = 'Atelier Ordo (démo)';

/**
 * Digits with their Luhn key added (a valid SIREN or SIRET).
 * @param {string} digits Digits without their key.
 * @returns {string} Digits and key.
 */
function withLuhnKey(digits: string): string {
  for (let key = 0; key <= 9; key += 1) {
    const candidate = `${digits}${key}`;
    let sum = 0;
    for (let index = 0; index < candidate.length; index += 1) {
      let digit = Number(candidate[candidate.length - 1 - index]);
      if (index % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
      sum += digit;
    }
    if (sum % 10 === 0) return candidate;
  }
  return digits;
}

/**
 * Legal identifiers of a French company from the first 8 digits of its SIREN: SIREN and SIRET of its first
 * establishment with their Luhn key, intra-community VAT number with its key.
 * @param {string} stem First 8 digits of the SIREN.
 * @returns {{ siren: string, siret: string, vatNumber: string }} Identifiers.
 */
export function legalIds(stem: string): { siren: string; siret: string; vatNumber: string } {
  const siren = withLuhnKey(stem);
  return { siren, siret: withLuhnKey(`${siren}0001`), vatNumber: `FR${twoDigits((12 + 3 * (Number(siren) % 97)) % 97)}${siren}` };
}

const companyIds = legalIds('91234567');

/** Company profile of the agency: legal mentions, bank details and default terms. */
export const DEMO_COMPANY_PROFILE = {
  name: DEMO_COMPANY,
  legalForm: 'SASU',
  capital: '1 000 €',
  registration: `RCS Lyon ${companyIds.siren.replace(/(\d{3})(?=\d)/g, '$1 ')}`,
  ...companyIds,
  activityCode: '62.01Z',
  vatApplicable: true,
  address: { lines: ['12 rue de la République'], postalCode: '69002', city: 'Lyon', region: '', country: 'FR' },
  email: 'contact@atelier-demo.fr',
  phone: '04 78 00 00 00',
  website: 'https://atelier-demo.fr',
  bankName: 'Banque Démo',
  accountHolder: DEMO_COMPANY,
  iban: 'FR76 3000 6000 0112 3456 7890 189',
  bic: 'AGRIFRPP',
  paymentTerms: 'À 30 jours',
  paymentDays: 30,
  paymentMethods: 'Virement bancaire',
  lateInterest: 'Trois fois le taux d’intérêt légal',
  otherMentions: 'Pas d’escompte pour paiement anticipé. Indemnité forfaitaire pour frais de recouvrement : 40 €.',
  referenceLabel: 'Bon de commande',
  quoteValidityDays: 45,
} satisfies Partial<CompanyProfileInput>;

/**
 * Company profile of the agency and its logo.
 * @returns {Promise<void>}
 */
async function seedCompany(): Promise<void> {
  await updateCompanyProfile(DEMO_COMPANY_PROFILE);
  await setCompanyLogo(await logoFile(DEMO_COMPANY, '#228be6'));
}

/**
 * Clients of the story with their billing details, services and contacts (the favorite with its logo).
 * @param {DemoPro} pro Professional workspace.
 * @param {Refs} refs References (filled).
 * @returns {Promise<void>}
 */
export async function loadClients(pro: DemoPro, refs: Refs): Promise<void> {
  for (const client of pro.clients) {
    const { id } = await createClient({ name: client.name, color: client.color, icon: client.favorite ? initialsFile(client.name, client.color) : null });
    refs.clients.set(client.key, id);
    if (client.favorite) await setClientFavorite(id, true);
    const ids = client.sirenStem ? legalIds(client.sirenStem) : { siren: '', siret: '', vatNumber: null };
    await updateClientDetails(id, {
      kind: client.kind,
      firstName: client.firstName ?? null,
      lastName: client.lastName ?? null,
      address: { lines: [client.street], postalCode: client.postalCode, city: client.city, region: '', country: 'FR' },
      email: client.email,
      phones: [{ label: client.kind === 'INDIVIDUAL' ? 'Mobile' : 'Standard', number: client.phone }],
      website: client.website ?? null,
      ...ids,
      activityCode: client.activityCode ?? null,
    });
    const services = new Map<string, string>();
    for (const label of client.services) services.set(label, (await createClientService(id, { label, address: null, email: '', phones: [] })).id);
    for (const contact of client.contacts) {
      await createClientContact(id, {
        serviceId: contact.service ? idOf(services, contact.service, 'service') : null,
        firstName: contact.firstName,
        lastName: contact.lastName,
        email: contact.email,
        jobTitle: contact.jobTitle,
        phones: [{ label: 'Direct', number: contact.phone }],
      });
    }
  }
}

/**
 * Catalogue of products and services (one archived offer).
 * @returns {Promise<Map<string, CatalogItem>>} Items by label.
 */
async function seedCatalog(): Promise<Map<string, CatalogItem>> {
  const items = [
    { label: 'Développement', unit: 'HOUR', unitPrice: 75, description: 'Développement, intégration et tests.' },
    { label: 'Journée de développement', unit: 'DAY', unitPrice: 550, description: null },
    { label: 'Journée de conseil', unit: 'DAY', unitPrice: 650, description: 'Atelier, audit ou accompagnement, sur site ou à distance.' },
    { label: 'Maquettes', unit: 'FLAT', unitPrice: 1800, description: '- Maquettes ordinateur et mobile\n- Deux allers-retours de corrections' },
    { label: 'Formation', unit: 'DAY', unitPrice: 900, description: 'Formation des équipes à l’outil livré (8 personnes au plus).' },
    { label: 'Maintenance mensuelle', unit: 'MONTH', unitPrice: 150, description: 'Mises à jour de sécurité, sauvegardes et support (2 h incluses).' },
    { label: 'Hébergement', unit: 'MONTH', unitPrice: 25, description: null },
    { label: 'Nom de domaine', unit: 'UNIT', unitPrice: 15, description: 'Renouvellement annuel.' },
    { label: 'Audit SEO (ancienne offre)', unit: 'FLAT', unitPrice: 1200, description: null, archived: true },
  ] as const;
  const created = new Map<string, CatalogItem>();
  for (const { archived, ...item } of items.map((item) => ({ archived: false as boolean, ...item }))) {
    const saved = await createCatalogItem({ kind: 'ITEM', vatRate: 20, ...item });
    if (archived) await setArchived('CATALOG_ITEM', [saved.id], true);
    created.set(item.label, saved);
  }
  const travel = await createCatalogItem({ kind: 'DISBURSEMENT', label: 'Frais de déplacement', description: 'Billets de train, sur justificatifs.', unit: 'FLAT', unitPrice: 0, vatRate: 0 });
  created.set(travel.label, travel);
  return created;
}

/**
 * Line from a catalogue item.
 * @param {CatalogItem} item Item.
 * @param {DemoLine} line Quantity, and price or description when they differ.
 * @returns {AccountingLineInput} Line.
 */
function itemLine(item: CatalogItem, line: DemoLine): AccountingLineInput {
  return {
    kind: item.kind === 'DISBURSEMENT' ? 'DISBURSEMENT' : 'ITEM',
    label: item.label,
    description: line.description ?? item.description,
    quantity: line.quantity,
    unit: item.unit,
    unitPrice: line.unitPrice ?? Number(item.unitPrice),
    vatRate: Number(item.vatRate),
    discountType: null,
    discountValue: null,
  };
}

/**
 * Section title line.
 * @param {string} label Its label.
 * @returns {AccountingLineInput} Line.
 */
const section = (label: string): AccountingLineInput => ({ kind: 'TEXT', label, description: null, quantity: 1, unit: 'UNIT', unitPrice: 0, vatRate: 0, discountType: null, discountValue: null });

/**
 * Accounting of the story: company, catalogue, documents made final in the order of their dates (numbers follow
 * dates), the recurring invoice issued by hand on its days, sending, acceptance and refusal, payments, refunds and
 * reminders, time billed, documents issued before Ordo, a bank statement left to sort out. After the time spent and the
 * movements of the treasury (`loadTreasury`).
 * @param {DemoPro} pro Professional workspace.
 * @param {Refs} refs References.
 * @param {TreasurySettings} settings Settings of the treasury.
 * @param {string} today Today.
 * @returns {Promise<void>}
 */
export async function seedAccounting(pro: DemoPro, refs: Refs, settings: TreasurySettings, today: string): Promise<void> {
  await seedCompany();
  const catalog = await seedCatalog();
  const bank = idOf(settings.accounts, 'bank', 'compte');
  const ids = new Map<string, string>();

  /**
   * Lines of a document of the story.
   * @param {DemoDocument} document Document.
   * @returns {AccountingLineInput[]} Lines.
   */
  const linesOf = (document: DemoDocument) => (document.lines ?? []).map((line) => ('section' in line ? section(line.section) : itemLine(idOf(catalog, line.item, 'article'), line)));

  /**
   * Makes a draft final, validated on its issue day at 10:00 (never after now).
   * @param {string} id Draft.
   * @returns {Promise<void>}
   */
  const finalize = async (id: string): Promise<void> => {
    const { issueDate } = await finalizeDocument(id);
    const finalizedAt = parisAt(formatDay(issueDate), 10);
    await prisma.accountingDocument.update({ where: { id }, data: { finalizedAt: finalizedAt.getTime() > Date.now() ? new Date() : finalizedAt } });
  };

  /**
   * Issues by hand, and validates, the invoices of the recurring invoices due on a day or before, as the user would.
   * @param {string} date Day.
   * @returns {Promise<void>}
   */
  const issueRecurring = async (date: string): Promise<void> => {
    for (const recurring of await prisma.recurringInvoice.findMany({ where: { active: true, archivedAt: null } })) {
      for (let next = recurring.nextDate && formatDay(recurring.nextDate); next && next <= date; ) {
        for (const id of await issueRecurringInvoice(recurring.id, next, date)) await finalize(id);
        const moved = await prisma.recurringInvoice.findUniqueOrThrow({ where: { id: recurring.id } });
        next = moved.nextDate && formatDay(moved.nextDate);
      }
    }
  };

  /**
   * Creates a document of the story (made from another one, from its time spent, or with its lines).
   * @param {DemoDocument} document Document.
   * @returns {Promise<string>} Document id.
   */
  const create = async (document: DemoDocument): Promise<string> => {
    const projectId = idOf(refs.projects, document.project, 'projet');
    if (document.from) {
      const made = await createFromDocument(idOf(ids, document.from, 'document'), document.type, { depositPercent: document.depositPercent ?? null, issueDate: document.date });
      await updateDocument(made.id, { label: document.label, ...(document.lines && { lines: linesOf(document) }) });
      return made.id;
    }
    const clientId = idOf(refs.clients, document.client, 'client');
    const contact = await prisma.clientContact.findFirst({ where: { clientId }, orderBy: { createdAt: 'asc' } });
    const type = document.type as Extract<AccountingDocumentType, 'QUOTE' | 'INVOICE'>;
    const billed = document.billsTime
      ? await prisma.timeEntry.findMany({ where: { projectId, documentId: null, duration: { not: null }, startedAt: { lt: parseDay(document.date) } }, orderBy: { startedAt: 'asc' } })
      : [];
    const done = [...new Set(billed.map((entry) => entry.description).filter(Boolean))];
    const made = await createDocument(type, {
      ...(await defaultFields(type, clientId, document.date)),
      contactId: contact?.id ?? null,
      serviceId: contact?.serviceId ?? null,
      projectId,
      label: document.label,
      ...(document.introduction && { introduction: document.introduction }),
      ...(document.conclusion && { conclusion: document.conclusion }),
      ...(document.billingSchedule && { billingSchedule: document.billingSchedule }),
      ...(document.dueDate && { dueDate: document.dueDate }),
      ...(document.type === 'QUOTE' && document.depositPercent && { depositType: 'PERCENT' as const, depositValue: document.depositPercent }),
      ...(document.depositAmount && { depositType: 'AMOUNT' as const, depositValue: document.depositAmount }),
      ...(document.discountPercent && { globalDiscountType: 'PERCENT' as const, globalDiscountValue: document.discountPercent }),
      ...(billed.length
        ? {
            paymentTerms: 'À réception',
            dueDate: document.date,
            serviceStart: formatDay(billed[0].startedAt),
            serviceEnd: formatDay(billed[billed.length - 1].startedAt),
            lines: [itemLine(idOf(catalog, 'Développement', 'article'), { item: 'Développement', quantity: round2(sumOf(billed, (entry) => entry.duration ?? 0) / 3600), description: done.map((text) => `- ${text}`).join('\n') })],
            timeEntryIds: billed.map((entry) => entry.id),
          }
        : { lines: linesOf(document) }),
    });
    return made.id;
  };

  // Documents made final in date order; the recurring invoices due before each one are issued first.
  const ordered = [...pro.documents].sort((a, b) => a.date.localeCompare(b.date));
  for (const document of ordered) {
    await issueRecurring(document.date);
    const id = await create(document);
    ids.set(document.key, id);
    if (!document.draft) await finalize(id);
    if (document.recurringFrom) {
      await createRecurringInvoice(id, { label: `${document.label} : ${pro.clients.find((client) => client.key === document.client)?.name ?? ''}`, recurrence: rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' }), startDate: document.recurringFrom, active: true });
    }
  }
  await issueRecurring(today);

  // --- Sending, acceptance, refusal -----------------------------------------------------------------------
  // Sent on their issue day, once validated (the service keeps a past day at noon).
  for (const document of await prisma.accountingDocument.findMany({ where: { status: 'FINAL' }, select: { id: true, issueDate: true } })) {
    const story = ordered.find((item) => ids.get(item.key) === document.id);
    await markSent(document.id, { date: formatDay(document.issueDate), via: story?.sentVia ?? 'MAIL' });
  }
  for (const document of ordered) {
    const id = idOf(ids, document.key, 'document');
    if (document.accepted) await acceptQuote(id, document.accepted, pdfFile('Devis signé.pdf', `Devis signe - ${document.label.normalize('NFD').replace(/[^\x20-\x7e]/g, '')}`));
    if (document.refused) await setTrackingStatus(id, (await statusOf('QUOTE', 'REFUSED')).id);
  }

  // --- Payments, refunds and reminders, in date order ------------------------------------------------------
  const payments = ordered.flatMap((document) => (document.payments ?? []).map((payment) => ({ document, ...payment }))).sort((a, b) => a.on.localeCompare(b.on));
  // An invoice later credited was paid in full before its credit note (which is then refunded).
  const credited = new Set(ordered.filter((document) => document.type === 'CREDIT_NOTE' && document.from).map((document) => document.from));
  for (const { document, on, share } of payments) {
    const id = idOf(ids, document.key, 'document');
    const due = credited.has(document.key) ? Number((await prisma.accountingDocument.findUniqueOrThrow({ where: { id }, select: { totalGross: true } })).totalGross) : ((await documentBalances()).get(id)?.balance ?? 0) / 100;
    // A share of what is due (a half, all of it), not a quantity times a price.
    // eslint-disable-next-line no-restricted-syntax -- a share of an amount, rounded to the cent.
    const amount = round2(due * share);
    if (amount > 0) await recordPayment(id, { accountId: bank, date: on, amount, methodId: idOf(settings.methods, document.client === 'librairie' ? 'Chèque' : 'Virement', 'moyen de paiement') });
  }
  for (const document of ordered) {
    for (const reminder of document.reminders ?? []) {
      const id = idOf(ids, document.key, 'document');
      await addReminder(id, reminder.note);
      const written = await prisma.documentReminder.findFirst({ where: { documentId: id }, orderBy: { createdAt: 'desc' }, select: { id: true } });
      if (written) await prisma.documentReminder.update({ where: { id: written.id }, data: { date: parisAt(reminder.on, 11), createdAt: parisAt(reminder.on, 11) } });
    }
  }
  // The recurring invoices are paid a week after they are issued, the last one excepted (not yet).
  const recurring = await prisma.accountingDocument.findMany({ where: { recurringId: { not: null }, status: 'FINAL' }, orderBy: { issueDate: 'asc' } });
  for (const invoice of recurring.slice(0, -1)) {
    const due = ((await documentBalances()).get(invoice.id)?.balance ?? 0) / 100;
    const on = relativeDay(formatDay(invoice.issueDate))(7);
    if (due > 0 && on < today) await recordPayment(invoice.id, { accountId: bank, date: on, amount: due, methodId: idOf(settings.methods, 'Virement', 'moyen de paiement') });
  }

  // --- Documents issued before Ordo -------------------------------------------------------------------------
  for (const imported of pro.imported) {
    const document = await importDocument(
      {
        type: imported.type,
        number: imported.number,
        issueDate: imported.date,
        dueDate: imported.dueDate ?? null,
        clientId: imported.client ? idOf(refs.clients, imported.client, 'client') : null,
        clientName: imported.clientName ?? null,
        projectId: null,
        label: imported.label,
        note: null,
        currency: 'EUR',
        totalNet: imported.net,
        totalVat: imported.vat,
        totalGross: imported.net + imported.vat,
        settled: imported.settled,
      },
      null,
    );
    if (imported.paidOn) {
      await createEntry({
        ...EMPTY_ENTRY,
        accountId: bank,
        status: 'ACTUAL',
        date: imported.paidOn,
        label: `Règlement ${imported.number}`,
        amount: imported.net + imported.vat,
        categoryIds: settings.categoryIds('Prestations'),
        methodId: idOf(settings.methods, 'Virement', 'moyen de paiement'),
        clientId: imported.client ? idOf(refs.clients, imported.client, 'client') : null,
        allocations: [{ documentId: null, importedDocumentId: document.id, amount: imported.net + imported.vat }],
      });
    }
  }

  // --- Bank statement imported (its CSV format remembered by the account): left to sort out ----------------
  const on = relativeDay(today);
  await importStatement({
    accountId: bank,
    mapping: { separator: ';', encoding: 'windows-1252', skipRows: 4, dateColumn: 0, dateFormat: 'DD/MM/YYYY', labelColumns: [1, 2], amountColumn: null, debitColumn: 3, creditColumn: 4 },
    rows: [
      { date: on(-6), label: 'CB AMAZON MKTPLACE', amount: -45.9 },
      { date: on(-5), label: 'PRLV SEPA FREE MOBILE', amount: -19.99 },
      { date: on(-3), label: 'VIR SEPA REMBOURSEMENT TROP PERCU', amount: 12.5 },
    ],
  });
}

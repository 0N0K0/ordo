import { describe, expect, it } from 'vitest';
import { documentTotals, type Buyer, type DocumentWithLines, type Seller } from '../src/services/accounting/accounting-documents';
import { facturXml } from '../src/services/accounting/factur-x';

// The description of a line in the Factur-X of a document (`docs/business-rules/finances/accounting.md`, « Factur-X »):
// its markdown as plain text (`markdownText`), escaped in the XML, a code block too.

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/** A final invoice of one line whose description has characters of XML, in a paragraph and in a code block. */
const INVOICE = {
  type: 'INVOICE',
  number: 'F-2026-001',
  issueDate: new Date('2026-12-01T00:00:00Z'),
  dueDate: null,
  serviceStart: null,
  serviceEnd: null,
  currency: 'EUR',
  vatApplicable: true,
  vatExemptionText: null,
  globalDiscountType: null,
  globalDiscountValue: null,
  paymentTerms: null,
  lateInterest: null,
  otherMentions: null,
  referenceValue: null,
  showBankDetails: false,
  lines: [
    {
      kind: 'ITEM',
      label: 'Pose',
      description: 'Prix **< 100 €** & pose\n\n```\nif (a < b && c) {}\n```',
      quantity: decimal(1),
      unit: 'UNIT',
      unitPrice: decimal(100),
      vatRate: decimal(20),
      discountType: null,
      discountValue: null,
      deductedDocumentId: null,
    },
  ],
} as unknown as DocumentWithLines;

const SELLER = { name: 'Atelier', contact: null, siren: '912345678', vatNumber: null, email: null, address: null, iban: null, bic: null, accountHolder: null, vatExemptionText: null } as unknown as Seller;
const BUYER = { kind: 'COMPANY', name: 'Client', siren: '841234567', vatNumber: null, email: null, address: null, contact: null, service: null } as unknown as Buyer;

describe('description d’une ligne dans le Factur-X', () => {
  it('its markdown as plain text, « < » and « & » escaped, in a code block too', () => {
    const xml = facturXml(INVOICE, documentTotals(INVOICE), SELLER, BUYER, null);
    const description = /<ram:Description>([\s\S]*?)<\/ram:Description>/.exec(xml)?.[1];
    expect(description).toBe('Prix &lt; 100 € &amp; pose\nif (a &lt; b &amp;&amp; c) {}');
  });
});

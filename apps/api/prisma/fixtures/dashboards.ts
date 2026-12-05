import { chart } from './factories';
import { documentChartFilterSchema, emptyTableFilter, INVOICE_TYPES } from '@ordo/shared';
import type { z } from 'zod';
import { prisma } from '../../src/db';
import { createChart, createDashboard } from '../../src/services/dashboards/dashboards';
import { idOf, type Refs } from './load-workspace';

type DocumentChartFilterInput = z.input<typeof documentChartFilterSchema>;

/**
 * Creates a dashboard and its charts, in order, by their services.
 * @param {string} label Label.
 * @param {string | null} projectId Project (none: of the workspace).
 * @param {{ label: string, wide: boolean, config: unknown }[]} charts Charts.
 * @returns {Promise<void>}
 */
async function board(label: string, projectId: string | null, charts: { label: string; wide: boolean; config: unknown }[]): Promise<void> {
  const { id } = await createDashboard(label, projectId);
  for (const item of charts) await createChart(id, item);
}

/**
 * Dashboards of the agency: « KPI », « Finances », « Facturation » and « Trésorerie » for the workspace, « Sprint »
 * (the running sprint of the Fournil) and « Finances du projet » for the Fournil. After the accounting (finance charts
 * filter its accounts and statuses).
 * @param {Refs} refs References of the professional workspace.
 * @returns {Promise<void>}
 */
export async function seedDashboards(refs: Refs): Promise<void> {
  const fournil = idOf(refs.projects, 'fournil', 'projet');
  const running = idOf(refs.sprints, 's3', 'sprint');
  const charts = [
    { label: 'Tâches fermées par semaine', wide: false, config: chart({ type: 'bar', dimension: 'closedAt', bucket: 'week', period: 'past:91' }) },
    {
      label: 'Vélocité par sprint (effort)',
      wide: true,
      config: chart({
        type: 'stackedBar',
        dimension: 'sprint',
        measure: 'effort',
        series: 'state',
        filter: { ...emptyTableFilter(), children: [{ type: 'condition', id: 'planned', field: 'sprint', operator: 'isNotEmpty', value: null }] },
      }),
    },
    {
      label: 'Charge ouverte par assigné',
      wide: false,
      config: chart({
        type: 'bar',
        dimension: 'assignees',
        measure: 'effort',
        series: 'priority',
        filter: { ...emptyTableFilter(), children: [{ type: 'condition', id: 'open', field: 'closed', operator: 'isFalse', value: null }] },
      }),
    },
    { label: 'Répartition par statut', wide: false, config: chart({ type: 'donut', dimension: 'status' }) },
    { label: 'Tâches créées (cumul mensuel)', wide: true, config: chart({ type: 'area', dimension: 'createdAt', bucket: 'month', period: 'past:365', cumulative: true, series: 'type' }) },
  ];
  await board('KPI', null, charts);

  const financeCharts = [
    {
      label: 'Chiffre d’affaires HT par mois',
      wide: true,
      config: chart({
        source: 'documents',
        type: 'bar',
        dimension: 'issueDate',
        bucket: 'month',
        period: 'past:365',
        measure: 'totalNet',
        documents: { types: ['INVOICE', 'DEPOSIT_INVOICE', 'CREDIT_NOTE'] },
      }),
    },
    {
      label: 'Reste à encaisser par client',
      wide: false,
      config: chart({ source: 'documents', type: 'stackedBar', dimension: 'client', measure: 'balance', series: 'payment', documents: { types: [...INVOICE_TYPES] } }),
    },
    { label: 'Devis par statut de suivi', wide: false, config: chart({ source: 'documents', type: 'donut', dimension: 'trackingStatus', measure: 'count', documents: { types: ['QUOTE'] } }) },
    { label: 'Solde de trésorerie', wide: true, config: chart({ source: 'treasury', type: 'line', dimension: 'date', bucket: 'week', period: 'past:182', measure: 'balance' }) },
    {
      label: 'Entrées et sorties par mois',
      wide: false,
      config: chart({ source: 'treasury', type: 'bar', dimension: 'date', bucket: 'month', period: 'past:182', measure: 'amount', series: 'direction' }),
    },
    {
      label: 'Dépenses par catégorie',
      wide: false,
      config: chart({ source: 'treasury', type: 'donut', dimension: 'category', period: 'past:365', measure: 'expense', treasury: { direction: 'out' } }),
    },
  ];
  await board('Finances', null, financeCharts);

  const sentQuotes = await prisma.documentStatus.findMany({ where: { scope: 'QUOTE', category: 'SENT' }, select: { id: true } });
  const invoices: DocumentChartFilterInput = { types: [...INVOICE_TYPES] };
  const invoicingCharts = [
    {
      label: 'Chiffre d’affaires HT cumulé',
      wide: true,
      config: chart({
        source: 'documents',
        type: 'area',
        dimension: 'issueDate',
        bucket: 'month',
        period: 'past:365',
        measure: 'totalNet',
        cumulative: true,
        documents: { types: ['INVOICE', 'DEPOSIT_INVOICE', 'CREDIT_NOTE'] },
      }),
    },
    { label: 'Encaissé par mois', wide: false, config: chart({ source: 'documents', type: 'bar', dimension: 'issueDate', bucket: 'month', period: 'past:365', measure: 'paid', documents: invoices }) },
    {
      label: 'CA par client et paiement',
      wide: false,
      config: chart({
        source: 'documents',
        type: 'stackedBar',
        dimension: 'client',
        period: 'past:365',
        measure: 'totalNet',
        series: 'payment',
        documents: { types: ['INVOICE', 'DEPOSIT_INVOICE', 'CREDIT_NOTE'] },
      }),
    },
    {
      label: 'Reste à encaisser par échéance',
      wide: true,
      config: chart({ source: 'documents', type: 'stackedBar', dimension: 'dueDate', bucket: 'month', period: 'all', measure: 'balance', series: 'client', documents: invoices }),
    },
    { label: 'CA TTC par projet', wide: false, config: chart({ source: 'documents', type: 'donut', dimension: 'project', period: 'past:365', measure: 'totalGross', documents: invoices }) },
    {
      label: 'Devis envoyés par mois',
      wide: false,
      config: chart({ source: 'documents', type: 'stackedBar', dimension: 'sentAt', bucket: 'month', period: 'past:365', measure: 'count', series: 'trackingStatus', documents: { types: ['QUOTE'] } }),
    },
    {
      label: 'Devis acceptés (montant HT)',
      wide: false,
      config: chart({ source: 'documents', type: 'line', dimension: 'acceptedAt', bucket: 'month', period: 'past:365', measure: 'totalNet', documents: { types: ['QUOTE'] } }),
    },
    {
      label: 'Devis en attente de réponse par client',
      wide: false,
      config: chart({ source: 'documents', type: 'bar', dimension: 'client', measure: 'totalNet', period: 'all', documents: { types: ['QUOTE'], statusIds: sentQuotes.map((status) => status.id) } }),
    },
    { label: 'Documents Ordo / importés', wide: false, config: chart({ source: 'documents', type: 'donut', dimension: 'origin', period: 'all', measure: 'count', series: null }) },
  ];
  await board('Facturation', null, invoicingCharts);

  const bank = await prisma.treasuryAccount.findFirst({ where: { label: 'Compte courant pro' }, select: { id: true } });
  const treasuryCharts = [
    {
      label: 'Solde prévisionnel à 6 mois',
      wide: true,
      config: chart({ source: 'treasury', type: 'line', dimension: 'date', bucket: 'week', period: 'next:182', measure: 'balance', treasury: { includeForecast: true } }),
    },
    {
      label: 'Solde du compte courant',
      wide: false,
      config: chart({ source: 'treasury', type: 'area', dimension: 'date', bucket: 'week', period: 'past:182', measure: 'balance', treasury: { accountIds: bank ? [bank.id] : [] } }),
    },
    { label: 'Flux net cumulé', wide: false, config: chart({ source: 'treasury', type: 'area', dimension: 'date', bucket: 'week', period: 'past:182', measure: 'amount', cumulative: true }) },
    {
      label: 'Sorties par mois et catégorie',
      wide: true,
      config: chart({ source: 'treasury', type: 'stackedBar', dimension: 'date', bucket: 'month', period: 'past:182', measure: 'expense', series: 'category', treasury: { direction: 'out' } }),
    },
    {
      label: 'Entrées et sorties prévues',
      wide: false,
      config: chart({ source: 'treasury', type: 'bar', dimension: 'date', bucket: 'month', period: 'next:182', measure: 'amount', series: 'direction', treasury: { includeForecast: true } }),
    },
    { label: 'Entrées par catégorie', wide: false, config: chart({ source: 'treasury', type: 'donut', dimension: 'category', period: 'past:365', measure: 'income', treasury: { direction: 'in' } }) },
    { label: 'Mouvements par compte', wide: false, config: chart({ source: 'treasury', type: 'bar', dimension: 'account', period: 'past:365', measure: 'count', series: 'direction' }) },
  ];
  await board('Trésorerie', null, treasuryCharts);

  await board('Sprint', fournil, [
    { wide: true, label: 'Burndown du sprint en cours', config: chart({ type: 'burndown', dimension: 'createdAt', sprintId: running, measure: 'count' }) },
    {
      wide: false,
      label: 'Tâches par sprint et statut',
      config: chart({
        type: 'stackedBar',
        dimension: 'sprint',
        series: 'status',
        filter: { ...emptyTableFilter(), children: [{ type: 'condition', id: 'planned', field: 'sprint', operator: 'isNotEmpty', value: null }] },
      }),
    },
    { wide: false, label: 'Effort livré (cumul)', config: chart({ type: 'line', dimension: 'closedAt', bucket: 'week', period: 'past:91', measure: 'effort', cumulative: true }) },
  ]);

  // Charts of a project dashboard keep the documents and movements of its tree.
  await board('Finances du projet', fournil, [
    {
      wide: true,
      label: 'Facturé par mois',
      config: chart({
        source: 'documents',
        type: 'bar',
        dimension: 'issueDate',
        bucket: 'month',
        period: 'past:365',
        measure: 'totalNet',
        series: 'documentType',
        documents: { types: ['INVOICE', 'DEPOSIT_INVOICE', 'CREDIT_NOTE'] },
      }),
    },
    {
      wide: false,
      label: 'Paiement des factures',
      config: chart({ source: 'documents', type: 'donut', dimension: 'payment', period: 'all', measure: 'totalGross', documents: invoices }),
    },
    {
      wide: false,
      label: 'Devis par statut',
      config: chart({ source: 'documents', type: 'donut', dimension: 'trackingStatus', period: 'all', measure: 'totalNet', documents: { types: ['QUOTE'] } }),
    },
    {
      wide: true,
      label: 'Entrées et sorties du projet',
      config: chart({ source: 'treasury', type: 'bar', dimension: 'date', bucket: 'month', period: 'past:365', measure: 'amount', series: 'direction', treasury: { includeForecast: true } }),
    },
  ]);
}

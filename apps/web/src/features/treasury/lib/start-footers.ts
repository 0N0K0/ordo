import type { StartFooter } from '../../../components/data-table/views/start-footers';

/** Footer new views of a table of signed amounts start with (entries, forecast, deferred debit cards, lines of a split, budgets defined): « Somme » of « Montant ». */
export const AMOUNT_START_FOOTER: StartFooter = { amount: 'sum' };

/** Footer new views of the budgets of the month start with: « Somme » of « Montant du budget », « Montant réel », « Montant prévu », « Montant restant ». */
export const BUDGET_REPORT_START_FOOTER: StartFooter = { budget: 'sum', actual: 'sum', forecast: 'sum', left: 'sum' };

/** Footer new views of the movements outside budgets start with: « Somme » of « Montant réel » and « Montant prévu ». */
export const BUDGET_OUTSIDE_START_FOOTER: StartFooter = { actual: 'sum', forecast: 'sum' };

/** Footer new views of the loans start with: « Somme » of « Solde réel », « Solde prévu », « Solde total », « Sorti vers elle », « Reçu d’elle ». */
export const LOANS_START_FOOTER: StartFooter = { balance: 'sum', forecastBalance: 'sum', totalBalance: 'sum', out: 'sum', in: 'sum' };

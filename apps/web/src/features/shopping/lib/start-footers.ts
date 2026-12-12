import type { StartFooter } from '../../../components/data-table/views/start-footers';

/** Footer new views of the orders start with (all of them, those of a list): « Somme » of « Montant » and « Total estimé ». */
export const ORDERS_START_FOOTER: StartFooter = { amount: 'sum', estimate: 'sum' };

/** Footer new views of the shopping lists start with: « Somme » of « Total estimé » and « Montant ». */
export const SHOPPING_LISTS_START_FOOTER: StartFooter = { total: 'sum', amount: 'sum' };

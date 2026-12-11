/** What a list present is taken out of (« la liste d’achats », « la commande ») and the risk of taking it out. */
export interface ListRemoval {
  /** What it is taken out of (« la liste d’achats »). */
  the: string;
  /** Risk told in the confirmation, for the list named. */
  risk: (label: string) => string;
}

/**
 * Taking a list out of a shopping list, or of an order of its own items: its share of their quantities goes, and the
 * items it alone brought (not bought or ticked yet) are deleted.
 * @param {string} the The list or the order (« la liste d’achats »).
 * @returns {ListRemoval} Removal.
 */
export const removalFrom = (the: string): ListRemoval => ({
  the,
  risk: (label) => `La part de « ${label} » sera retirée des quantités de ${the}, et les éléments qu’elle seule apportait (pas encore achetés ou cochés) seront supprimés.`,
});

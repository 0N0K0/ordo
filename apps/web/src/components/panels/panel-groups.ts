/** Titles of the groups of the panels laid out by `DetailLayout` (tasks, routines, events, products and items of the shopping, orders, deliveries), the same in all. */
export const PANEL_GROUPS = {
  // eslint-disable-next-line no-restricted-syntax -- the links between items, not the people.
  relations: 'Relations',
  comments: 'Commentaires',
  ranking: 'Classement',
  people: 'Parties prenantes',
  /** Who a product or an item of the shopping is for. */
  beneficiaries: 'Bénéficiaires',
  workload: 'Charge',
  planning: 'Planification',
  periods: 'Périodes',
  dates: 'Dates et heures',
  place: 'Lieu',
  alarms: 'Alarmes',
  resources: 'Ressources',
  quantity: 'Quantité et prix',
  conservation: 'Conservation',
  stock: 'Stock',
  contents: 'Contenu',
} as const;

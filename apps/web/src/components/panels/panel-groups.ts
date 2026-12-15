/** Titles of the groups of the panels laid out by `DetailLayout` (tasks, routines, events, items of the shopping, finances…), the same in all. */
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
  /** How to reach a person or a company: its email, phones… */
  contact: 'Coordonnées',
  /** The birth date of a person and the reminders of its birthday. */
  birthday: 'Anniversaire',
  /** The colour and the icon or image of an item. */
  look: 'Apparence',
  /** The projects an item (a contributor) belongs to. */
  projects: 'Projets',
  quantity: 'Quantité et prix',
  conservation: 'Conservation',
  stock: 'Stock',
  contents: 'Contenu',
} as const;

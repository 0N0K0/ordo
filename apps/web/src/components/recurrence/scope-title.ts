/** Titles of the scope question, by action. */
const TITLES = {
  update: 'Modifier un évènement répété',
  delete: 'Supprimer un évènement répété',
  cancel: 'Annuler un évènement répété',
  restore: 'Rétablir un évènement répété',
} as const;

/**
 * Title of the scope question.
 * @param {'update' | 'delete' | 'cancel' | 'restore'} action Change, deletion, cancellation or restoration.
 * @returns {string} Title.
 */
export function scopeTitle(action: keyof typeof TITLES): string {
  return TITLES[action];
}

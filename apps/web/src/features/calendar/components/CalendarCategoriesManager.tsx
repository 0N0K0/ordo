import { CategoriesSettings } from '../../categories/components/CategoriesSettings';

/**
 * Settings of the categories of the events (`CategoriesSettings`): those usable for the events, in a tree.
 * @returns {JSX.Element} Settings.
 */
export function CalendarCategoriesManager() {
  return (
    <CategoriesSettings
      usage="EVENTS"
      colorRequired
      storageKey="calendar-categories"
      usageNoun={{ one: 'de l’évènement', many: 'évènements' }}
      description="Classent les évènements, en arborescence. Filtrer l’agenda sur une catégorie inclut ses sous-catégories. Une catégorie est partagée avec les autres fonctionnalités pour lesquelles elle est utilisable."
    />
  );
}

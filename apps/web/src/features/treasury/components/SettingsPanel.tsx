import { mapById } from '@ordo/shared';
import { TreasuryColumnDefaults } from './TreasuryColumnDefaults';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { toastCallbacks } from '../../../components/feedback/notify';
import { SettingsList } from '../../../components/settings/SettingsList';
import { ListSkeleton } from '../../../components/feedback/Skeletons';
import { SimpleGrid, Stack } from '@mantine/core';
import { counterpartyItems, useInvoiceTreasuryCategories, useTreasuryMutations, useTreasurySettings, type TreasuryCategory, type TreasuryCounterparty, type TreasuryPaymentMethod } from '../api';
import { categoryOptions } from '../lib/categories';
import { TeamPanel } from './TeamPanel';
import { DirectionBadge } from './DirectionBadge';
import { useActiveWorkspace } from '../../workspaces/api';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { AccountsSettings } from './AccountsSettings';
import { BadgeAccountSetting } from './BadgeAccountSetting';
import { countOf, plural } from '../../../lib/text';
import { useCounterpartyItems, useMethodItems } from '../hooks/use-settings-items';
import { CategoriesSettings } from '../../categories/components/CategoriesSettings';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';

/**
 * Number of entries using an item.
 * @param {number} count Count.
 * @returns {string} "3 mouvements".
 */
const entries = (count: number) => countOf(count, 'mouvement');

/**
 * What deleting a category does to its budgets, in words: those having other categories lose it, those it was the only
 * category of are deleted (« ; 2 budgets perdent cette catégorie ; 1 budget qui n’avait qu’elle sera supprimé »).
 * @param {TreasuryCategory} category Category.
 * @returns {string} Text, empty without budget.
 */
const budgetLoss = (category: TreasuryCategory): string => {
  const sole = category.soleBudgetCount;
  const others = category.treasuryBudgetCount - sole;
  return [
    others ? `${countOf(others, 'budget')} ${plural(others, 'perd', 'perdent')} cette catégorie` : '',
    sole ? `${countOf(sole, 'budget')} qui n’${plural(sole, 'avait', 'avaient')} qu’elle ${plural(sole, 'sera supprimé', 'seront supprimés')}` : '',
  ]
    .filter(Boolean)
    .map((text) => ` ; ${text}`)
    .join('');
};

/**
 * Categories usable for the treasury (one tree, for money in and out alike), as every list of categories
 * (`CategoriesSettings`): deleted, a category is taken off its entries, lines and budgets, a budget it was the only
 * category of deleted. Each one tells how many entries, lines and budgets have it.
 * @param {{ categories: TreasuryCategory[] }} props Categories with their counts.
 * @returns {JSX.Element} List.
 */
function CategoryList({ categories }: { categories: TreasuryCategory[] }) {
  const byId = mapById(categories);
  return (
    <CategoriesSettings
      usage="TREASURY"
      storageKey="treasury-categories"
      description="Pour les entrées comme pour les sorties, en arborescence : glissez une catégorie sur une autre pour l’y ranger. Une sous-catégorie sans couleur prend celle de sa catégorie parente. Un mouvement, une ligne ou un budget peut en avoir plusieurs. Une catégorie est partagée avec les autres fonctionnalités pour lesquelles elle est utilisable."
      counts={new Map(categories.map((category) => [category.id, category.treasuryEntryCount + category.treasuryLineCount + category.treasuryBudgetCount]))}
      deleteMessage={(item, path) => {
        const category = byId.get(item.id);
        return (
          <>
            « {path} » sera supprimée définitivement
            {category && category.treasuryEntryCount + category.treasuryLineCount
              ? ` et retirée de ${[category.treasuryEntryCount ? entries(category.treasuryEntryCount) : '', category.treasuryLineCount ? countOf(category.treasuryLineCount, 'ligne') : ''].filter(Boolean).join(' et ')}`
              : ''}
            {category ? budgetLoss(category) : ''}. Ses sous-catégories remonteront d’un niveau.
          </>
        );
      }}
    />
  );
}

/**
 * Payment methods, as every settings list: name, color, image and the directions each one serves, reordered by drag
 * and drop.
 * @param {{ methods: TreasuryPaymentMethod[] }} props Methods.
 * @returns {JSX.Element} List.
 */
function MethodList({ methods }: { methods: TreasuryPaymentMethod[] }) {
  const { deleteMethod } = useTreasuryMutations();
  const definition = useMethodItems();
  return (
    <SettingsList
      {...definition}
      title="Moyens de paiement"
      description="Virement, carte, chèque… pour les entrées, les sorties ou les deux."
      noun="le moyen de paiement"
      items={methods}
      usage={new Map(methods.map((method) => [method.id, method.entryCount]))}
      usageNoun={{ one: 'du mouvement', many: 'mouvements' }}
      remove={(id) => deleteMethod.mutateAsync(id)}
      renderBadges={(method) => (
        <>
          {method.incoming && <DirectionBadge direction="IN" plural />}
          {method.outgoing && <DirectionBadge direction="OUT" plural />}
        </>
      )}
    />
  );
}

/**
 * Counterparties that are not clients, as every settings list: name, color, image, note and archived, reordered by
 * drag and drop.
 * @param {{ counterparties: TreasuryCounterparty[] }} props Counterparties.
 * @returns {JSX.Element} List.
 */
function CounterpartyList({ counterparties }: { counterparties: TreasuryCounterparty[] }) {
  const { deleteCounterparty } = useTreasuryMutations();
  const definition = useCounterpartyItems();
  return (
    <SettingsList
      {...definition}
      title="Tiers"
      description="Émetteurs et destinataires qui ne sont pas des clients : fournisseurs, administrations, banques… Les clients sont proposés d’office."
      noun="le tiers"
      items={counterpartyItems(counterparties)}
      usage={new Map(counterparties.map((counterparty) => [counterparty.id, counterparty.entryCount]))}
      usageNoun={{ one: 'du mouvement', many: 'mouvements' }}
      remove={(id) => deleteCounterparty.mutateAsync(id)}
      deleteMessage={(counterparty) => (
        <>
          « {counterparty.name} » sera supprimé définitivement.
          {counterparty.entryCount === 1
            ? ' Son mouvement n’aura plus d’émetteur ou de destinataire : archivez-le plutôt pour le garder.'
            : counterparty.entryCount
              ? ` Ses ${entries(counterparty.entryCount)} n’auront plus d’émetteur ou de destinataire : archivez-le plutôt pour les garder.`
              : ''}
        </>
      )}
    />
  );
}

/**
 * Treasury categories of the payments of invoices (money in) and of the refunds of credit notes (money out), several
 * each: what is expected of the invoices (forecast) and their payments count in the budgets of these categories. Each
 * field saves its own set only.
 * @param {{ categories: TreasuryCategory[] }} props Categories of the treasury.
 * @returns {JSX.Element} Section.
 */
function InvoiceCategories({ categories }: { categories: TreasuryCategory[] }) {
  const { data: chosen } = useInvoiceTreasuryCategories();
  const { setInvoiceCategories } = useTreasuryMutations();
  const invoiceCategoryIds = chosen?.invoiceCategoryIds ?? [];
  const creditNoteCategoryIds = chosen?.creditNoteCategoryIds ?? [];
  /**
   * Saves the set of one field.
   * @param {{ invoiceCategoryIds?: string[], creditNoteCategoryIds?: string[] }} changes Set changed.
   * @returns {void}
   */
  const save = (changes: { invoiceCategoryIds?: string[]; creditNoteCategoryIds?: string[] }) => setInvoiceCategories.mutate(changes, toastCallbacks('Catégories enregistrées.'));
  return (
    <SettingsSection title="Factures et avoirs" description="Ce qui est attendu des factures validées (prévisionnel) et leurs règlements comptent dans les budgets de ces catégories.">
      {/* Side by side when the sidebar is wide enough (its width, not the window's). */}
      <SimpleGrid type="container" cols={{ base: 1, '520px': 2 }} spacing="sm">
        <BatchMultiSelect
          label="Règlements des factures"
          placeholder={invoiceCategoryIds.length ? undefined : 'Aucune (hors budget)'}
          searchable
          {...treeSelectProps(categoryOptions(categories, undefined, invoiceCategoryIds))}
          value={invoiceCategoryIds}
          onChange={(value) => save({ invoiceCategoryIds: value })}
        />
        <BatchMultiSelect
          label="Remboursements des avoirs"
          placeholder={creditNoteCategoryIds.length ? undefined : 'Aucune (hors budget)'}
          searchable
          {...treeSelectProps(categoryOptions(categories, undefined, creditNoteCategoryIds))}
          value={creditNoteCategoryIds}
          onChange={(value) => save({ creditNoteCategoryIds: value })}
        />
      </SimpleGrid>
    </SettingsSection>
  );
}

/**
 * Treasury settings: accounts and the account of the badge of the menu, contexts (how entries are split), categories (one tree, with sub-categories), payment methods and the counterparties that are not clients, then the columns of new views of
 * its tables.
 * @returns {JSX.Element} Panel.
 */
export function SettingsPanel() {
  const { data: settings, isPending } = useTreasurySettings();
  // No invoicing in a personal workspace.
  const { perso } = useActiveWorkspace();
  if (isPending || !settings) return <ListSkeleton items={6} />;
  const { treasuryCategories: categories, treasuryPaymentMethods: methods, treasuryCounterparties: counterparties } = settings;

  return (
    <Stack gap="md">
      <AccountsSettings />
      <BadgeAccountSetting />
      <TeamPanel />
      {/* One column: these settings are in the settings sidebar. */}
      <CategoryList categories={categories} />
      {!perso && <InvoiceCategories categories={categories} />}
      <MethodList methods={methods} />
      <CounterpartyList counterparties={counterparties} />
      {/* Last: the columns of new views of its tables (long lists). */}
      <TreasuryColumnDefaults />
    </Stack>
  );
}

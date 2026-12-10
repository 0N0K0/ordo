# Montants signés

Affichage et saisie d'un montant signé (mouvement d'argent ou de stock) : entrée en vert avec « + », sortie en rouge. Source : `apps/web/src/components/money/`. Les formats d'argent (`fmt.money`, `fmt.moneyCents`…) sont dans [lib/format](../lib.md#formats-formatts).

## `signed-text.ts`

`signedText(value, format = fmt.money)` : texte d'un montant (ou d'une quantité) signé : « + » devant une entrée, « − » (le signe moins, pas un trait d'union) devant une sortie, toujours (« +12,00 € », « −3,50 € », « 0,00 € ») ; une sortie n'est jamais écrite comme une entrée. Imposé par eslint. Utilisé par la trésorerie et le stock.

`signedColor(value)` : couleur d'un montant signé : vert pour une entrée, orange pour une sortie (l'orange du retard garde son badge et son triangle), aucune pour zéro. Utilisé par `SignedAmount`, `SignedAmountCell`, les badges de liens et de prêts, les soldes négatifs (comptes, tuiles, badge de la navigation, accueil). Garde eslint : une couleur choisie à la main selon le signe d'une valeur (`c`, `color`, `valueColor`) est refusée.

## `SignedAmount.tsx`

- `SignedAmount` : montant signé sur une ligne, en monospace, vert avec « + » pour une entrée, orange avec « − » pour une sortie (`signedColor`, `signedText`). Props : `value`, `format` (défaut montant en euros ; une quantité avec son format), et les props de `Text`. Utilisé par la trésorerie, le stock, les achats, l'accueil. eslint interdit la couleur `red` / `green` choisie à la main sur un test `< 0`.
- `SignedAmountCell` : montant signé saisi en place dans un tableau (`EditableNumber` de `data-table`, « - » pour une sortie), vert ou orange selon le signe ; 0 refusé (« Le montant ne peut pas être nul. ») ; enregistre `{ direction: directionOf(amount), amount: |amount| }` (`directionOf` de `@ordo/shared` : entrée au-dessus de 0). Props : `value`, `label`, `onSave`. Utilisé par la trésorerie.

## `AmountTile.tsx`

- `AmountTile({ label, value, hint?, color?, details?, loading?, failed? })` : chiffre clé qui est un montant (`StatTile`, `fmt.money`) : orange sous zéro (`signedColor`), sinon la couleur donnée ; `details` sous l’indice ; `loading` : squelette ; `failed` : celui de `StatTile`. Utilisé par `TreasuryDashboard` (trésorerie) et `AccountingDashboard` (facturation).

## `MoneyTotals.tsx`

- `MoneyTotalPart` (interface) — un total : `label?` (son nom, « Total HT »… ; aucun pour les entrées et sorties), `text` (le montant écrit).
- `MoneyTotals({ parts })` — totaux d’argent sur une ligne, séparés par « · » : chaque montant en monospace (ses chiffres alignés), après son nom. Le total d’argent d’un groupe d’un tableau, au bout à droite de son en-tête (`groupSummary` de `DataTable`). Utilisé par `money-totals.ts`.

## `money-totals.ts`

Le total d’argent des groupes des tableaux, le même partout (voir [Tableau de données](data-table.md#regroupement)). Règle eslint associée (pas de `signedText` ni de `fmt.money…` écrits dans un `groupSummary`) ; sa limite : elle ne voit que l’attribut `groupSummary` lui-même, pas une fonction de résumé écrite ailleurs puis passée.

- `InOutTotals` (interface) — `incoming`, `outgoing` (entrées et sorties, toutes deux positives).
- `inOutTotals(amounts)` — entrées et sorties de montants signés, à part, arrondies au centime. Utilisé par `inOutGroupSummary`, `forecastTotals` (`treasury`).
- `inOutSummary(totals)` — « +X · −Y » (`signedText`, `MoneyTotals`). Utilisé par `treasury` (mouvements et prévisionnel : mouvements liés compensés).
- `inOutGroupSummary(amount)` — résumé des groupes d’un tableau à un montant signé : leurs entrées et sorties. Utilisé par `treasury` (répartition d’un mouvement, opérations d’un relevé importé).
- `moneyGroupSummary(view, ids)` — résumé des groupes d’un tableau à plusieurs colonnes de montants : la somme de chaque colonne affichée (`view.shown` : une colonne masquée, par défaut ou par l’utilisateur, n’y est pas), nommée par son libellé et écrite comme le pied l’écrit (`columnTotal` : ses valeurs de total, un total par devise) ; une colonne `noTotal` ou inconnue est laissée de côté, de même une colonne sans montant à additionner dans le groupe (« — », `NO_TOTAL`) ; aucune : pas de résumé (`null`). Utilisé par `treasury` (budgets, prêts), `accounting` (documents, factures à relancer, factures récurrentes), `stock` (inventaire), `shopping` (listes).

Tests : `apps/web/test/money-totals.test.ts`.

Voir [Règles : trésorerie](../../business-rules/finances/treasury.md).

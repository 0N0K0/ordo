# Montants signés

Affichage et saisie d'un montant signé (mouvement d'argent ou de stock) : entrée en vert avec « + », sortie en rouge. Source : `apps/web/src/components/money/`. Les formats d'argent (`fmt.money`, `fmt.moneyCents`…) sont dans [lib/format](../lib.md#formats-formatts).

## `signed-text.ts`

`signedText(value, format = fmt.money)` : texte d'un montant (ou d'une quantité) signé : « + » devant une entrée, « − » (le signe moins, pas un trait d'union) devant une sortie, toujours (« +12,00 € », « −3,50 € », « 0,00 € ») ; une sortie n'est jamais écrite comme une entrée. Imposé par eslint. Utilisé par la trésorerie et le stock.

`signedColor(value)` : couleur d'un montant signé : vert pour une entrée, orange pour une sortie (l'orange du retard garde son badge et son triangle), aucune pour zéro. Utilisé par `SignedAmount`, `SignedAmountCell`, les badges de liens et de prêts, les soldes négatifs (comptes, tuiles, badge de la navigation, accueil). Garde eslint : une couleur choisie à la main selon le signe d'une valeur (`c`, `color`, `valueColor`) est refusée.

## `SignedAmount.tsx`

- `SignedAmount` : montant signé sur une ligne, en monospace, vert avec « + » pour une entrée, orange avec « − » pour une sortie (`signedColor`, `signedText`). Props : `value`, `format` (défaut montant en euros ; une quantité avec son format), et les props de `Text`. Utilisé par la trésorerie, le stock, les achats, l'accueil. eslint interdit la couleur `red` / `green` choisie à la main sur un test `< 0`.
- `SignedAmountCell` : montant signé saisi en place dans un tableau (`EditableNumber` de `data-table`, au centime : `MONEY_DECIMALS`, « - » pour une sortie), vert ou orange selon le signe ; 0 refusé (« Le montant ne peut pas être nul. ») ; enregistre `{ direction: directionOf(amount), amount: |amount| }` (`directionOf` de `@ordo/shared` : entrée au-dessus de 0). Props : `value`, `label`, `onSave`. Utilisé par la trésorerie.

## `AmountTile.tsx`

- `AmountTile({ label, value, hint?, color?, details?, loading?, failed? })` : chiffre clé qui est un montant (`StatTile`, `fmt.money`) : orange sous zéro (`signedColor`), sinon la couleur donnée ; `details` sous l’indice ; `loading` : squelette ; `failed` : celui de `StatTile`. Utilisé par `TreasuryDashboard` (trésorerie) et `AccountingDashboard` (facturation).

## `money-totals.ts`

La « Somme » d’une colonne de montants signés dans les pieds d’un tableau et de ses groupes, entrées et sorties à part (`sumParts` de la colonne, voir [Tableau de données](data-table.md#pied-et-totaux)) ; les totaux d’un groupe ne vont jamais dans son en-tête (règle eslint : pas d’attribut `groupSummary` ; sa limite : elle ne voit que cet attribut de `DataTable`, pas un total écrit autrement dans un en-tête, voir [Regroupement](data-table.md#regroupement)).

- `InOutTotals` (interface) — `incoming`, `outgoing` (entrées et sorties, toutes deux positives).
- `inOutTotals(amounts)` — entrées et sorties de montants signés, à part, arrondies au centime. Utilisé par `inOutSum`, `forecastTotals` (`treasury`).
- `InOutNames` (interface) — `incoming`, `outgoing`, `net` : noms des trois parties dans les exports (« Entrées », « Sorties », « Solde » : `IN_OUT_NAMES` de `treasury`).
- `inOutParts(totals, names)` — « +X », « −Y » puis leur solde X − Y (`signedText`), les trois parties d’un total (`TotalPart`), l’une sous l’autre au pied (le solde marqué `net` : en gras sous un filet), leurs nombres signés (X, −Y, X − Y arrondi au centime ; jamais −0) et nommés pour les exports. Utilisé par `inOutSum` et `treasury` (mouvements et prévisionnel : mouvements liés compensés).
- `inOutSum(amount, names)` — `sumParts` d’une colonne à un montant signé par ligne : ses entrées, ses sorties et leur solde. Utilisé par `treasury` (répartition d’un mouvement).

Tests : `apps/web/test/money-totals.test.ts`.

Voir [Règles : trésorerie](../../business-rules/finances/treasury.md).

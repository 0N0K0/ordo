# Cartes de synthèse

Cartes condensées et leurs listes, sur l’accueil et partout où une synthèse se pose à côté d’un autre contenu (« Ma journée »). Source : `apps/web/src/components/cards/`.

## `SummaryCard.tsx`

- `SummaryCard({ title, icon, to?, linkLabel = 'Tout voir', loading?, failed?, note?, children })` : carte (titre, icône, lien vers la page complète, note sous le titre, squelette `ListSkeleton` ; `failed` : `ErrorAlert` « Chargement impossible. » à la place du contenu) ; dans une grille triable, affiche la poignée lue par `useGridHandle` (`components/dnd/grid-handle`). Utilisé par toutes les cartes de l’accueil (`WorkCards`, `LifeCards`, `FinanceCards`, `ChronoCard`, `MailCard`) et par `ExpiringLotsCard` (`features/stock`).
- `CardFigure({ label, value, color?, to? })` : petit chiffre d’une carte ; `to` : un lien vers la page qui liste ce qu’il compte (« Produits manquants » de `ShoppingCard`). Utilisé par `TasksCard`… (`WorkCards`, `LifeCards`, `FinanceCards`).

## `CardList.tsx` (+ `CardList.module.css`)

- `CARD_ROWS = 10` : lignes au plus dans une liste. Utilisé aussi par `TreasuryCard`.
- `CardList({ items, render, group? })` : premières lignes, éventuellement groupées (`groupBy`, titres `SubSection`), puis « + N autres ».
- `CardRow({ to, label, subtitle?, value?, emphasis? })` : ligne-lien d’une carte (style de `StatTile.module.css`, resserré par `CardList.module.css`, classe `row`, reprise par les lignes faites à la main de `LifeCards` et `WorkCards`).

Utilisés par `WorkCards`, `LifeCards`, `FinanceCards`, `MailCard` (accueil) et `ExpiringLotsCard` (stock).

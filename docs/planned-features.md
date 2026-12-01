# Fonctionnalités prévues

Ce que l’application doit pouvoir faire et ne fait pas encore. Pour chaque fonctionnalité : le besoin, ce qui existe déjà, et ce qu’il faut changer. Une fonctionnalité réalisée quitte cette page : sa règle va dans la page de son domaine.

## Agenda : plusieurs séances d’un évènement le même jour

### Besoin

Un évènement répété chaque semaine peut avoir plusieurs séances le même jour, chacune à ses heures. Exemple : un cours le lundi de 10:00 à 11:00 et de 14:00 à 15:00.

- Chaque séance est une occurrence à part entière : on l’annule, la supprime, la commente, la chronomètre et coche sa liste seule.
- Les horaires d’un même jour ne se chevauchent pas.
- Les routines ne sont pas concernées. Un jour peut déjà être dans plusieurs de leurs moments, et leurs plages peuvent se chevaucher : ce sont des fenêtres pour faire la chose, pas du temps bloqué.

### Ce qui existe

Un évènement répété chaque semaine sur plusieurs jours peut avoir des heures par jour : une liste d’horaires, chacun avec ses jours. Un même jour n’est que dans un seul horaire (« Un jour est choisi deux fois. »), parce qu’une occurrence d’évènement est repérée par son jour. Voir [Règles de l’agenda](business-rules/activities/calendar.md).

### Pourquoi c’est un gros changement

Le jour seul ne dit plus de quelle séance il s’agit. Tout ce qui est rangé par jour d’occurrence doit aussi dire quel horaire :

| Table                             | Rangée aujourd’hui par                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| `CalendarEventException`          | `@@unique([eventId, date])` : supprimée, annulée ou modifiée, motif, heures propres     |
| `Comment`                         | `occurrenceDate`                                                                        |
| `TimeEntryEvent`                  | `occurrenceDate`                                                                        |
| `Checklist`                       | `@@unique([eventId, occurrenceDate])`                                                   |
| `CalendarEventRoutine`            | `@@unique([eventId, routineId, date])`                                                  |
| `Countdown`                       | `occurrenceDate`                                                                        |
| `CalendarEvent.postponedFromDate` | occurrence reportée                                                                     |

### Ce qu’il faut changer

1. **Un repère stable par horaire** : un identifiant, pas sa position dans la liste. Sinon, retirer un horaire ferait glisser les commentaires et les temps d’une séance sur une autre.
2. **Ce repère aux sept endroits ci-dessus** : une colonne chacun et les contraintes d’unicité changées. La migration garde toutes les lignes existantes, rattachées au premier horaire. Elle est compatible PostgreSQL 9.6 et lancée à la main après une requête de contrôle.
3. **Le repère partout où circule un jour d’occurrence** : service des évènements, GraphQL et web. Cela couvre :
   - les arguments des mutations : annuler, reporter, supprimer, commenter, chronométrer, cocher ;
   - les clés de l’agenda, le panneau, « Ma journée », les rappels et les alarmes.
4. **Les portées** : quand une série se décale (« Toutes », « Celle-ci et les suivantes »), ce qui est rangé par jour est déplacé jour par jour (`remapOccurrenceRows`). Il faudra le faire de jour + horaire à jour + horaire.
5. **La confirmation de perte** : retirer un horaire fait disparaître ses séances, avec leurs commentaires et leurs temps. La confirmation compte par séance.
6. **Les exceptions** :
   - une exception d’un jour peut viser une seule séance (« Le 7 déc., 14:00 : annulée ») ;
   - une exception sur une période couvre toutes les séances de ces jours.
7. **L’iCalendar** : il y a déjà une entrée par horaire. Le `RECURRENCE-ID` d’une séance modifiée la vise par sa date et son heure.

Les données réelles (commentaires, temps) passent par la migration : c’est là qu’est le risque.

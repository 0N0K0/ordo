// Guards of the shared bricks for the code that is not the web app (packages/shared, apps/api): each pattern below
// has a brick in @ordo/shared or in the API; the message names it. The web has its own list (apps/web/eslint.config.js).

/** Sizes of the texts: one maximum per kind of text, from @ordo/shared; for the shared code, the API and the web. */
export const TEXT_SIZE_RULES = [
  {
    // « Rapport (copie) »: a copy keeps the label of its original.
    selector: "Literal[value=/\\(copie\\)/], TemplateElement[value.raw=/\\(copie\\)/]",
    message: '« Dupliquer » garde le libellé de l’original, sans « (copie) ».',
  },
  {
    // z.string().max(300), z.string().trim().min(1).max(60): a length written by hand.
    selector:
      "CallExpression[callee.property.name='max'][arguments.0.type='Literal']:matches([callee.object.callee.object.name='z'][callee.object.callee.property.name='string'], [callee.object.callee.object.callee.object.name='z'][callee.object.callee.object.callee.property.name='string'], [callee.object.callee.object.callee.object.callee.object.name='z'][callee.object.callee.object.callee.object.callee.property.name='string'], [callee.object.callee.object.callee.object.callee.object.callee.object.name='z'][callee.object.callee.object.callee.object.callee.object.callee.property.name='string'])",
    message:
      'Utiliser requiredText / optionalText / shortTextSchema (250), legalTextSchema / optionalLegalText (mentions légales, 500), plainTextSchema / optionalPlainText (4 000) ou markdownSchema / markdownTextSchema (65 536) (@ordo/shared) ; un champ à format nomme sa constante.',
  },
  {
    selector: "CallExpression[callee.name='optionalText'][arguments.0.type='Literal']",
    message: 'Utiliser optionalText() (250) ; seul un champ à format passe sa constante nommée.',
  },
  {
    selector: "CallExpression[callee.name='optionalText'][arguments.0.name='LEGAL_TEXT_MAX']",
    message: 'Utiliser optionalLegalText() / legalTextSchema (@ordo/shared) : une mention légale, 500 caractères.',
  },
  {
    selector: "Literal[value=/^[0-9][0-9 ]* caractères maximum\\.$/], Literal[value='Texte trop long.']",
    message: 'Utiliser TEXT_TOO_LONG / LEGAL_TEXT_TOO_LONG / PLAIN_TEXT_TOO_LONG / MARKDOWN_TOO_LONG ou les schémas de texte (@ordo/shared) : un message par taille.',
  },
  {
    // <TextInput maxLength={250} />
    selector: "JSXAttribute[name.name='maxLength']:matches([value.type='Literal'], [value.expression.type='Literal'])",
    message: 'Utiliser TEXT_MAX, LEGAL_TEXT_MAX, PLAIN_TEXT_MAX ou MARKDOWN_MAX (@ordo/shared) pour maxLength.',
  },
];

/** Patterns of @ordo/shared, for the shared code and the API. */
/** Inheritance of the sub-tasks and sub-routines: for the shared code, the API and the web. */
export const INHERITANCE_RULES = [
  {
    // task.inheritedFields.includes('ASSIGNEES'): the list alone, without its parent.
    selector: "CallExpression[callee.property.name='includes'][callee.object.property.name='inheritedFields']",
    message:
      'Utiliser marksInherited(item, field), inheritsField(item, field, byId), effectiveTask ou effectiveRoutine (@ordo/shared) : un champ n’est hérité qu’avec un parent, et sa valeur se lit sur l’élément effectif.',
  },
];

/** Days and times read in Paris, whatever the zone of the browser or of the server: for the shared code, the API and the web. */
export const PARIS_TIME_RULES = [
  {
    // The parts of a Date, and a Date built from parts or read without zone, are those of the zone of the machine.
    selector:
      "CallExpression[callee.property.name=/^(get|set)(FullYear|Month|Date|Day|Hours|Minutes|Seconds)$/], CallExpression[callee.property.name=/^(getTimezoneOffset|toDateString|toTimeString)$/], NewExpression[callee.name='Date'][arguments.length>1], CallExpression[callee.name='dayjs'][arguments.length=0]",
    message:
      'Lire un jour ou une heure à l’heure de Paris : dayIn / timeIn / parisParts / parisInstant (@ordo/shared ; dans le web parisDay / parisToday / parisParts / parisInstant de lib/dates), dateStyle / fmt.* ; jamais les parties d’une Date dans le fuseau de la machine.',
  },
  {
    // A date and a time without zone (« 2026-03-29T02:30 », `${day}T${time}`) are read in the zone of the machine.
    selector: [
      "Literal[value=/T\\d\\d:\\d\\d(:\\d\\d(\\.\\d+)?)?$/]",
      "TemplateLiteral:not(:has(> TemplateElement[tail=true][value.raw=/(Z|[+-]\\d\\d:?\\d\\d)$/])) > TemplateElement[value.raw=/(^|[\\d-])T(\\d\\d:\\d\\d(:\\d\\d(\\.\\d+)?)?)?$/]",
      "BinaryExpression[operator='+'] > Literal.right[value=/^T\\d\\d:\\d\\d(:\\d\\d(\\.\\d+)?)?$/]",
      "BinaryExpression[operator='+']:not([right.value=/(Z|[+-]\\d\\d:?\\d\\d)$/]) Literal[value=/^T$/]",
    ]
      .flatMap((date) => [`NewExpression[callee.name='Date'] > ${date}`, `CallExpression[callee.object.name='Date'][callee.property.name='parse'] > ${date}`])
      .join(', '),
    message: 'Instant d’un jour et d’une heure de Paris : parisInstant(jour, heure) (@ordo/shared ; dans le web lib/dates) ; une date et une heure sans fuseau se lisent dans le fuseau de la machine.',
  },
  {
    // dayjs reads and shows a date in the zone of the machine.
    selector: "CallExpression[callee.name='dayjs'][arguments.length>0]",
    message: 'Lire ou montrer un jour ou une heure à l’heure de Paris : parisParts / parisInstant, fmt.* (web) ou dateStyle (@ordo/shared) ; dayjs lit et montre une date dans le fuseau de la machine.',
  },
  {
    // A format of a date without options shows it in the zone of the machine.
    selector: ":matches(NewExpression, CallExpression)[callee.object.name='Intl'][callee.property.name='DateTimeFormat'][arguments.length=0]",
    message: 'Utiliser dateStyle (@ordo/shared) ou fmt.* (web) : une date montrée à l’heure de Paris.',
  },
  {
    // The text of a Date (toString, String(date), `${date}`) is in the zone of the machine.
    selector: [
      "CallExpression[callee.property.name='toString'][arguments.length=0][callee.object.type='NewExpression'][callee.object.callee.name='Date']",
      "CallExpression[callee.property.name='toString'][arguments.length=0]:matches([callee.object.name=/^(date|day|instant|at|start|end|when|moment)$|[a-z](Date|Day|At|Instant|Moment)$/], [callee.object.property.name=/^(date|day|instant|at|start|end|when|moment)$|[a-z](Date|Day|At|Instant|Moment)$/])",
      "CallExpression[callee.name='String'] > NewExpression.arguments[callee.name='Date']",
      'TemplateLiteral > NewExpression.expressions[callee.name=\'Date\']',
    ].join(', '),
    message: 'Texte d’un instant : toISOString() pour le transmettre, dateStyle (@ordo/shared) ou fmt.* (web) pour le montrer à l’heure de Paris ; le texte d’une Date est dans le fuseau de la machine.',
  },
];

/** Repetitions: the pattern of a rule (its rhythm alone) comes from one brick. */
export const RECURRENCE_RULES = [
  {
    // { ...DEFAULT_RECURRENCE, exceptions: [{ date, kind }] }, { ...DEFAULT_RECURRENCE, pauses: […] }: an exception
    // written into a rule.
    selector:
      "ObjectExpression:has(> SpreadElement[argument.name='DEFAULT_RECURRENCE']) > :matches(Property[key.name=/^(changed|pauses)$/], Property[key.name='exceptions'][value.type='ArrayExpression'][value.elements.length>0], Property[key.name='exceptions'][value.type='CallExpression'][value.callee.name=/^(skippedExceptions|normalizedExceptions|ruleExceptions|exceptionsOfKind)$/])",
    message: 'Une règle ne porte jamais d’exception : son élément les garde à part, lue avec withExceptions(rule, exceptions) / storedRepetition (@ordo/shared).',
  },
  {
    // slots.every((slot, index) => ticked.has(index) || slot.optional): « faite » written by hand.
    selector: "CallExpression[callee.property.name='every'] LogicalExpression[operator='||'] > MemberExpression[property.name='optional']",
    message: 'Occurrence d’une routine faite : momentsDone(slots, ticked) (@ordo/shared), un moment possible aucun jour de l’occurrence ne compte pas.',
  },
  {
    // slots.filter((slot) => slot.possible !== false), slots.filter((slot) => slot.possible): the moments possible in an
    // occurrence picked by hand.
    selector:
      "BinaryExpression[operator=/^[!=]==$/][left.property.name='possible'][right.value=false], CallExpression[callee.property.name='filter'] > ArrowFunctionExpression > MemberExpression.body[property.name='possible']",
    message: 'Moments possibles dans une occurrence (ceux qui ont une coche) : possibleSlots(slots) (@ordo/shared).',
  },
  {
    // moment.onWeekdays.includes(weekday), range.onDays?.includes(place): the days chosen tested by hand (only a
    // call on the field itself is seen, not on a variable holding it).
    selector: "CallExpression[callee.property.name='includes'][callee.object.property.name=/^(onWeekdays|onDays)$/]",
    message:
      'Jours choisis d’un moment ou d’une plage horaire : chosenDayFalls / momentStartDays / rangeOn / rangeChosenDays (@ordo/shared) ; aucun jour choisi, chaque jour ; aucun des jours choisis dans l’occurrence, impossible dans celle-ci.',
  },
  {
    selector: "ObjectExpression:has(> SpreadElement):has(> Property[key.name='exceptions'][value.elements.length=0]):has(> Property[key.name='count'][value.raw='null'])",
    message: 'Motif d’une règle (sans fin, nombre de fois ni exceptions) : rulePattern(rule) (@ordo/shared).',
  },
  {
    // rule.exceptions.includes(day), item.recurrence.exceptions, rule.changed: a plain day, an old change of an alarm
    // and the kinds are read by one reader.
    selector:
      "MemberExpression[property.name=/^(exceptions|changed)$/]:matches([object.name=/(^r|R)ule$|(^r|R)ecurrence$/], [object.property.name=/(^r|R)ule$|(^r|R)ecurrence$/])",
    message:
      'Exceptions d’une règle : les lire par ruleExceptions / skippedDays / exceptionsOfKind / exceptionOn, les écrire par withException(s) / withSkippedDays / withoutException(s) / mappedExceptions (@ordo/shared) ; une date seule (ancienne règle) se lit « rien ».',
  },
  {
    // { ...rule, exceptions: [...] }: written by hand.
    selector:
      "ObjectExpression:has(> SpreadElement:matches([argument.name=/(^r|R)ule$|(^r|R)ecurrence$/], [argument.property.name=/(^r|R)ule$|(^r|R)ecurrence$/])) > Property[key.name=/^(exceptions|changed)$/]",
    message: 'Écrire les exceptions d’une règle par withException(s) / withSkippedDays / withoutException(s) / mappedExceptions (@ordo/shared) : une seule forme, toutes les sortes.',
  },
  {
    // storedRecurrence(alarm.recurrence), recurrenceSchema.safeParse(entry.recurrence): the rule of an item that keeps
    // its exceptions apart, read without them.
    selector: [
      "CallExpression[callee.name='storedRecurrence']",
      "CallExpression[callee.object.name='recurrenceSchema'][callee.property.name=/^(safeParse|parse)$/]",
    ]
      .flatMap((call) => [
        `${call} > MemberExpression[property.name='recurrence'][object.name=/^(alarm|entry|forecast|item|recurring|schedule)$/]`,
        `${call} > ChainExpression > MemberExpression[property.name='recurrence'][object.name=/^(alarm|entry|forecast|item|recurring|schedule)$/]`,
      ])
      .join(', '),
    message: 'Une alarme, une prévision ou une facture récurrente garde ses exceptions à part : lire sa répétition par storedRepetition(item.recurrence, item.exceptions), l’écrire par repetitionApart / ruleApart (@ordo/shared) ou repetitionData (API).',
  },
  {
    // takingPlaceDates(rule, start, from, to): the occurrences of a forecast with those an actual entry realizes.
    selector: "CallExpression[callee.name='takingPlaceDates']",
    message:
      'Occurrences attendues d’une prévision : forecastOccurrences(forecast, from, to) (@ordo/shared ; API : occurringForecast) : sans les annulées ni celles réalisées par un mouvement réel, chacune avec son montant modifié.',
  },
  {
    selector: "ObjectExpression:has(> Property[key.name='rule']):has(> Property[key.name='times']):has(> Property[key.name=/^(since|until|anchor)$/])",
    message: 'Un cas a un seul « Début » (start), sa fin dans sa règle : un cas de l’ancienne forme (période, anchor) se lit avec periodCase, se coupe avec caseFrom / caseUntil (@ordo/shared).',
  },
  {
    // plannedSlots([{ id: '', …, cases, exceptions: [] }]): cases out of any schedule read without their exceptions.
    selector: "CallExpression[callee.name='plannedSlots'] > ArrayExpression > ObjectExpression:has(> Property[key.name='cases'])",
    message: 'Des cas hors de tout créneau (les « Horaires » d’une tâche) se lisent avec leurs exceptions : hoursSlotsOn(hours, date), ownHoursSchedule(hours) (@ordo/shared).',
  },
];

/** Message of a value refused by a schema: one brick. */
export const ISSUE_RULES = [
  {
    selector: "MemberExpression[property.name='message'][object.type='MemberExpression'][object.property.value=0][object.object.property.name='issues']",
    message: 'Utiliser firstIssue(schema, valeur, repli?) ou issueMessage(erreur, repli?) (@ordo/shared) : le message du premier problème d’une valeur refusée.',
  },
];

/** Small computations written once in @ordo/shared: for the shared code, the API and the web. */
export const SMALL_BRICK_RULES = [
  // Colors written as #rrggbb: read and written at one place.
  {
    selector: "CallExpression[callee.name='parseInt'][arguments.1.value=16], CallExpression[callee.object.name='Number'][callee.property.name='parseInt'][arguments.1.value=16], CallExpression[callee.property.name='toString'][arguments.0.value=16]",
    message: 'Utiliser hexChannels(hex), channelsHex(channels), tint, shade ou grayscale (@ordo/shared, core/colors) : une couleur #rrggbb lue et écrite à un seul endroit.',
  },
  {
    // text.replace(/&/g, '&amp;')…: an HTML escape written by hand.
    selector: "CallExpression[callee.property.name='replace'][arguments.1.value='&amp;']",
    message: 'Utiliser escapeText(texte) (@ordo/shared) : le texte échappé pour du HTML.',
  },
  {
    // Math.round(value * 100) / 100: a rounding to 2 decimals written by hand.
    selector: "BinaryExpression[operator='/'][right.value=100][left.callee.object.name='Math'][left.callee.property.name='round']",
    message: 'Utiliser round2(valeur) (@ordo/shared) : arrondi à 2 décimales, ou fromCents(centimes) pour des centimes.',
  },
  {
    // Math.round(value * 1000) / 1000: a rounding to 3, 4 or 5 decimals written by hand.
    selector: "BinaryExpression[operator='/']:matches([right.value=1000], [right.value=10000], [right.value=100000])[left.callee.object.name='Math'][left.callee.property.name='round']",
    message: 'Utiliser roundNumber(valeur) (@ordo/shared) : arrondi aux 5 décimales des nombres qui ne sont pas entiers.',
  },
  {
    // toCents(quantity * unitPrice), round2(quantity * unitPrice): a product of two numbers rounded on floating numbers
    // (1 × 1,005 € gives 1,00 €); a percentage (× 100) aside.
    selector: ":matches(CallExpression[callee.name='toCents'], CallExpression[callee.name='round2']) > BinaryExpression.arguments[operator='*']:not([right.type='Literal'])",
    message: 'Utiliser productCents(a, b) (@ordo/shared), ou lineGross(quantité, prix unitaire) pour une ligne : le produit calculé exactement, au centime.',
  },
];

/** Words of the glossary (docs/glossary.md) in the texts of the app: for the shared code, the API and the web. */
export const GLOSSARY_RULES = [
  {
    selector: 'Literal[value=/[Dd]iagramme/], TemplateElement[value.raw=/[Dd]iagramme/], JSXText[value=/[Dd]iagramme/]',
    message: '« Graphique », pas « diagramme » (glossaire : DashboardChart).',
  },
  {
    selector: 'Literal[value=/[Mm]ails? programmés?/], TemplateElement[value.raw=/[Mm]ails? programmés?/], JSXText[value=/[Mm]ails? programmés?/]',
    message: '« Envoi programmé », pas « mail programmé » (glossaire : ScheduledMail).',
  },
  {
    selector: 'Literal[value=/[Pp]roduit ou service/], TemplateElement[value.raw=/[Pp]roduit ou service/], JSXText[value=/[Pp]roduit ou service/]',
    message: '« Article ou prestation », pas « produit ou service » (glossaire : type ITEM d’une ligne, CatalogItem).',
  },
  {
    // The reusable list of the économat is a « liste »; « fiche » is only the card of a person, a client or a company,
    // written once in the constants of packages/shared/src/people/cards.ts.
    selector:
      'Literal[value=/\\bfiches?\\b/i], TemplateElement[value.raw=/\\bfiches?\\b/i], JSXText[value=/\\bfiches?\\b/i]',
    message: '« Liste », pas « fiche » (glossaire : List) ; la fiche d’une personne, d’un client ou d’une société : CARD, OPEN_PERSON_CARD, COMPANY_CARD (@ordo/shared).',
  },
  {
    selector: 'Literal[value=/[Ll]istes? de courses/], TemplateElement[value.raw=/[Ll]istes? de courses/], JSXText[value=/[Ll]istes? de courses/]',
    message: '« Liste d’achats », pas « liste de courses » (glossaire : ShoppingList).',
  },
  {
    selector:
      'Literal[value=/ne peut pas être (rangée?|placée?) (sous|dans)|blocage circulaire|forment une boucle|créerait une boucle/], TemplateElement[value.raw=/ne peut pas être (rangée?|placée?) (sous|dans)|blocage circulaire|forment une boucle|créerait une boucle/]',
    message: 'Utiliser TREE_LOOP_MESSAGE (arbre) ou LINK_LOOP_MESSAGE (boucle de liens) (@ordo/shared) : un seul message chacun.',
  },
  {
    // The refusals of the drafts the screen shows too (a button disabled with its reason): written once, in
    // packages/shared/src/core/drafts.ts, for the API and the web.
    selector:
      "Literal[value=/^(Le parent est un brouillon :|Une tâche déjà issue GitHub ne repasse|Du temps passé y est enregistré|Liste d’achats (en brouillon :|déjà achetée)|Liste (en brouillon :|contenue dans une autre)|Émettez ou annulez d’abord|Prévision en brouillon : rendez-la active pour y rattacher|Brouillon : rendez-le actif pour y enregistrer)/], TemplateElement[value.raw=/^(Le parent est un brouillon :|Une tâche déjà issue GitHub ne repasse|Du temps passé y est enregistré|Liste d’achats (en brouillon :|déjà achetée)|Liste (en brouillon :|contenue dans une autre)|Émettez ou annulez d’abord|Prévision en brouillon : rendez-la active pour y rattacher|Brouillon : rendez-le actif pour y enregistrer)/]",
    message: 'Utiliser le message de packages/shared/src/core/drafts.ts (@ordo/shared) : le même pour l’API et l’écran.',
  },
];

export const SHARED_SYNTAX_RULES = [
  ...ISSUE_RULES,
  ...SMALL_BRICK_RULES,
  ...GLOSSARY_RULES,
  ...RECURRENCE_RULES,
  ...TEXT_SIZE_RULES,
  ...INHERITANCE_RULES,
  ...PARIS_TIME_RULES,
  // Dates, numbers and amounts: one format per role.
  {
    selector: "NewExpression[callee.object.name='Intl'][callee.property.name=/^(DateTimeFormat|NumberFormat|RelativeTimeFormat)$/][arguments.length>0]",
    message: 'Utiliser les formats partagés (@ordo/shared : formatMoney, formatNumber, printedDay, dateStyle) : un format par rôle.',
  },
  {
    selector: 'CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]',
    message: 'Utiliser les formats partagés (@ordo/shared : formatMoney, formatNumber, dateStyle) : un format par rôle.',
  },
  {
    selector: "ConditionalExpression[test.type='BinaryExpression'][test.operator=/^[<>]=?$/][test.right.value=0]:matches([consequent.value='IN'][alternate.value='OUT'], [consequent.value='OUT'][alternate.value='IN'])",
    message: 'Utiliser directionOf(amount) (@ordo/shared) : entrée au-dessus de 0, sortie sinon (0 compris).',
  },
  {
    selector: "CallExpression[callee.name='Number'] > CallExpression.arguments[callee.property.name='slice'][arguments.0.value=8]",
    message: 'Utiliser dayOfMonthOf(day) (@ordo/shared).',
  },
  // A period in words: one brick, its year (and month) said once.
  {
    selector: "TemplateLiteral[quasis.0.value.raw=/(^|\\s)[Dd]u $/][quasis.1.value.raw=/^ au /]:matches([expressions.0.callee.property.name=/^day/], [expressions.0.callee.name=/^day/])",
    message: 'Une période en mots : periodInWords(from, to) (@ordo/shared), « du 1 au 10 août 2026 ».',
  },
  // Same name: case and accents aside, as the search.
  {
    selector: 'BinaryExpression[operator=/^[!=]==$/][left.callee.property.name=/^(toLocaleLowerCase|toLowerCase)$/][right.callee.property.name=/^(toLocaleLowerCase|toLowerCase)$/]',
    message: 'Utiliser sameName(a, b) (@ordo/shared) : casse et accents ignorés, comme la recherche.',
  },
  {
    // One side folded, the other given as is (or folded beforehand): the same comparison, written once.
    selector:
      "BinaryExpression[operator=/^[!=]==$/][left.callee.property.name=/^(toLocaleLowerCase|toLowerCase)$/][right.type!='Literal']:not([right.callee.property.name=/^(toLocaleLowerCase|toLowerCase)$/]), BinaryExpression[operator=/^[!=]==$/][right.callee.property.name=/^(toLocaleLowerCase|toLowerCase)$/][left.type!='Literal']:not([left.callee.property.name=/^(toLocaleLowerCase|toLowerCase)$/])",
    message: 'Utiliser sameName(a, b) (@ordo/shared) : casse et accents ignorés des deux côtés, comme la recherche.',
  },
  {
    selector:
      "BinaryExpression[operator=/^[!=]==$/][left.type='CallExpression'][right.type='CallExpression']:matches([left.callee.name=/^(normalize|fold\\w*)$/], [left.callee.object.callee.name='normalize'])",
    message: 'Utiliser sameName(a, b) (@ordo/shared) : pas de repli de noms recopié.',
  },
  {
    // normalize(name.trim()): the key of a name (inner spaces too).
    selector: "CallExpression[callee.name='normalize'] > CallExpression.arguments[callee.property.name='trim']",
    message: 'Utiliser nameKey(name) / sameName(a, b) (@ordo/shared) : espaces, casse et accents ignorés, une seule règle.',
  },
  {
    selector: "CallExpression[callee.property.name='trim'][callee.object.callee.name='normalize']",
    message: 'Utiliser sameName(a, b) (@ordo/shared) : pas de repli de noms recopié.',
  },
  {
    selector: "CallExpression[callee.property.name='padStart'][arguments.0.value=2][arguments.1.value='0']",
    message: 'Utiliser twoDigits(value) (@ordo/shared).',
  },
  // Documents and keys.
  {
    selector: "Literal[value=/^\\(?[Bb]rouillon\\)?$/], TemplateElement[value.raw=/\\(brouillon\\)/]",
    message: 'Utiliser DRAFT_NAME, documentName(number) ou documentTitle(document) (@ordo/shared) : « Brouillon ».',
  },
  {
    selector: "TemplateLiteral:has(> MemberExpression[object.name='DOCUMENT_TYPE_LABELS']):has(> MemberExpression[property.name='number'])",
    message: 'Utiliser documentTitle(document) (@ordo/shared).',
  },
  {
    selector: "TemplateLiteral[quasis.length=3][quasis.0.value.raw=''][quasis.1.value.raw=/^[|:]$/][expressions.1.property.name=/([dD]ate|typeId)$/], TemplateLiteral[quasis.length=3][quasis.0.value.raw=''][quasis.1.value.raw=/^[|:]$/][expressions.1.left.property.name='typeId']",
    message: 'Utiliser occurrenceKey(id, date) ou foreignSlotKind(workspaceId, typeId) (@ordo/shared) : un seul format de clé.',
  },
  // Shared constants: one value.
  {
    selector: "Literal[value='Choisissez un moment à venir.']",
    message: 'Utiliser SCHEDULE_IN_PAST / canScheduleAt (@ordo/shared) : le même moment refusé dans le web et l’API.',
  },
  {
    selector: 'Literal[value=/^#868e96$/i]',
    message: 'Utiliser DEFAULT_LABEL_COLOR (@ordo/shared).',
  },
  {
    selector: "Literal[value='La fin doit suivre le début.']",
    message: 'Utiliser END_AFTER_START / endAfter (@ordo/shared).',
  },
  {
    selector: "Literal[value=86400000], BinaryExpression[operator='*'][right.value=1000]:has(Literal[value=24])",
    message: 'Utiliser DAY_MS (@ordo/shared).',
  },
  // A person's name: one schema, one maximum.
  {
    selector: "CallExpression[callee.name='requiredText'][arguments.0.name='PERSON_NAME_REQUIRED']",
    message: 'Utiliser personNameSchema (@ordo/shared) : un seul schéma pour tout nom de personne.',
  },
  // Files: the same messages and fallback name in the web and the API.
  {
    selector: 'Literal[value=/Mo maximum/], TemplateElement[value.raw=/Mo maximum/]',
    message: 'Utiliser fileTooLarge(nom) ou ICON_ERRORS (@ordo/shared) : le même message dans le web et l’API.',
  },
  {
    selector:
      "BinaryExpression[operator='*'][right.value=1024][left.operator='*'][left.right.value=1024][left.left.value=10], BinaryExpression[operator='*'][left.value=10][right.operator='*'][right.left.value=1024][right.right.value=1024]",
    message: 'Utiliser MAX_ATTACHMENT_BYTES (@ordo/shared) : 10 Mo au plus pour une pièce jointe, dans le web et l’API.',
  },
  {
    selector: 'Literal[value=/^(piece-jointe|fichier|sans-nom)$/], TemplateElement[value.raw=/^piece-jointe/]',
    message: 'Utiliser UNNAMED_FILE (@ordo/shared) : un seul nom de repli pour un fichier.',
  },
  // Documents, mail, handles, days: one constant or helper each.
  {
    selector:
      "LogicalExpression:has(> BinaryExpression[right.value='INVOICE']):has(> BinaryExpression[right.value='DEPOSIT_INVOICE']), ArrayExpression[elements.length=2][elements.0.value='INVOICE'][elements.1.value='DEPOSIT_INVOICE'], ArrayExpression[elements.length=4][elements.0.value='QUOTE'][elements.1.value='INVOICE']",
    message: 'Utiliser isInvoice(type), INVOICE_TYPES ou ACCOUNTING_DOCUMENT_TYPES (@ordo/shared).',
  },
  {
    // « Not a quote nor a credit note »: an invoice.
    selector: "LogicalExpression:has(> BinaryExpression[right.value='QUOTE']):has(> BinaryExpression[right.value='CREDIT_NOTE'])",
    message: 'Utiliser isInvoice(type) (@ordo/shared) : une facture ou une facture d’acompte.',
  },
  {
    selector: "TemplateLiteral:has(> TemplateElement[value.raw='|'])",
    message: 'Utiliser joinedKey(a, b, …) ou occurrenceKey(id, date) (@ordo/shared) : un seul format de clé.',
  },
  {
    selector: "TSUnionType:has(TSLiteralType > Literal[value='correspondent'])",
    message: 'Utiliser MailSortBy / MailSearchSortBy (@ordo/shared).',
  },
  {
    selector: 'Literal[value=39]',
    message: 'Utiliser HANDLE_MAX (@ordo/shared).',
  },
  {
    selector: "Literal[value='sv-SE']",
    message: 'Utiliser dayIn(instant, fuseau) (@ordo/shared) : le jour d’un instant dans un fuseau.',
  },
  {
    selector: "CallExpression[callee.property.name='toLocaleLowerCase'][arguments.0.value='fr']",
    message: 'Utiliser normalize (@ordo/shared) : casse et accents ignorés, comme sameName.',
  },
  // Plurals: one helper.
  {
    selector: 'Literal[value=/\\(s\\)/], TemplateElement[value.raw=/\\(s\\)/]',
    message: 'Pas de « (s) » : plural(count, mot) ou countOf(count, mot) (@ordo/shared).',
  },
  {
    selector: "ConditionalExpression[test.operator=/^(>|!==|!=)$/][test.right.value=1]:matches([consequent.value='s'], [consequent.value=/s$/][alternate.value=/[^s]$/])",
    message: 'Utiliser plural(count, mot) ou countOf(count, mot) (@ordo/shared).',
  },
  // Days, months and years of a date: one helper each.
  {
    selector: "CallExpression[callee.property.name='slice'][arguments.0.value=0][arguments.1.value=10][callee.object.callee.property.name='toISOString']",
    message: 'Utiliser formatDay(date) (@ordo/shared) : le jour d’une date à minuit UTC.',
  },
  {
    selector: "CallExpression[callee.property.name='slice'][arguments.length=2][arguments.0.value=0][arguments.1.value=10]:not([callee.object.callee.property.name='toISOString'])",
    message: 'Utiliser dayPart(value) (@ordo/shared) : le jour d’une date ISO telle qu’écrite.',
  },
  {
    selector: "CallExpression[callee.property.name='slice'][arguments.length=2][arguments.0.value=0][arguments.1.value=7]",
    message: 'Utiliser monthOfDay(day) ou monthOfDate(date) (@ordo/shared).',
  },
  {
    selector:
      "CallExpression[callee.property.name='slice'][arguments.0.value=0][arguments.1.value=4]:matches([callee.object.name=/(date|day|Date|Day|today|anchor|month|Month)$/], [callee.object.property.name=/(date|day|Date|Day|month|Month)$/])",
    message: 'Utiliser yearOfDay(day) (@ordo/shared).',
  },
  {
    selector: "CallExpression[callee.property.name='slice'][arguments.0.value=5][arguments.1.value=7]",
    message: 'Utiliser monthOfYear(day) (@ordo/shared).',
  },
  {
    selector: "CallExpression[callee.name='monthOfDay'] > CallExpression.arguments[callee.name='formatDay']",
    message: 'Utiliser monthOfDate(date) (@ordo/shared).',
  },
  {
    selector: "NewExpression[callee.name='Date'] TemplateElement[value.raw=/^T00:00/]",
    message: 'Utiliser parseDay(day) (@ordo/shared).',
  },
  {
    selector: "ConditionalExpression[alternate.value=null]:matches([consequent.callee.name='parseDay'], [alternate.type='Literal'][consequent.callee.name='parseDay'])",
    message: 'Utiliser parseOptionalDay(day) (@ordo/shared).',
  },
  {
    selector: "ConditionalExpression[alternate.value=null][consequent.callee.name='formatDay']",
    message: 'Utiliser formatOptionalDay(date) (@ordo/shared).',
  },
  // Texts cut to a maximum: one helper.
  {
    // A text cut without telling: refused by its schema instead.
    selector:
      'CallExpression[callee.property.name=/^(slice|substring|substr)$/][callee.object.callee.property.name=/^trim(End|Start)?$/], CallExpression[callee.property.name=/^trim(End)?$/][callee.object.callee.property.name=/^(slice|substring|substr)$/][callee.object.arguments.0.value=0]',
    message: 'Refuser un texte trop long par son schéma zod (parseInput dans l’API) au lieu de le couper sans prévenir, ou clipText(text, max) (@ordo/shared) pour un nom venu d’ailleurs.',
  },
  {
    selector:
      "CallExpression[callee.property.name='slice'][arguments.length=2][arguments.0.value=0][arguments.1.type=/^(Literal|Identifier)$/]:matches([callee.object.name=/^(label|name|title|text|description|subject)$/], [callee.object.property.name=/^(label|name|title|text|description|subject)$/])",
    message: 'Utiliser clipText(text, max) (@ordo/shared) : coupé proprement, sans espace au bout.',
  },
  // Collections.
  {
    selector:
      "CallExpression[callee.property.name='reduce'][arguments.length=2][arguments.1.value=0] > ArrowFunctionExpression.arguments:first-child[params.length=2] > BinaryExpression.body[operator='+']",
    message: 'Utiliser sumOf(items, valueOf) (@ordo/shared).',
  },
  {
    selector:
      "ArrayExpression[elements.length=3][elements.1.type!='SpreadElement'][elements.2.argument.arguments.0.type!='BinaryExpression'][elements.0.argument.callee.property.name='slice'][elements.0.argument.arguments.0.value=0][elements.2.argument.callee.property.name='slice'][elements.2.argument.arguments.length=1]",
    message: 'Utiliser movedTo(others, moved, index) (@ordo/shared).',
  },
  // Schemas: one source.
  {
    // for (let current = …; current; current = current.parentId ? byId.get(current.parentId) : undefined)
    selector: "ForStatement > AssignmentExpression.update:has(MemberExpression[property.name='parentId']), WhileStatement AssignmentExpression:has(> MemberExpression.right[property.name='parentId'])",
    message: 'Utiliser lineageOf(byId, id) / ancestorsOf(byId, id) / pathOf (@ordo/shared) : les parents, cycles arrêtés.',
  },
  {
    selector: "CallExpression[callee.property.name='join'][arguments.0.value=' › ']",
    message: 'Utiliser pathOf(byId, id, label) ou LEVEL (@ordo/shared) : un seul chemin « Maison › Cuisine ».',
  },
  {
    selector: "ObjectExpression[properties.length=2]:has(> Property[key.name='label'][value.name='labelTextSchema']):has(> Property[key.name='color'][value.name='colorSchema'])",
    message: 'Utiliser labelFormSchema (@ordo/shared) : un libellé et une couleur.',
  },
];

/**
 * Plan references in the code: a comment, or a `description` / `message` string (GraphQL descriptions, guard messages),
 * that cites a decision letter, a lot, a round or a bare code of the plan instead of saying the behaviour.
 * Also read by `scripts/check-docs.mjs` for the pages of `docs/`.
 */
export const PLAN_REFERENCE =
  /\b[Dd][ée]cisions?\s+(?:[A-Z]{1,2}\d*|\d{1,2})\b|\bD\d{1,2}\b|\b[Ll]ots?\s+\d{1,2}[a-d]?\b|\b[Rr]ounds?\s+\d{1,2}\b|\(\s*(?:[A-G][A-Z]|D\d{1,2})(?:\s*[,;]\s*(?:[A-G][A-Z]|D\d{1,2}))*\s*\)|\b(?:per|rules?|règles?)\s+(?:[A-G][A-Z]|D\d{1,2})\b|\bnotes\//;
const PLAN_REFERENCE_MESSAGE = 'Pas de référence aux décisions ni aux lots dans le code : décrire le comportement (les décisions sont dans docs/).';

/**
 * Text of a string given as is: a literal, or a template literal without expressions.
 * @param {import('estree').Node} node
 * @returns {string | undefined}
 */
function staticText(node) {
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked ?? undefined;
  return undefined;
}

/** Local plugin of Ordo, for the shared code, the API and the web: `ordo/no-plan-references`. */
export const ORDO_PLUGIN = {
  rules: {
    'no-plan-references': {
      meta: { type: 'suggestion', docs: { description: 'Comments and descriptions say the behaviour, never a decision, a lot or a round of the plan.' }, schema: [] },
      /**
       * Reports every comment, and every `description` / `message` string, matching the plan references.
       * @param {import('eslint').Rule.RuleContext} context
       */
      create(context) {
        const report = (node) => context.report({ loc: node.loc, message: PLAN_REFERENCE_MESSAGE });
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) if (PLAN_REFERENCE.test(comment.value)) report(comment);
          },
          Property(node) {
            const key = node.key.type === 'Identifier' ? node.key.name : node.key.type === 'Literal' ? node.key.value : undefined;
            if (key !== 'description' && key !== 'message') return;
            const text = staticText(node.value);
            if (text !== undefined && PLAN_REFERENCE.test(text)) report(node.value);
          },
        };
      },
    },
  },
};

/** Config block turning `ordo/no-plan-references` on for the given files. */
export const planReferencesConfig = (files) => ({ files, plugins: { ordo: ORDO_PLUGIN }, rules: { 'ordo/no-plan-references': 'error' } });

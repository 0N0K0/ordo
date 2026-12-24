import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';
import { planReferencesConfig, SHARED_SYNTAX_RULES } from '../../packages/shared/eslint-rules.js';

// Patterns of the bricks of the API (services/core, graphql, routes/http).
const API_SYNTAX_RULES = [
  // The elements that count (not drafts): one condition.
  {
    selector: "Property[key.name='draft'] > Literal[value=false]",
    message: 'Laisser les brouillons de côté par NOT_DRAFT (services/core/drafts.ts), pas par draft: false.',
  },
  // A mutation that creates or changes an item gives it back as saved, never its id alone.
  {
    selector: "CallExpression[callee.property.name='mutationFields'] Property[key.name='resolve'] MemberExpression[object.type='AwaitExpression'][property.name='id']",
    message: 'Rendre l’élément enregistré (t.prismaField + reloaded, graphql/reload.ts), pas son identifiant.',
  },
  // A link between two items (a block, a relation of tasks) and the lists put in a checklist create no item of their own.
  {
    selector:
      "CallExpression[callee.property.name='mutationFields'] > ArrowFunctionExpression :matches(ArrowFunctionExpression > ObjectExpression, ArrowFunctionExpression > BlockStatement > ReturnStatement > ObjectExpression) > Property[key.name=/^(create(?!MailFolder$)|duplicate|import|update|rename(?!MailFolder$)|convert|save|copy|finalize|accept|record|reset(?!Password$)|attach|subscribe|move(?=(Task|Project|Routine)$)|add(?!(TaskBlock|TaskRelation|ListToChecklist)$))/] > CallExpression[callee.property.name=/^(id|idList|boolean|int|float|string)$/]",
    message: 'Rendre l’élément enregistré (t.prismaField + reloaded, graphql/reload.ts), pas son identifiant, true, un nombre ni un texte.',
  },
  // The stock of a product, all places together: one reading.
  {
    selector: "CallExpression[callee.property.name=/^(groupBy|aggregate)$/][callee.object.property.name='stockLot']",
    message: 'Utiliser quantitiesInStock(productIds) (services/shopping/stock-quantities) : le stock d’un produit, tous emplacements confondus, lu à un seul endroit.',
  },
  {
    selector: "Property[key.name='stockLots'] > ObjectExpression > Property[key.name='select'] > ObjectExpression > Property[key.name='quantity']",
    message: 'Utiliser quantitiesInStock(productIds) (services/shopping/stock-quantities) : le stock d’un produit, tous emplacements confondus, lu à un seul endroit.',
  },
  // The word of a person in « … introuvable. »: one list.
  {
    selector: "Literal[value=/^(Contributeur|Membre|Assigné)$/]",
    message: 'Utiliser PERSON_WORDS.contributor / .member / .assignee (services/people/members) : le mot d’une personne introuvable, d’après ce qu’elle est cherchée.',
  },
  // The links of the categories and of the people: written by the bricks of the rows of a table of links.
  {
    selector:
      "Property[key.name=/^(categories|invoiceCategories|creditNoteCategories|assignees|contributors|beneficiaries|beneficiaryRelations|members|relations)$/] > ObjectExpression > Property[key.name=/^(create|createMany|deleteMany|connect|set|disconnect)$/]",
    message: 'Utiliser linkRows / relinkRows / changedLinkRows(clé, …) (\'categoryId\', \'contributorId\', \'relationId\'…) (services/core/relations) : les liens d’une ligne écrits à un seul endroit.',
  },
  // Database locks: one list of keys.
  {
    selector: ':matches(TemplateElement[value.raw=/pg_advisory/], Literal[value=/pg_advisory/])',
    message: 'Utiliser lockUntilCommit(client, LOCKS.x, scope?) (services/core/locks) : les clés des verrous à un seul endroit.',
  },
  // A module loaded on the fly hides an import cycle: the shared part goes to a module both sides import.
  {
    selector: 'ImportExpression',
    message: 'Pas d’import dynamique : déplacer ce qui est partagé dans un module importé des deux côtés (ex. services/routines/routine-occurrences).',
  },
  // A value loaded once per GraphQL request.
  {
    selector: "NewExpression[callee.name='WeakMap'][typeArguments.params.0.typeName.name='Context']",
    message: 'Utiliser perRequest(load) (graphql/batch) : une valeur chargée une fois par requête, ou batchedBy(load) pour les lignes d’une requête.',
  },
  // Trees of tasks and routines.
  {
    selector: "CallExpression[callee.name='cascadeArchive'][arguments.0.value=/^(task|routine)$/]",
    message: 'Utiliser archiveTree(model, id, archived, « X ») (services/core/archive) : sous-éléments et parents archivés trouvés au même endroit.',
  },
  // Trees of a label and a color.
  {
    selector: "Property[key.name='moveInput'] > ArrowFunctionExpression > ObjectExpression:has(Property[key.name='color']):has(Property[key.name='parentId'])",
    message: 'Utiliser colorTreeMoveInput, ou colorTreeHooks(schema) (services/core/trees) : un élément d’arbre à libellé et couleur déplacé.',
  },
  {
    selector: "CallExpression[callee.property.name='some'][callee.object.callee.name='ancestorsOf']",
    message: 'Utiliser topmostIds(model, ids) (services/core/trees) : les éléments du haut d’une sélection.',
  },
  {
    selector: "CallExpression[callee.property.name='at'][callee.object.callee.name='lineageOf']",
    message: 'Utiliser loadProjectRootOf() (services/projects/project-tree) : le projet racine, pour lier dans une même arborescence.',
  },
  {
    // new Set(a).size !== new Set(b).size || …: two lists of ids compared by hand.
    selector: "BinaryExpression[operator=/^[!=]==$/][left.property.name='size'][right.property.name='size']",
    message: 'Utiliser idsChanged(avant, après) (services/core/relations) : deux listes d’ids comparées, dans n’importe quel ordre.',
  },
  {
    selector: "CallExpression[callee.name='movedTo']",
    message: 'Utiliser moveBefore (ordre global), moveInList ou saveSiblingOrder (services/core/ordering).',
  },
  {
    // a < b ? { aId: a, bId: b } : { aId: b, bId: a }: a symmetric link stored once.
    selector: "ConditionalExpression[test.operator='<'][consequent.type=/^(ObjectExpression|ArrayExpression)$/][alternate.type=/^(ObjectExpression|ArrayExpression)$/]",
    message: 'Utiliser orderedPair(a, b) (services/core/relations) : la paire d’un lien symétrique.',
  },
  {
    // An uploaded file stored without the checks (empty, 10 MB): with the client, a transaction or a nested write.
    selector:
      "CallExpression[callee.object.property.name='attachment'][callee.property.name=/^(create|createMany|upsert)$/], Property[key.name=/^attachments?$/] > ObjectExpression > Property[key.name=/^(create|createMany)$/]",
    message: 'Utiliser storeAttachment(file, owner) (services/core/attachments) : fichier vide refusé, 10 Mo au plus.',
  },
  {
    // A stored file deleted by hand: a missing one throws, a leftover fails the change it follows.
    selector: "CallExpression[callee.object.property.name='attachment'][callee.property.name=/^(delete|deleteMany)$/]",
    message: 'Utiliser deleteAttachment(id, leftover ?) (services/core/attachments) : un fichier déjà parti n’est pas une erreur, un reste n’échoue jamais le changement.',
  },
  {
    // « Ce projet est archivé. », « Cette tâche est archivée. »: one message everywhere.
    selector: 'Literal[value=/est archivée?/], TemplateElement[value.raw=/est archivée?/]',
    message:
      'Utiliser assertNotArchived(kind, id, { keep, field }) ou ARCHIVED_MESSAGE (services/core/archive) : un seul message, sous le champ ; refuseForeignArchived(record, quoi) pour un élément d’un autre espace (FOREIGN_ARCHIVED_MESSAGES).',
  },
  {
    // const x = await prisma.y.findUnique(…); if (!x) throw notFound(…) (or the error of a field).
    selector:
      "VariableDeclaration:has(AwaitExpression > CallExpression[callee.property.name=/^find(Unique|First)$/]) + IfStatement[test.operator='!'][test.argument.type='Identifier']:matches([consequent.argument.callee.name=/^(notFound|fieldError)$/], [consequent.body.0.argument.callee.name=/^(notFound|fieldError)$/])",
    message: 'Utiliser orNotFound(prisma.x.findUnique(…), « Élément », champ ?) (graphql/errors) : « Élément introuvable. », sous le champ quand il y en a un.',
  },
  {
    // orNotFound(prisma.x.findUnique({ where: { id } }), « X »): the whole record by its id.
    selector:
      "CallExpression[callee.name='orNotFound'][arguments.length=2] > CallExpression.arguments:first-child[callee.property.name='findUnique'] > ObjectExpression.arguments[properties.length=1] > Property[key.name='where'] > ObjectExpression.value[properties.length=1] > Property[key.name='id']",
    message: 'Utiliser findOrNotFound(prisma.x, id, « X ») (services/core/lookup).',
  },
  {
    // prisma.shoppingProduct.findMany({ where: { missing: true } }): the mark by hand alone, without the stock.
    selector: "Property[key.name='where'] > ObjectExpression > Property[key.name='missing'][value.value=true]",
    message: 'Utiliser isMissing(product) avec MISSING_SELECT (services/shopping/stock) : un produit suivi en stock manque selon son stock, pas selon sa marque à la main.',
  },
  {
    // const x = await orNotFound(…); return x;
    selector: "VariableDeclaration[declarations.0.init.argument.callee.name=/^(orNotFound|findOrNotFound)$/] + ReturnStatement[argument.type='Identifier']",
    message: 'Renvoyer directement orNotFound(…) / findOrNotFound(…), sans variable.',
  },
  {
    // assertExists(…) then assertNotArchived(…): two queries for one check.
    selector:
      "ExpressionStatement[expression.argument.callee.name='assertExists'] + ExpressionStatement[expression.argument.callee.name='assertNotArchived'], ExpressionStatement[expression.argument.callee.name='orNotFound']:has(Property[key.name='select'] > ObjectExpression[properties.length=1] > Property[key.name='id']) + ExpressionStatement[expression.argument.callee.name='assertNotArchived']",
    message: 'Utiliser assertActive(prisma.x, id, « X », { keep, field, missingField }) (services/core/archive) : existe et non archivé, en une requête.',
  },
  {
    selector: "ExpressionStatement[expression.argument.callee.name='assertAllExist'] + ExpressionStatement[expression.argument.callee.name='assertNoneArchived']",
    message: 'Utiliser activeIds(prisma.x, ids, « X », { keep, field }) (services/core/archive) : existent et non archivés, en une requête.',
  },
  {
    // if (x.archivedAt) throw …: on a record already loaded.
    selector: "IfStatement[test.type='MemberExpression'][test.property.name='archivedAt']:matches([consequent.type='ThrowStatement'], [consequent.body.0.type='ThrowStatement'])",
    message: 'Utiliser refuseArchived(record, field ?) (services/core/archive) : « Élément archivé… », sous le champ quand il y en a un.',
  },
  {
    // The same test written otherwise: optional chaining, after another condition.
    selector:
      "IfStatement:matches([test.type='ChainExpression'][test.expression.property.name='archivedAt'], [test.operator='&&'][test.right.type='MemberExpression'][test.right.property.name='archivedAt']):matches([consequent.type='ThrowStatement'], [consequent.body.0.type='ThrowStatement'])",
    message: 'Utiliser refuseArchived(record, field ?) (services/core/archive) : « Élément archivé… », sous le champ quand il y en a un.',
  },
  {
    selector: "CallExpression[callee.name=/^(fieldError|clientError)$/] > Identifier.arguments[name='ARCHIVED_MESSAGE']",
    message: 'Utiliser archivedError(field ?), refuseArchived ou assertNotArchived (services/core/archive) : le même refus partout.',
  },
  {
    // if (await prisma.x.count({ where: { …, parent: { archivedAt: { not: null } } } })) throw archivedError(): elements locked by their archived parent.
    selector:
      "IfStatement:has(CallExpression[callee.property.name='count'] Property[key.name='archivedAt'] > ObjectExpression > Property[key.name='not']):matches([consequent.argument.callee.name='archivedError'], [consequent.body.0.argument.callee.name='archivedError'])",
    message: 'Utiliser assertParentsActive(prisma.x, ids, « parent », { keep, field }) (services/core/archive) : éléments en lecture seule par leur parent archivé.',
  },
  {
    // const x = id ? await prisma.y.findUnique(…) : null; if (id && !x) throw notFound(…).
    selector:
      "IfStatement[test.operator='&&'][test.right.operator='!'][test.right.argument.type='Identifier']:matches([consequent.argument.callee.name=/^(notFound|fieldError)$/], [consequent.body.0.argument.callee.name=/^(notFound|fieldError)$/])",
    message: 'Utiliser orNotFound(prisma.x.findUnique(…), « Élément ») dans la branche qui cherche (graphql/errors) : « Élément introuvable. ».',
  },
  {
    // const x = await findX(id); await assertNotArchived(kind, id): the record already tells it.
    selector:
      "VariableDeclaration[declarations.0.init.argument.callee.name=/^(find[A-Z]\\w*|orNotFound|findOrNotFound)$/] + ExpressionStatement[expression.argument.callee.name='assertNotArchived'][expression.argument.arguments.1.type='Identifier']",
    message: 'Utiliser refuseArchived(record) (services/core/archive) sur l’élément déjà chargé.',
  },
  {
    selector: "IfStatement[test.type='BinaryExpression'][test.operator='==='][test.left.type='BinaryExpression'][test.left.left.property.name='archivedAt'] > ReturnStatement",
    message: 'Utiliser isArchivedAs(record, archived) (services/core/archive).',
  },
  {
    selector: "TSAsExpression > TSTypeReference.typeAnnotation[typeName.left.name='Prisma'][typeName.right.name=/^InputJson(Value|Object|Array)$/]",
    message: 'Utiliser toJson(value) (services/core/json) : le seul forçage de type des écritures JSON.',
  },
  {
    selector: "CallExpression[callee.name='clientError'][arguments.0.value='NOT_FOUND']",
    message: 'Utiliser notFound(« Élément ») ou orNotFound(requête, « Élément ») (graphql/errors) : « Élément introuvable. ».',
  },
  {
    // A manual order written by hand (position, then label).
    selector: "Property[key.name='position'][value.value='asc']",
    message: 'Utiliser BY_POSITION (position puis libellé), BY_POSITION_NAME (personnes) ou BY_POSITION_ONLY (services/core/ordering).',
  },
  {
    selector: "CallExpression[callee.property.name='toNumber'][arguments.length=0]",
    message: 'Utiliser fromDecimal(value) (services/core/decimal).',
  },
  {
    // (prisma as Record<string, unknown>)[model], (tx as any)[model]: the delegate of a model by its name.
    selector: 'MemberExpression[computed=true] > TSAsExpression.object[expression.name=/^(prisma|tx|client|db|transaction)$/]',
    message: 'Utiliser modelDelegate<D>(model, client) (services/core/delegate) : le seul forçage de type du délégué d’un modèle.',
  },
  {
    selector: "TSAsExpression[expression.type='TSAsExpression'][expression.typeAnnotation.type='TSUnknownKeyword'] > TSTypeReference.typeAnnotation[typeName.name='Record']",
    message: 'Utiliser modelDelegate<D>(model, client) (services/core/delegate).',
  },
  {
    selector: "Literal[value='private, max-age=31536000, immutable']",
    message: 'Utiliser IMMUTABLE_CACHE (routes/http).',
  },
  {
    selector: "UnaryExpression[operator='!'] > CallExpression.argument[callee.name='queryFlag'][arguments.0.property.name='download']",
    message: 'Utiliser shownInPlace(req, viewable) (routes/http).',
  },
  {
    selector: "Literal[value='Archived: hidden by default, read only.']",
    message: 'Utiliser ARCHIVED_DESCRIPTION (graphql/label-inputs).',
  },
  {
    selector: "Property[key.name=/^(location|travelBefore)$/] > LogicalExpression.value[operator='??'][left.object.name='input'][left.property.name=/^(location|travelBefore)$/]",
    message: 'Utiliser locatedInput(input) / locatedChanges(input) (graphql/located-fields).',
  },
  {
    selector: 'Literal[value=/^(Minutes to get|Travel time (to|back from) the event)/]',
    message: 'Utiliser TRAVEL_DESCRIPTIONS / travelInputFields (graphql/located-fields).',
  },
  // Files (services/core/attachments, pdf-report).
  {
    selector: "Literal[value='WEBP'], Literal[value='GIF89a']",
    message: 'Utiliser imageKind(buffer) / sniffImage(buffer) (services/core/attachments).',
  },
  {
    selector: "ConditionalExpression[test.right.value='LINK']:has(CallExpression[callee.name='attachmentUrl'])",
    message: 'Utiliser resourceUrl(resource) (services/core/attachments).',
  },
  {
    selector: "TSTypeReference[typeName.name='InstanceType'] TSTypeQuery[exprName.name='PDFDocument'], TSQualifiedName[left.name='PDFKit'][right.name='PDFDocument']",
    message: 'Utiliser PdfDoc (services/core/pdf-report).',
  },
  {
    selector: "VariableDeclarator[id.name='MARGIN'][init.name='REPORT_MARGIN'], VariableDeclarator[id.name='COLORS'][init.name='PDF_TEXT']",
    message: 'Utiliser REPORT_MARGIN / PDF_TEXT (services/core/pdf-report) directement.',
  },
  // Mail (services/mail/imap).
  {
    selector:
      "BinaryExpression[operator=/^[!=]==$/]:matches([right.value='INBOX'], [left.value='INBOX'], [right.name='INBOX'][left.callee.property.name=/^to(Upper|Lower)Case$/], [left.name='INBOX'][right.callee.property.name=/^to(Upper|Lower)Case$/]), BinaryExpression[operator=/^[!=]==$/][right.value='inbox'][left.callee.property.name='toLowerCase']",
    message: 'Utiliser isInbox(path) (services/mail/imap).',
  },
  {
    selector: "Literal[value='Réception']",
    message: 'Utiliser folderLabel(folder) (services/mail/imap).',
  },
  {
    selector: "Literal[value='\\\\Noselect']",
    message: 'Utiliser isSelectable(folder) / selectableFolders(folders) (services/mail/imap).',
  },
  // Validation (graphql/errors) and stored JSON.
  {
    selector:
      "CallExpression[callee.name='parseInput'][arguments.0.callee.object.name='z'][arguments.0.callee.property.name='object'][arguments.0.arguments.0.properties.length=1][arguments.1.type='ObjectExpression'][arguments.1.properties.length=1][arguments.1.properties.0.computed=false]",
    message: 'Utiliser parseField(champ, schéma, valeur) (graphql/errors).',
  },
  {
    selector: "TSAsExpression TSTypeReference[typeName.name=/^(CalendarLink|ItemLink)$/]",
    message: 'Utiliser readLinks(links) (services/core/links).',
  },
  {
    selector: "TSAsExpression[expression.type='TSAsExpression'][expression.expression.type='ArrayExpression']",
    message: 'Utiliser modelDelegate<D>(model, client) (services/core/delegate) sur des noms de modèles.',
  },
  {
    // const x = await findOrNotFound(…); refuseArchived(x);
    selector: "VariableDeclaration[declarations.0.init.argument.callee.name='findOrNotFound'] + ExpressionStatement[expression.callee.name='refuseArchived'][expression.arguments.length=1]",
    message: 'Utiliser findActive(prisma.x, id, « X ») (services/core/archive) : introuvable ou archivé, en une aide.',
  },
  {
    selector: "CallExpression[callee.object.property.name='companyProfile'][callee.property.name=/^find/]:has(Property[key.name=/^(invoiceCategories|creditNoteCategories)$/])",
    message: 'Utiliser invoiceCategories() (services/accounting/company).',
  },
  {
    selector: "CallExpression[callee.object.property.name='workspace'][callee.property.name=/^findUnique(OrThrow)?$/]:has(CallExpression[callee.name=/^currentWorkspace(Id)?$/])",
    message: 'Utiliser currentWorkspaceFields(select) (services/workspaces/current-workspace).',
  },
  {
    selector: "MemberExpression[object.callee.name='currentWorkspace'][property.name='id']",
    message: 'Utiliser currentWorkspaceId() (workspace-context).',
  },
  {
    selector: 'Literal[value=/^Ce moyen de paiement ne sert pas aux/]',
    message: 'Utiliser assertMethodFor(methodId, incoming) (services/treasury/treasury-settings).',
  },
  {
    selector: "Literal[value='Ce service n’appartient pas au client.']",
    message: 'Utiliser assertService(serviceId, clientId) (services/accounting/client-parties).',
  },
  {
    selector: "CallExpression[callee.name=/^(assertAllExist|activeIds|assertNoneArchived)$/] > Literal.arguments[value='Bénéficiaire']",
    message: 'Utiliser assertBeneficiaries({ contributorIds, relationIds }, { field, keep }) (services/core/beneficiaries).',
  },
  {
    selector: "LogicalExpression[operator='??'][left.callee.name='sniffImage']",
    message: 'Utiliser sniffedType(buffer) (services/core/attachments).',
  },
  {
    selector: "ObjectExpression:has(> Property[key.name='create'][value.name='LabelColorInput']):has(> Property[key.name='update'][value.name='LabelColorPatch'])",
    message: 'Omettre les entrées de labelMutations (LABEL_COLOR_INPUTS par défaut, graphql/label-inputs).',
  },
  {
    // await findOrNotFound(…); await prisma.x.delete(…): two queries for one deletion.
    selector:
      "ExpressionStatement[expression.argument.callee.name=/^(assertExists|findOrNotFound|orNotFound)$/] + ExpressionStatement[expression.argument.callee.property.name=/^(delete|deleteMany)$/]",
    message: 'Utiliser deleteOrNotFound(prisma.x.deleteMany({ where: { id } }), « X ») (services/core/lookup) : supprimé, ou « X introuvable. », en une requête.',
  },
  {
    // The saved record read again by hand for the answer of a mutation.
    selector:
      "CallExpression[callee.property.name='findUniqueOrThrow'] > ObjectExpression.arguments:has(> SpreadElement) > Property[key.name='where'] > ObjectExpression.value > Property[key.name='id'] > MemberExpression.value[object.type='AwaitExpression']",
    message: 'Utiliser reloaded(prisma.x, query, saving) (graphql/reload).',
  },
  {
    // prisma.x.findUniqueOrThrow({ ...query, where: { id } }) after the saving: the record read again by hand.
    selector:
      "CallExpression[callee.property.name='findUniqueOrThrow'] > ObjectExpression.arguments:has(> SpreadElement) > Property[key.name='where'] > ObjectExpression.value > Property[key.name='id'][value.type='Identifier']",
    message: 'Utiliser reloaded(prisma.x, query, saving) (graphql/reload).',
  },
  {
    // prisma.x.findMany({ ...query, where: { id: { in: ids } } }): records read again by their ids, in no order.
    selector:
      "CallExpression[callee.property.name='findMany'] > ObjectExpression.arguments:has(> SpreadElement):not(:has(> Property[key.name='orderBy'])) > Property[key.name='where'] > ObjectExpression.value > Property[key.name='id'] > ObjectExpression.value > Property[key.name='in']",
    message: 'Utiliser reloadedAll(prisma.x, query, saving) (graphql/reload) : les éléments dans l’ordre donné.',
  },
  {
    selector: "CallExpression[callee.name='fieldError'] > Literal.arguments:nth-child(2)[value=/introuvable\\.$/]",
    message: 'Utiliser notFound(« X », champ) (graphql/errors) : « X introuvable. » sous le champ.',
  },
  {
    // await assertNotArchived(kind, record.id): the record is already loaded (a value kept by `keep` apart).
    selector: "CallExpression[callee.name='assertNotArchived'][arguments.length=2] > MemberExpression.arguments:nth-child(2)[property.name='id'][object.type='Identifier']",
    message: 'Utiliser refuseArchived(record, field ?) (services/core/archive) sur l’élément déjà chargé.',
  },
  {
    selector: "CallExpression[callee.property.name='enumType'] > ObjectExpression.arguments > Property[key.name='values'] > :matches(ArrayExpression, TSAsExpression[expression.type='ArrayExpression'])",
    message: 'Exporter la liste du partagé (@ordo/shared, XXX_KINDS…) et l’utiliser dans values : une seule liste des valeurs.',
  },
  {
    selector: 'TSAsExpression > TSNeverKeyword.typeAnnotation',
    message: 'Utiliser unchecked(value) (graphql/unchecked) : le seul forçage de type d’une entrée GraphQL vers un service.',
  },
  {
    // { where: { id }, data: { position } }: the write of a row's position.
    selector: "ObjectExpression:has(> Property[key.name='where'][value.properties.length=1][value.properties.0.key.name='id']):has(> Property[key.name='data'][value.properties.length=1][value.properties.0.key.name='position'])",
    message: 'Utiliser atPosition(id, position) (services/core/ordering).',
  },
  {
    // { where: { id: { in: ids } }, data: { archivedAt } }: the archive of rows on their own.
    selector: "ObjectExpression:has(> Property[key.name='where'][value.properties.length=1][value.properties.0.key.name='id'][value.properties.0.value.properties.length=1][value.properties.0.value.properties.0.key.name='in']):has(> Property[key.name='data'][value.properties.0.key.name='archivedAt'])",
    message: 'Utiliser archivedRows(ids, archivedAt) ou archivedOnTheirOwn(ids, archivedAt) (services/core/archive).',
  },
];

// Patterns of the fixtures' helpers (prisma/fixtures/factories).
const FIXTURE_SYNTAX_RULES = [
  {
    selector: "NewExpression[callee.name='Date'] > TemplateLiteral.arguments:has(CallExpression[callee.name='twoDigits'])",
    message: 'Utiliser localAt(day, hour, minute) (fixtures/factories).',
  },
  {
    selector: "ArrowFunctionExpression[params.length=1] > ObjectExpression.body:has(> SpreadElement[argument.name='DEFAULT_RECURRENCE'])",
    message: 'Utiliser rule(changes) (fixtures/factories).',
  },
  {
    selector: "VariableDeclarator[id.name='day'] > ArrowFunctionExpression.init[body.callee.name='addDays']",
    message: 'Utiliser relativeDay(today) (fixtures/factories).',
  },
  {
    selector: "MemberExpression[object.name='Intl'][property.name='DateTimeFormat'] ~ Identifier[name='resolvedOptions'], CallExpression[callee.property.name='resolvedOptions']",
    message: 'Utiliser TIME_ZONE (fixtures/factories).',
  },
  {
    selector: 'VariableDeclarator[id.name=/^(chart|createEntry|pdf)$/] > ArrowFunctionExpression.init',
    message: 'Utiliser chart / createEntry (fixtures/factories) ou pdfFile (fixtures/mail).',
  },
  {
    selector: "ObjectExpression:has(> Property[key.name='libraryDocumentIds'][value.type='ArrayExpression'][value.elements.length=0]):has(> Property[key.name='linkedEntryIds'])",
    message: 'Utiliser ...EMPTY_ENTRY (fixtures/factories).',
  },
  {
    selector: "ObjectExpression:has(> Property[key.name='unitPrice'][value.value=null]):has(> Property[key.name='quantity'][value.value=null])",
    message: 'Utiliser ...EMPTY_ARTICLE (fixtures/factories).',
  },
  {
    selector: "CallExpression[callee.object.property.name='category'][callee.property.name=/^find(Many|First)$/]",
    message: 'Utiliser treasuryCategoryIds() ou demoCategory() (fixtures/factories).',
  },
  {
    // A row of the demo written by hand (through the client or `modelDelegate`) skips the checks of its service.
    selector:
      "CallExpression[callee.property.name=/^(create|createMany|createManyAndReturn|upsert)$/]:matches([callee.object.property.name=/^(calendarEvent|calendarEventException|routine|routineCheck|alarm|task|taskBlock|project|client|contributor|milestone|sprint|timeEntry|workSchedule|calendar|dashboard|dashboardChart|treasuryEntry|accountingDocument|documentReminder)$/], [callee.object.callee.name='modelDelegate'][callee.object.arguments.0.value=/^(calendarEvent|calendarEventException|routine|routineCheck|alarm|task|taskBlock|project|client|contributor|milestone|sprint|timeEntry|workSchedule|calendar|dashboard|dashboardChart|treasuryEntry|accountingDocument|documentReminder)$/])",
    message:
      'Passer par le service du domaine ou par une fabrique (fixtures/factories : projectFactory, taskFactory, timeEntryFactory, workScheduleFactory, calendarEventFactory, routineFactory, alarmFactory) : la donnée passe par ses contrôles.',
  },
];

// The demo data are written out, the same on every run: no generated text nor random values.
const NO_FAKER = { group: ['@faker-js/faker', '@faker-js/faker/**'], message: 'Données de démo écrites (fixtures/scenario*.ts) : ni texte généré, ni valeur au hasard.' };

// A test runs a query on the schema with the copy of graphql the schema is built with (`test/schema-graphql.ts`).
const SCHEMA_GRAPHQL = {
  name: 'graphql',
  importNames: ['execute', 'executeSync', 'graphql', 'graphqlSync', 'parse', 'subscribe'],
  message: 'Utiliser execute et parse de test/schema-graphql.ts : la copie de graphql du schéma (une autre copie le refuse).',
};

// The API never imports the code of the web (the web reads the API through GraphQL and HTTP only).
const NO_WEB_CODE = { group: ['**/apps/web/**', '**/web/src/**', '@ordo/web', '@ordo/web/**'], message: "L'API n'importe pas le code du web." };

// The services hold the business rules: they never depend on the layers that call them (GraphQL, HTTP routes,
// command line), errors apart (graphql/errors: the errors given to the client).
const SERVICE_LAYERS = {
  group: ['**/graphql/*', '!**/graphql/errors', '!**/graphql/errors.ts', '!**/graphql/errors.js', '**/graphql/modules/**', '**/routes/**', '**/cli/**'],
  message: "Un service ne dépend ni de GraphQL (sauf graphql/errors), ni des routes HTTP, ni de la ligne de commande : déplacer le code partagé dans services/.",
};

// services/core holds the bricks shared by the domains (archiving, ordering, attachments, PDF template…): it depends on
// no domain; what it needs of one comes as a parameter (models of rows, issuer of a report…), or the code goes to that
// domain.
const CORE_NO_DOMAIN = {
  group: ['../[a-z]*', '../[a-z]*/**', '!../core', '!../core/**', '**/services/[a-z]*', '**/services/[a-z]*/**', '!**/services/core', '!**/services/core/**'],
  message: "services/core ne dépend d'aucun domaine : recevoir ce qu'il faut du domaine en paramètre, ou ranger le code dans services/<domaine>.",
};

// auth/ (hashes, tokens, limits of attempts) and mail/ (the mails of the app itself) are layers under the services: they
// depend on no service nor on what calls the services (GraphQL apart from its errors, routes, command line).
const UNDER_SERVICES = {
  group: ['**/services', '**/services/**', ...SERVICE_LAYERS.group],
  message: "auth/ et mail/ sont sous les services : ils n'importent ni un service, ni GraphQL (sauf graphql/errors), ni les routes, ni la ligne de commande.",
};

// The session of a request is read by its callers (GraphQL, routes): a service of another domain than the account is
// given what it needs of it.
const SESSION_READ_BY_CALLERS = {
  group: ['**/account/sessions'],
  importNames: ['getSession'],
  message: 'Un service ne lit pas la session : son appelant (GraphQL, une route) lui donne ce qu’il en faut (ex. requestedWorkspace).',
};

// services/core holds no domain, the account apart: the hashes, tokens and limits (auth/) and the mails of the app
// (mail/) serve the account (services/account).
const CORE_NO_ACCOUNT_LAYERS = {
  group: ['**/auth/*', '**/src/mail/*', '../../mail/*'],
  message: "services/core n'utilise ni auth/ ni mail/ : le compte, ses sessions et ses mails sont dans services/account.",
};

// The GraphQL resolvers, the HTTP routes, the command line and auth/ read and call the services: every write of the
// database goes through a service, where its rules are checked.
const NO_WRITE_OUTSIDE_SERVICES = {
  // Read on the names of the clients (prisma, unscopedPrisma, tx): a client under another name is not seen.
  selector: [
    "CallExpression[callee.property.name=/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/][callee.object.type='MemberExpression'][callee.object.object.name=/^(prisma|unscopedPrisma|tx)$/]",
    "CallExpression[callee.property.name=/^\\$executeRaw/][callee.object.name=/^(prisma|unscopedPrisma|tx)$/]",
    "TaggedTemplateExpression[tag.property.name=/^\\$executeRaw/][tag.object.name=/^(prisma|unscopedPrisma|tx)$/]",
  ].join(', '),
  message: 'Écrire en base dans un service (services/<domaine>) : GraphQL, les routes, la ligne de commande et auth/ appellent le service, qui vérifie les règles.',
};

// services/core never types the delegate of a model with a write: the domain that owns the rows gives their write.
const CORE_NO_WRITE_DELEGATE = {
  selector: ':matches(TSMethodSignature, TSPropertySignature)[key.name=/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/]',
  message: "services/core n'écrit pas une table d'un domaine par son nom : recevoir l'écriture de ses lignes du domaine (ArchiveWrite, PositionWrite, CascadeRows, OccurrenceRowStore, SettingsListRows, LabelRows, TreeListRows, TreeItemRows).",
};

// services/core writes only its own tables (comments, attachments, images, places): a write of another table through
// the client goes to the domain of that table, which gives it to core.
const CORE_WRITES_OWN_TABLES = {
  selector:
    "CallExpression[callee.property.name=/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/][callee.object.type='MemberExpression'][callee.object.object.name=/^(prisma|unscopedPrisma|tx|client)$/][callee.object.property.name!=/^(comment|attachment|icon|place)$/]",
  message: "services/core n'écrit que ses tables (commentaires, pièces jointes, images, lieux) : recevoir l'écriture des lignes d'un domaine de ce domaine (ArchiveWrite, PositionWrite, CascadeRows, OccurrenceRowStore, SettingsListRows, LabelRows, TreeListRows, TreeItemRows).",
};

// A notion is written by the services of its domain, the other domains call them: the people (a contributor by
// services/people, a client by services/projects, a contact of a client by services/accounting, a relation by
// services/treasury), the user by services/account (its ring settings by `setRingSettings`), a workspace by
// services/workspaces, the tasks by services/tasks, the routines by services/routines, the events by services/calendar,
// the units, lists, orders, items and products of the shopping and the list items by services/shopping (the links of the
// lists and orders to the treasury entries moved by `moveEntryLinks`; a relation become a member replaced by its
// contributor through `setTeamMember`, each domain writing its rows), the accounting documents and the imported
// documents by services/accounting, the settlements and the lines of split by services/treasury (those of a shopping
// list or order by `appendShareLines`), the GitHub comment deletions pending and the options of the
// boards paired with the statuses, priorities and types by services/github.
const DOMAIN_WRITERS = {
  category: 'categories',
  contributor: 'people',
  user: 'account',
  client: 'projects',
  clientContact: 'accounting',
  treasuryRelation: 'treasury',
  workspace: 'workspaces',
  shoppingUnit: 'shopping',
  shoppingList: 'shopping',
  shoppingListRoutine: 'shopping',
  shoppingListRoutineMerge: 'shopping',
  shoppingOrder: 'shopping',
  shoppingItem: 'shopping',
  accountingDocument: 'accounting',
  importedDocument: 'accounting',
  treasuryAllocation: 'treasury',
  treasuryEntryLine: 'treasury',
  githubPendingCommentDeletion: 'github',
  githubStatusOption: 'github',
  githubPriorityOption: 'github',
  githubTypeOption: 'github',
  alarm: 'tasks',
  calendarEventRoutine: 'calendar',
  listLink: 'shopping',
  checklist: 'shopping',
  task: 'tasks',
  routine: 'routines',
  calendarEvent: 'calendar',
  shoppingProduct: 'shopping',
  listItem: 'shopping',
  timeEntry: 'tasks',
  timeEntryEvent: 'tasks',
  // The links of a time to a task or a routine, and of an event to a task.
  taskTimeEntry: 'tasks',
  routineTimeEntry: 'tasks',
  calendarEventTask: 'calendar',
  treasuryEntry: 'treasury',
  companyProfile: 'accounting',
  // The links of the categories, written by the domain of their item.
  calendarEventCategory: 'calendar',
  taskCategory: 'tasks',
  routineCategory: 'routines',
  projectCategory: 'projects',
  listCategory: 'shopping',
  treasuryEntryCategory: 'treasury',
  treasuryLineCategory: 'treasury',
  treasuryBudgetCategory: 'treasury',
  invoiceCategory: 'accounting',
  creditNoteCategory: 'accounting',
  // The links of the people, written by the domain of their item (the projects of a contributor by its domain too).
  calendarEventContributor: 'calendar',
  calendarEventRelation: 'calendar',
  calendarEventBeneficiary: 'calendar',
  calendarEventBeneficiaryRelation: 'calendar',
  taskAssignee: 'tasks',
  taskBeneficiary: 'tasks',
  taskBeneficiaryRelation: 'tasks',
  routineAssignee: 'routines',
  routineBeneficiary: 'routines',
  routineBeneficiaryRelation: 'routines',
  projectContributor: 'people',
  shoppingProductMember: 'shopping',
  shoppingProductRelation: 'shopping',
  shoppingItemMember: 'shopping',
  shoppingItemRelation: 'shopping',
  listItemMember: 'shopping',
  listItemRelation: 'shopping',
  comment: 'core/comments.ts',
};

// services/github reads the tasks, their categories, their milestones and sprints and their comments, and writes them through
// the services of their domain (services/tasks: task-github.ts, milestones.ts, sprints.ts; services/core/comments.ts);
// the tasks, the categories and the comments themselves are in `DOMAIN_WRITERS`.
const GITHUB_WRITES_THROUGH = {
  milestone: 'tasks',
  sprint: 'tasks',
};

/** Domains that write one of the models of `DOMAIN_WRITERS` (a file of services/core is checked by the block of core). */
const WRITING_DOMAINS = [...new Set(Object.values(DOMAIN_WRITERS))].filter((owner) => !owner.startsWith('core/'));

/**
 * Rules refusing the writes of models, each sent to the service that writes it.
 * @param {Record<string, string>} writers Model → its service, under services/.
 * @returns {object[]} no-restricted-syntax rules.
 */
const writesRefused = (writers) =>
  Object.entries(writers).map(([model, owner]) => ({
    selector: `CallExpression[callee.property.name=/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/][callee.object.type='MemberExpression'][callee.object.object.name=/^(prisma|unscopedPrisma|tx|client)$/][callee.object.property.name='${model}']`,
    message: `Appeler le service de son domaine, services/${owner} : une notion est écrite par les services de son domaine.`,
  }));

// Relations to the models of `DOMAIN_WRITERS` written nested in the write of another model (`listLinks: { create }`):
// refused outside the domain of the model too.
const NESTED_WRITERS = {
  alarms: 'tasks',
  calendarEventRoutines: 'calendar',
  routineLinks: 'calendar',
  eventLinks: 'calendar',
  listLinks: 'shopping',
  checklists: 'shopping',
  beneficiaryOfTasks: 'tasks',
  beneficiaryOfRoutines: 'routines',
  beneficiaryOfEvents: 'calendar',
  shoppingProducts: 'shopping',
  shoppingItems: 'shopping',
  listItems: 'shopping',
  timeEntries: 'tasks',
  calendarEvents: 'calendar',
};

/**
 * Rules refusing the nested writes of relations, each sent to the service that writes its model.
 * @param {Record<string, string>} writers Relation → the service of its model, under services/.
 * @returns {object[]} no-restricted-syntax rules.
 */
const nestedWritesRefused = (writers) =>
  Object.entries(writers).map(([relation, owner]) => ({
    // As an object (`{ create }`) or by the helpers that build one (`linkRows`, `relinkRows`).
    selector: `Property[key.name='${relation}'] > ObjectExpression > Property[key.name=/^(create|createMany|connect|connectOrCreate|set|upsert|update|updateMany|delete|deleteMany|disconnect)$/], Property[key.name='${relation}'] > CallExpression[callee.name=/^(linkRows|relinkRows)$/]`,
    message: `Appeler le service de son domaine, services/${owner}, après l’écriture : une notion est écrite par les services de son domaine, jamais en écriture imbriquée d’un autre.`,
  }));

/**
 * Rules refusing the writes of the models of other domains than the file's, direct or nested.
 * @param {string | null} domain Domain of the file, or none (a domain that owns none of these models).
 * @returns {object[]} no-restricted-syntax rules.
 */
const domainWritesOf = (domain) => [
  ...writesRefused(Object.fromEntries(Object.entries(DOMAIN_WRITERS).filter(([, owner]) => owner !== domain))),
  ...nestedWritesRefused(Object.fromEntries(Object.entries(NESTED_WRITERS).filter(([, owner]) => owner !== domain))),
];

/**
 * Block of the services of a domain: the base rules and the refusal of the writes of the models of the others.
 * @param {string | null} domain Domain, or none: the services of every other domain.
 * @returns {object} Config block.
 */
const domainWritesBlock = (domain) => ({
  files: [domain ? `src/services/${domain}/**/*.ts` : 'src/services/**/*.ts'],
  ignores: domain ? [] : [`src/services/{${[...WRITING_DOMAINS, 'library'].join(',')}}/**`],
  rules: { 'no-restricted-syntax': ['error', ...SHARED_SYNTAX_RULES, ...API_SYNTAX_RULES, ...domainWritesOf(domain)] },
});

export default defineConfig([
  globalIgnores(['dist', 'src/generated', 'prisma/migrations']),
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-syntax': ['error', ...SHARED_SYNTAX_RULES, ...API_SYNTAX_RULES],
      'no-restricted-imports': ['error', { patterns: [NO_WEB_CODE] }],
      // Fields left out of a copy are named with a leading underscore.
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_', ignoreRestSiblings: true }],
      // A variable used before its declaration throws at run time (temporal dead zone), which tsc does not see in a
      // callback: declared first. Function declarations are hoisted, types erased.
      '@typescript-eslint/no-use-before-define': ['error', { functions: false, classes: true, variables: true, typedefs: false, ignoreTypeReferences: true, enums: true }],
    },
  },
  {
    files: ['prisma/**/*.ts', 'test-db/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...SHARED_SYNTAX_RULES, ...API_SYNTAX_RULES, ...FIXTURE_SYNTAX_RULES],
      'no-restricted-imports': ['error', { patterns: [NO_WEB_CODE, NO_FAKER] }],
    },
  },
  {
    files: ['test/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [NO_WEB_CODE], paths: [SCHEMA_GRAPHQL] }] },
  },
  {
    files: ['test-db/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [NO_WEB_CODE, NO_FAKER], paths: [SCHEMA_GRAPHQL] }] },
  },
  {
    // A test needing a user makes one of its own (withDisposableUser), never the account that administers the app; only
    // the test that checks the seed keeps that account reads it.
    files: ['test-db/**/*.ts'],
    ignores: ['test-db/account-kept.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...SHARED_SYNTAX_RULES,
        ...API_SYNTAX_RULES,
        ...FIXTURE_SYNTAX_RULES,
        { selector: "CallExpression[callee.name='appAccount']", message: 'Utiliser withDisposableUser (test-db/database.ts) : un utilisateur du test, supprimé à sa fin ; jamais le compte qui administre le site.' },
      ],
    },
  },
  {
    files: ['src/services/**/*.ts'],
    ignores: ['src/services/account/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [NO_WEB_CODE, SERVICE_LAYERS, SESSION_READ_BY_CALLERS] }] },
  },
  {
    files: ['src/services/account/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [NO_WEB_CODE, SERVICE_LAYERS] }] },
  },
  {
    files: ['src/services/core/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [NO_WEB_CODE, SERVICE_LAYERS, CORE_NO_DOMAIN, CORE_NO_ACCOUNT_LAYERS, SESSION_READ_BY_CALLERS] }] },
  },
  {
    files: ['src/auth/**/*.ts', 'src/mail/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [NO_WEB_CODE, UNDER_SERVICES] }] },
  },
  {
    // The command line and the layer under the services (auth/) do not write either: they call the service.
    files: ['src/graphql/**/*.ts', 'src/routes/**/*.ts', 'src/cli/**/*.ts', 'src/auth/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...SHARED_SYNTAX_RULES, ...API_SYNTAX_RULES, NO_WRITE_OUTSIDE_SERVICES] },
  },
  domainWritesBlock(null),
  ...WRITING_DOMAINS.map(domainWritesBlock),
  {
    // services/github writes the tasks, their tags, milestones, sprints and comments through their domain.
    files: ['src/services/github/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...SHARED_SYNTAX_RULES, ...API_SYNTAX_RULES, ...domainWritesOf('github'), ...writesRefused(GITHUB_WRITES_THROUGH)] },
  },
  {
    // services/core writes no table of a domain: the domain gives the write of its rows (ArchiveWrite, PositionWrite,
    // CascadeRows, OccurrenceRowStore, SettingsListRows, LabelRows, TreeListRows, TreeItemRows, the deletion counted by
    // deleteOrNotFound).
    files: ['src/services/core/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...SHARED_SYNTAX_RULES, ...API_SYNTAX_RULES, ...domainWritesOf(null), CORE_NO_WRITE_DELEGATE, CORE_WRITES_OWN_TABLES] },
  },
  {
    // The comments are written by services/core/comments.ts alone, the other files of core call it.
    files: ['src/services/core/comments.ts'],
    rules: { 'no-restricted-syntax': ['error', ...SHARED_SYNTAX_RULES, ...API_SYNTAX_RULES, ...domainWritesOf('core/comments.ts'), CORE_NO_WRITE_DELEGATE, CORE_WRITES_OWN_TABLES] },
  },
  {
    // The documents library, to be rewritten entirely: not brought in line.
    files: ['src/services/library/**', 'src/routes/library.ts', 'src/graphql/modules/library.ts', 'prisma/fixtures/library.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  planReferencesConfig(['**/*.{ts,js}']),
]);

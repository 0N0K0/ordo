/** Selection of the ids of the records of a list relation (`id`, or the column of a table of links: `categoryId`). */
type IdsSelection<Relation extends string, Key extends string> = Record<Relation, { select: Record<Key, true> }>;

/**
 * Options of a `t.idList` field listing the ids of the records of a list relation, selecting only their ids: the `id`
 * of the records, or a column of the rows of a table of links (`relationIds('categories', …, 'categoryId')`).
 * Pothos checks the selection against the model of the object, so an unknown relation or column does not compile.
 * @param {string} relation Name of the list relation.
 * @param {string} [description] Description of the field.
 * @param {string} [key] Column read of each record. Optional. Default = `id`.
 * @returns {{ description?: string; select: IdsSelection; resolve: Function }} Options for `t.idList`.
 */
export function relationIds<Relation extends string, Key extends string = 'id'>(relation: Relation, description?: string, key: Key = 'id' as Key) {
  return {
    ...(description === undefined ? {} : { description }),
    select: { [relation]: { select: { [key]: true } } } as IdsSelection<Relation, Key>,
    resolve: (parent: Record<Relation, Record<Key, string>[]>) => parent[relation].map((related) => related[key]),
  };
}

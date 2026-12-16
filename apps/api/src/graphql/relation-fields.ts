/** Selection of the ids of the records of a list relation (`id`, or the column of a table of links: `categoryId`). */
type IdsSelection<Relation extends string, Key extends string> = Record<Relation, { select: Record<Key, true> }>;

/**
 * Options of a `t.idList` field listing the ids of the records of a list relation, selecting only their ids: the `id`
 * of the records, or a column of the rows of a table of links (`relationIds('categories', { key: 'categoryId' })`).
 * Pothos checks the selection against the model of the object, so an unknown relation or column does not compile.
 * @param {string} relation Name of the list relation.
 * @param {{ description?: string, key?: string }} [options] Description of the field; column read of each record (default: `id`). Optional.
 * @returns {{ description?: string; select: IdsSelection; resolve: Function }} Options for `t.idList`.
 */
export function relationIds<Relation extends string, Key extends string = 'id'>(relation: Relation, options: { description?: string; key?: Key } = {}) {
  const key = options.key ?? ('id' as Key);
  return {
    ...(options.description === undefined ? {} : { description: options.description }),
    select: { [relation]: { select: { [key]: true } } } as IdsSelection<Relation, Key>,
    resolve: (parent: Record<Relation, Record<Key, string>[]>) => parent[relation].map((related) => related[key]),
  };
}

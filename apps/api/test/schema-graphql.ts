import { createRequire } from 'node:module';

// `execute` and `parse` of the copy of graphql the schema is built with (its CommonJS one, loaded by the API's
// dependencies): an object of one copy is refused by the other (« Cannot use GraphQLSchema … from another module or
// realm »), and a test importing `graphql` gets its ES module copy.

/** The copy of graphql the schema is built with. */
export const { execute, parse } = createRequire(import.meta.url)('graphql') as typeof import('graphql');

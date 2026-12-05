import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';
import { planReferencesConfig, SHARED_SYNTAX_RULES } from './eslint-rules.js';

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      'no-restricted-syntax': [
        'error',
        ...SHARED_SYNTAX_RULES,
        {
          selector: "ThrowStatement > NewExpression[callee.name='Error']",
          message: 'Une fonction partagée refuse par UserError (message pour l’utilisateur, donné au client par l’API), jamais par une Error simple.',
        },
      ],
      // A variable used before its declaration throws at run time (temporal dead zone), which tsc does not see in a
      // callback: declared first. Function declarations are hoisted, types erased.
      '@typescript-eslint/no-use-before-define': ['error', { functions: false, classes: true, variables: true, typedefs: false, ignoreTypeReferences: true, enums: true }],
    },
  },
  {
    // The shared code runs in the browser and on the server: it imports neither the apps nor their frameworks, nor
    // the modules of Node.
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/apps/**', '@ordo/*', 'react', 'react-*', 'react/*', '@mantine/*', '@tanstack/*', '@prisma/*', 'prisma', 'express', 'graphql', '@pothos/*', 'node:*'],
              message: 'Le code partagé ne dépend ni des apps (web, API), ni de leurs bibliothèques, ni de Node : il tourne dans le navigateur et sur le serveur.',
            },
          ],
        },
      ],
    },
  },
  // Tests build instants and dates by hand on purpose (around a change of time, in another zone).
  { files: ['test/**/*.ts'], rules: { 'no-restricted-syntax': 'off' } },
  planReferencesConfig(['**/*.{ts,js}']),
]);

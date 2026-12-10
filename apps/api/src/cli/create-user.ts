import { input, password as passwordPrompt } from '@inquirer/prompts';
import { emailSchema, firstIssue, usernameSchema } from '@ordo/shared';
import { strongPasswordSchema } from '@ordo/shared/password-strength';
import { GraphQLError } from 'graphql';
import type { z } from 'zod';
import { prisma } from '../db';
import { ACCOUNT_EXISTS_MESSAGE, createAccount, hasAccount } from '../services/account/account';

/**
 * Turns a zod schema into an inquirer validator.
 * @param {z.ZodType} schema Schema to check the answer against.
 * @returns {(value: string) => true | string} Validator returning true or the first error message.
 */
function validateWith(schema: z.ZodType): (value: string) => true | string {
  return (value) => firstIssue(schema, value) ?? true;
}

// Refused before any question: the app has one account.
if (await hasAccount()) {
  console.error(ACCOUNT_EXISTS_MESSAGE);
  process.exit(1);
}

const username = usernameSchema.parse(await input({ message: 'Identifiant :', validate: validateWith(usernameSchema) }));
const email = emailSchema.parse(await input({ message: 'Adresse email :', validate: validateWith(emailSchema) }));
const password = await passwordPrompt({
  message: 'Mot de passe :',
  mask: true,
  validate: validateWith(strongPasswordSchema([username, email])),
});
await passwordPrompt({
  message: 'Confirmation :',
  mask: true,
  validate: (value) => value === password || 'Les mots de passe ne correspondent pas.',
});

try {
  // Its « Moi » in every workspace comes with it.
  await createAccount({ username, email, password });
  console.log(`Compte « ${username} » créé.`);
} catch (error) {
  // A refusal of the service (an account made meanwhile, a field refused): its message alone; anything else in full.
  console.error(error instanceof GraphQLError ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

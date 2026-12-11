import { emailSchema, identifierSchema, usernameSchema, type RingSettings } from '@ordo/shared';
import { strongPasswordSchema } from '@ordo/shared/password-strength';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { hashPassword, generateToken, hashToken, verifyPassword } from '../../auth/crypto';
import { consume, loginIdentifierLimiter, loginLimiter, passwordCheckLimiter, reset, resetRequestLimiter } from '../../auth/rate-limit';
import { createSession, destroySession, destroyUserSessions, purgeExpiredSessions, userSessionsDeletion, type SessionInfo } from './sessions';
import { forEachWorkspace } from '../workspaces/jobs';
import { ensureMeContributor } from '../people/contributors';
import { inTransaction, prisma } from '../../db';
import { LOCKS, lockUntilCommit } from '../core/locks';
import { toJson } from '../core/json';
import { env } from '../../env';
import { type Prisma, type User } from '../../generated/prisma/client';
import { clientError, fieldError, isUniqueConflict, parseField, parseInput } from '../../graphql/errors';
import type { Mail } from '../../mail/mailer';
import { sendMail } from '../../mail/mailer';
import { emailChangedNoticeMail, emailChangeMail, passwordChangedNoticeMail, passwordResetMail } from '../../mail/templates';

const RESET_TTL_MINUTES = 30;
const EMAIL_CHANGE_TTL_HOURS = 24;

const INVALID_TOKEN_MESSAGE = 'Ce lien est invalide ou a expiré.';

/** Refusal of a second account: the app has one user. */
export const ACCOUNT_EXISTS_MESSAGE = 'Un compte existe déjà. Ordo ne gère qu’une seule utilisatrice.';

/**
 * Whether the app already has its account.
 * @returns {Promise<boolean>} True once an account exists.
 */
export async function hasAccount(): Promise<boolean> {
  return (await prisma.user.count()) > 0;
}

/**
 * Creates the account of the app, refused when one exists already; its name and address checked, its password strong
 * (unlike its names), stored hashed; checked and created under a database lock, so that two creations at once make
 * one account. The user gets a contributor profile (« Moi ») in every workspace, so that tasks
 * can be assigned to them.
 * @param {{ username: string, email: string, password: string }} input Username, email and password.
 * @returns {Promise<{ id: string, username: string }>} Account created.
 */
export async function createAccount(input: { username: string; email: string; password: string }): Promise<{ id: string; username: string }> {
  const { username, email, password } = parseInput(z.object({ username: usernameSchema, email: emailSchema, password: z.string() }), input);
  parseField('password', strongPasswordSchema([username, email]), password);
  const passwordHash = await hashPassword(password);
  // Checked and created under the lock: two creations at once (from any process) make one account, the other refused.
  const user = await inTransaction(async () => {
    await lockUntilCommit(prisma, LOCKS.accountCreation);
    if (await hasAccount()) throw clientError('CONFLICT', ACCOUNT_EXISTS_MESSAGE);
    return prisma.user.create({ data: { username, email, passwordHash }, select: { id: true, username: true } });
  });
  await forEachWorkspace(() => ensureMeContributor(user));
  return user;
}

/**
 * Sends an email without blocking the response; failures are logged.
 * @param {Mail} mail Email to send.
 * @returns {void}
 */
function sendInBackground(mail: Mail): void {
  sendMail(mail).catch((error: unknown) => console.error('Mail delivery failed:', error));
}

/**
 * Loads the session user and checks their current password (rate-limited).
 * @param {SessionInfo} session Current session.
 * @param {string} currentPassword Password typed by the user.
 * @returns {Promise<User>} Verified user.
 */
async function verifyCurrentPassword(session: SessionInfo, currentPassword: string): Promise<User> {
  await consume(passwordCheckLimiter, session.userId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.userId } });
  if (!(await verifyPassword(user.passwordHash, currentPassword))) {
    const message = 'Mot de passe actuel incorrect.';
    throw clientError('INVALID_CREDENTIALS', message, { fields: { currentPassword: message } });
  }
  await reset(passwordCheckLimiter, session.userId);
  return user;
}

/**
 * Finds a valid (unexpired) email token.
 * @param {string} token Token from the link.
 * @param {'PASSWORD_RESET' | 'EMAIL_CHANGE'} type Expected token type.
 * @returns {Promise<object>} Token with its user.
 */
async function findValidToken(token: string, type: 'PASSWORD_RESET' | 'EMAIL_CHANGE') {
  const authToken = await prisma.authToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!authToken || authToken.type !== type || authToken.expiresAt <= new Date()) {
    throw clientError('INVALID_TOKEN', INVALID_TOKEN_MESSAGE);
  }
  return authToken;
}

/**
 * Logs in with a username or email and a password, then opens a session.
 * @param {Request} req Express request.
 * @param {Response} res Express response.
 * @param {object} input Login input.
 * @param {string} input.identifier Username or email.
 * @param {string} input.password Password.
 * @returns {Promise<User>} Logged-in user.
 */
export async function login(req: Request, res: Response, input: { identifier: string; password: string }): Promise<User> {
  const { identifier, password } = parseInput(z.object({ identifier: identifierSchema, password: z.string().min(1) }), input);
  const ip = req.ip ?? 'unknown';
  await consume(loginLimiter, ip);
  await consume(loginIdentifierLimiter, identifier);

  const user = await prisma.user.findUnique({
    where: identifier.includes('@') ? { email: identifier } : { username: identifier },
  });
  if (!(await verifyPassword(user?.passwordHash ?? null, password)) || !user) {
    // The address the limit counts for (« unknown »: the host hides it, and every visitor shares one counter).
    console.warn(`Failed login from ${ip}.`);
    throw clientError('INVALID_CREDENTIALS', 'Identifiant ou mot de passe incorrect.');
  }

  await reset(loginLimiter, ip);
  await reset(loginIdentifierLimiter, identifier);
  await purgeExpiredSessions();
  await createSession(req, res, user.id);
  return user;
}

/**
 * Closes the current session.
 * @param {Response} res Express response.
 * @param {SessionInfo | null} session Current session, if any.
 * @returns {Promise<void>}
 */
export async function logout(res: Response, session: SessionInfo | null): Promise<void> {
  if (session) await destroySession(res, session.id);
}

/**
 * Sends a password reset link. Always succeeds, so accounts cannot be probed.
 * @param {Request} req Express request.
 * @param {string} rawIdentifier Username or email.
 * @returns {Promise<void>}
 */
export async function requestPasswordReset(req: Request, rawIdentifier: string): Promise<void> {
  const identifier = parseField('identifier', identifierSchema, rawIdentifier);
  await consume(resetRequestLimiter, req.ip ?? 'unknown');

  const user = await prisma.user.findUnique({
    where: identifier.includes('@') ? { email: identifier } : { username: identifier },
  });
  if (!user) return;

  const { token, tokenHash } = generateToken();
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId: user.id, type: 'PASSWORD_RESET' } }),
    prisma.authToken.create({
      data: {
        tokenHash,
        type: 'PASSWORD_RESET',
        userId: user.id,
        expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60 * 1000),
      },
    }),
  ]);

  const url = new URL('/reset-password', env.APP_URL);
  url.searchParams.set('token', token);
  sendInBackground(passwordResetMail(user.email, url.toString(), RESET_TTL_MINUTES));
}

/**
 * Checks a new password (strong, unlike the user's names), then the writes setting it: its hash, the reset links dropped.
 * @param {{ id: string, username: string, email: string }} user User.
 * @param {string} password New password.
 * @returns {Promise<Prisma.PrismaPromise<unknown>[]>} Writes, for a transaction.
 */
async function passwordWrites(user: { id: string; username: string; email: string }, password: string): Promise<Prisma.PrismaPromise<unknown>[]> {
  parseField('password', strongPasswordSchema([user.username, user.email]), password);
  return [prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } }), prisma.authToken.deleteMany({ where: { userId: user.id, type: 'PASSWORD_RESET' } })];
}

/**
 * Sets a new password from a reset link and closes every session.
 * @param {string} token Token from the link.
 * @param {string} password New password.
 * @returns {Promise<void>}
 */
export async function resetPassword(token: string, password: string): Promise<void> {
  const authToken = await findValidToken(token, 'PASSWORD_RESET');
  const { user } = authToken;
  await prisma.$transaction([...(await passwordWrites(user, password)), userSessionsDeletion(user.id)]);
  sendInBackground(passwordChangedNoticeMail(user.email));
}

/**
 * Changes the password of the logged-in user and closes their other sessions.
 * @param {SessionInfo} session Current session.
 * @param {string} currentPassword Current password.
 * @param {string} password New password.
 * @returns {Promise<void>}
 */
export async function changePassword(session: SessionInfo, currentPassword: string, password: string): Promise<void> {
  const user = await verifyCurrentPassword(session, currentPassword);
  await prisma.$transaction(await passwordWrites(user, password));
  await destroyUserSessions(user.id, session.id);
  sendInBackground(passwordChangedNoticeMail(user.email));
}

/**
 * Changes the username of the logged-in user.
 * @param {SessionInfo} session Current session.
 * @param {string} currentPassword Current password.
 * @param {string} rawUsername New username.
 * @returns {Promise<User>} Updated user.
 */
export async function changeUsername(session: SessionInfo, currentPassword: string, rawUsername: string): Promise<User> {
  const user = await verifyCurrentPassword(session, currentPassword);
  const username = parseField('username', usernameSchema, rawUsername);
  if (username === user.username) return user;

  try {
    return await prisma.user.update({ where: { id: user.id }, data: { username } });
  } catch (error) {
    if (!isUniqueConflict(error)) throw error;
    const message = 'Cet identifiant est déjà utilisé.';
    throw clientError('CONFLICT', message, { fields: { username: message } });
  }
}

/**
 * Starts an email change: stores the pending address and sends a confirmation link to it.
 * @param {SessionInfo} session Current session.
 * @param {string} currentPassword Current password.
 * @param {string} rawEmail New email address.
 * @returns {Promise<User>} User with the pending address.
 */
export async function requestEmailChange(session: SessionInfo, currentPassword: string, rawEmail: string): Promise<User> {
  const user = await verifyCurrentPassword(session, currentPassword);
  const email = parseField('email', emailSchema, rawEmail);

  if (email === user.email) {
    const message = "C'est déjà votre adresse actuelle.";
    throw fieldError('email', message);
  }
  if (await prisma.user.findUnique({ where: { email } })) {
    const message = 'Cette adresse est déjà utilisée.';
    throw clientError('CONFLICT', message, { fields: { email: message } });
  }

  const { token, tokenHash } = generateToken();
  const [, , updated] = await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId: user.id, type: 'EMAIL_CHANGE' } }),
    prisma.authToken.create({
      data: {
        tokenHash,
        type: 'EMAIL_CHANGE',
        userId: user.id,
        email,
        expiresAt: new Date(Date.now() + EMAIL_CHANGE_TTL_HOURS * 60 * 60 * 1000),
      },
    }),
    prisma.user.update({ where: { id: user.id }, data: { pendingEmail: email } }),
  ]);

  const url = new URL('/confirm-email', env.APP_URL);
  url.searchParams.set('token', token);
  await sendMail(emailChangeMail(email, url.toString(), EMAIL_CHANGE_TTL_HOURS));
  return updated;
}

/**
 * Cancels a pending email change.
 * @param {SessionInfo} session Current session.
 * @returns {Promise<User>} Updated user.
 */
export async function cancelEmailChange(session: SessionInfo): Promise<User> {
  const [, updated] = await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId: session.userId, type: 'EMAIL_CHANGE' } }),
    prisma.user.update({ where: { id: session.userId }, data: { pendingEmail: null } }),
  ]);
  return updated;
}

/**
 * Confirms an email change from the link sent to the new address.
 * @param {string} token Token from the link.
 * @returns {Promise<void>}
 */
export async function confirmEmailChange(token: string): Promise<void> {
  const authToken = await findValidToken(token, 'EMAIL_CHANGE');
  const { user, email } = authToken;
  if (!email || user.pendingEmail !== email) throw clientError('INVALID_TOKEN', INVALID_TOKEN_MESSAGE);

  try {
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { email, pendingEmail: null } }),
      // Links sent to the previous address are no longer valid.
      prisma.authToken.deleteMany({ where: { userId: user.id } }),
    ]);
  } catch (error) {
    if (!isUniqueConflict(error)) throw error;
    throw clientError('CONFLICT', 'Cette adresse est déjà utilisée.');
  }
  sendInBackground(emailChangedNoticeMail(user.email, email));
}

/**
 * Writes the settings of the rings of the alarms and reminders of a user (every workspace), once checked by its caller
 * (`updateRingSettings`).
 * @param {string} userId User.
 * @param {RingSettings} settings Settings, all of them.
 * @returns {Promise<User>} User.
 */
export function setRingSettings(userId: string, settings: RingSettings): Promise<User> {
  return prisma.user.update({ where: { id: userId }, data: { ringSettings: toJson(settings) } });
}

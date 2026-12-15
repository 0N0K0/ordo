import nodemailer from 'nodemailer';
import { env } from '../env';

/**
 * Longest waits of an SMTP server (ms): the connection, its greeting, then any silence of the socket. A sending always
 * ends (nodemailer waits 10 minutes of silence by default): the request that sends never waits for ever.
 */
export const SMTP_TIMEOUTS = { connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000 } as const;

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_SECURE,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  ...SMTP_TIMEOUTS,
});

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends a plain-text email.
 * @param {Mail} mail Recipient, subject and body.
 * @returns {Promise<void>} Resolves once the SMTP server accepted the message.
 */
export async function sendMail({ to, subject, text }: Mail): Promise<void> {
  await transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
}

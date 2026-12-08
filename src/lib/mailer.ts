import "server-only";
import nodemailer from "nodemailer";

/** One outgoing email with file attachments. */
export interface Mail {
  fromName: string;
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  text: string;
  attachments: { filename: string; content: Buffer; contentType: string }[];
}

/** Sends one email; rejects when the mail server refuses it. */
export type SendMail = (mail: Mail) => Promise<void>;

/** Gmail settings the sender needs; the refresh token comes from a one-time consent (see DEPLOYMENT.md). */
const GMAIL_VARS = ["GMAIL_USER", "GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"] as const;

/** Sender through the Gmail account in GMAIL_USER, signed in with OAuth; null when a setting is missing or EMAIL_DISABLED is set (the browser tests set it). */
export function gmailSender(): SendMail | null {
  const [user, clientId, clientSecret, refreshToken] = GMAIL_VARS.map((name) => process.env[name]);
  if (!user || !clientId || !clientSecret || !refreshToken || process.env.EMAIL_DISABLED) return null;
  const transport = nodemailer.createTransport({ service: "Gmail", auth: { type: "OAuth2", user, clientId, clientSecret, refreshToken } });
  return async ({ fromName, ...mail }) => {
    await transport.sendMail({ ...mail, from: { name: fromName, address: user } });
  };
}

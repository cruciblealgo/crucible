/**
 * Founder email configuration — single source of truth.
 * 
 * All routes that check founder/admin status import from here.
 * No wildcard domains, no hardcoded Gmail addresses in route files.
 * 
 * Set FOUNDER_EMAILS env var as a comma-separated list in production,
 * e.g.: FOUNDER_EMAILS=priyankit@cruciblealgo.com,admin@cruciblealgo.com
 */

const DEFAULT_FOUNDER_EMAILS = [
  'priyankit@cruciblealgo.com',
  'contact@cruciblealgo.com',
  'satvik@cruciblealgo.com',
  'support@cruciblealgo.com',
  'admin@cruciblealgo.com',
];

function parseFounderEmails(): string[] {
  const env = process.env.FOUNDER_EMAILS;
  const envEmails = env && env.trim()
    ? env.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
    : [];
  return Array.from(new Set([...DEFAULT_FOUNDER_EMAILS, ...envEmails]));
}

export const FOUNDER_EMAILS: string[] = parseFounderEmails();

export function isFounder(email: string | null | undefined): boolean {
  if (!email) return false;
  return FOUNDER_EMAILS.includes(email.toLowerCase().trim());
}
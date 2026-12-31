/**
 * The AI AutoPilot Summit's own sender identity (Spin's house rule, Dec 31,
 * 2026: every business sends its own emails from its own house).
 *
 * SENDER_DOMAIN is the sending subdomain delegated to Lovable Emails for
 * aiautopilotsummit.com. EMAIL_FROM shows the root domain, which needs the
 * "Show as sent from @aiautopilotsummit.com" option on in Lovable Emails.
 *
 * Do not ship this to main until notify.aiautopilotsummit.com shows Verified
 * in Lovable Emails and is the project's active email domain: a send through
 * an unverified domain fails, auth emails included.
 */
export const SITE_NAME = "AI AutoPilot Summit";
export const SENDER_DOMAIN = "notify.aiautopilotsummit.com";
export const FROM_ADDRESS = "noreply@aiautopilotsummit.com";
export const EMAIL_FROM = `${SITE_NAME} <${FROM_ADDRESS}>`;

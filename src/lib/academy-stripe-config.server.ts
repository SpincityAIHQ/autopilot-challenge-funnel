import { accessTermsFor } from "./academy-access-terms.server";
import { nativeEmailReady } from "./academy-email-transport";
import {
  ACADEMY_DIRECT_TICKET_PRICES,
  ACADEMY_DIRECT_TICKET_TIERS,
  type AcademyDirectTicketTier,
} from "./academy-ticket-catalogue";

type Env = Record<string, string | undefined>;
export type StripeTicketTier = AcademyDirectTicketTier;
export type StripeTicketTerms = NonNullable<ReturnType<typeof accessTermsFor>>;
export type StripeTicket = {
  tier: StripeTicketTier;
  priceId: string;
  amountCents: number;
  terms: StripeTicketTerms;
  summitTerms: StripeTicketTerms;
};

const isStripeTicketTier = (value: string): value is StripeTicketTier =>
  ACADEMY_DIRECT_TICKET_TIERS.some((tier) => tier === value);
export const stripePriceId = (value: unknown): value is string =>
  typeof value === "string" && /^price_[a-zA-Z0-9]{1,100}$/.test(value);
export const stripeTicketAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 50 && value <= 99_999_999;

export function stripeCredentials(env: Env = process.env) {
  const mode = env.ACADEMY_STRIPE_MODE;
  if (mode !== "test" && mode !== "live") return null;
  const secretKey = env.ACADEMY_STRIPE_SECRET_KEY?.trim();
  const ticketSecret = env.ACADEMY_STRIPE_TICKET_SECRET;
  if (
    !secretKey ||
    !new RegExp(`^(sk|rk)_${mode}_[a-zA-Z0-9]+$`).test(secretKey) ||
    !ticketSecret ||
    ticketSecret.length < 32
  )
    return null;
  return { live: mode === "live", secretKey, ticketSecret };
}

export function stripeWebhookSecret(env: Env = process.env) {
  const secret = env.ACADEMY_STRIPE_WEBHOOK_SECRET?.trim();
  return secret && /^whsec_[a-zA-Z0-9]{16,}$/.test(secret) ? secret : null;
}

function publicOrigin(raw: string | undefined) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && raw === url.origin ? url.origin : null;
  } catch {
    return null;
  }
}

export function stripeCheckoutConfiguration(env: Env = process.env) {
  if (env.ACADEMY_STRIPE_CHECKOUT_ENABLED !== "true") return null;
  const credentials = stripeCredentials(env);
  const origin = publicOrigin(env.ACADEMY_STRIPE_PUBLIC_ORIGIN);
  if (!credentials || !origin || !stripeWebhookSecret(env) || !env.RATE_LIMIT_HMAC_SECRET)
    return null;
  if (
    credentials.live &&
    (env.ACADEMY_PAID_ACCESS_ENABLED !== "true" ||
      env.ACADEMY_ACCESS_CODES_ENABLED !== "true" ||
      env.ACADEMY_EMAIL_TICKETS_ENABLED !== "true" ||
      env.ACADEMY_ACCESS_EMAIL_ENABLED !== "true" ||
      env.VITE_SUMMIT_LEGAL_READY !== "true" ||
      (env.ACADEMY_ACCESS_CODE_SECRET?.length ?? 0) < 32 ||
      !env.SUPABASE_URL ||
      !env.SUPABASE_SERVICE_ROLE_KEY ||
      !nativeEmailReady(env))
  )
    return null;
  return { ...credentials, origin };
}

export function stripeCheckoutTicket(tier: string, env: Env = process.env): StripeTicket | null {
  if (!isStripeTicketTier(tier)) return null;
  const configuredPrice = (tier: StripeTicketTier) =>
    env[`ACADEMY_STRIPE_${tier.toUpperCase()}_PRICE_ID`]?.trim();
  const priceId = configuredPrice(tier);
  if (!stripePriceId(priceId)) return null;
  // One external Price may only stand for one offer.
  if (
    ACADEMY_DIRECT_TICKET_TIERS.some(
      (other) => other !== tier && configuredPrice(other) === priceId,
    )
  )
    return null;
  const stripeTermsEnv = {
    ACADEMY_ACCESS_TERMS_JSON: env.ACADEMY_STRIPE_ACCESS_TERMS_JSON,
    ACADEMY_ACCELERATOR_ENDS_AT: env.ACADEMY_STRIPE_ACCELERATOR_ENDS_AT,
  };
  const summitTerms = accessTermsFor(tier === "accelerator" ? "vault" : tier, stripeTermsEnv);
  const terms = tier === "accelerator" ? accessTermsFor(tier, stripeTermsEnv) : summitTerms;
  if (!terms || !summitTerms) return null;
  if (tier === "accelerator" && Date.parse(terms.programmeEndsAt ?? "") <= Date.now() + 31 * 60_000)
    return null;
  return { tier, priceId, amountCents: ACADEMY_DIRECT_TICKET_PRICES[tier], terms, summitTerms };
}

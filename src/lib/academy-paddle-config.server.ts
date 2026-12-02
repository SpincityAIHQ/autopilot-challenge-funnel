import { accessTermsFor } from "./academy-access-terms.server";
import { nativeEmailReady } from "./academy-email-transport";
import { type AcademyDirectTicketTier } from "./academy-ticket-catalogue";

type Env = Record<string, string | undefined>;
export type PaddleEnvironment = "sandbox" | "live";
export type PaddleAccessTerms = NonNullable<ReturnType<typeof accessTermsFor>>;
export const PADDLE_PRICE_EXTERNAL_IDS = {
  ga: "spincity-autopilot-ga",
  vip: "spincity-autopilot-vip",
  vault: "spincity-autopilot-vault",
  accelerator: "spincity-autopilot-accelerator",
} as const satisfies Record<AcademyDirectTicketTier, string>;

export function paddleGatewayCredentials(environment: PaddleEnvironment, env: Env = process.env) {
  const lovableKey = env.LOVABLE_API_KEY;
  const connectionKey =
    env[environment === "sandbox" ? "PADDLE_SANDBOX_API_KEY" : "PADDLE_LIVE_API_KEY"];
  return lovableKey && connectionKey ? { lovableKey, connectionKey } : null;
}

export function paddleWebhookSecret(environment: PaddleEnvironment, env: Env = process.env) {
  return env[
    environment === "sandbox" ? "PAYMENTS_SANDBOX_WEBHOOK_SECRET" : "PAYMENTS_LIVE_WEBHOOK_SECRET"
  ];
}

export function paddleCheckoutConfiguration(env: Env = process.env) {
  if (env.ACADEMY_PADDLE_CHECKOUT_ENABLED !== "true") return null;
  const clientToken =
    env.VITE_PAYMENTS_CLIENT_TOKEN ??
    (env === process.env ? import.meta.env?.VITE_PAYMENTS_CLIENT_TOKEN : undefined);
  if (!clientToken || !/^(test|live)_[a-zA-Z0-9]{8,}$/.test(clientToken)) return null;
  const environment = clientToken.startsWith("test_") ? "sandbox" : "live";
  if (!paddleGatewayCredentials(environment, env) || !paddleWebhookSecret(environment, env))
    return null;
  const origin = env.ACADEMY_PADDLE_PUBLIC_ORIGIN;
  if (!origin) return null;
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:" || origin !== url.origin) return null;
  } catch {
    return null;
  }
  if (
    environment === "live" &&
    (env.VITE_SUMMIT_LEGAL_READY !== "true" ||
      env.ACADEMY_PAID_ACCESS_ENABLED !== "true" ||
      env.ACADEMY_ACCESS_CODES_ENABLED !== "true" ||
      env.ACADEMY_EMAIL_TICKETS_ENABLED !== "true" ||
      env.ACADEMY_ACCESS_EMAIL_ENABLED !== "true" ||
      (env.ACADEMY_ACCESS_CODE_SECRET?.length ?? 0) < 32 ||
      !env.SUPABASE_URL ||
      !env.SUPABASE_SERVICE_ROLE_KEY ||
      !nativeEmailReady(env))
  )
    return null;
  return { environment, clientToken, successUrl: `${origin}/redeem?checkout=complete` } as const;
}

export function paddleTermsFor(tier: AcademyDirectTicketTier, env: Env = process.env) {
  return accessTermsFor(tier, {
    ACADEMY_ACCESS_TERMS_JSON: env.ACADEMY_PADDLE_ACCESS_TERMS_JSON,
    ACADEMY_ACCELERATOR_ENDS_AT: env.ACADEMY_PADDLE_ACCELERATOR_ENDS_AT,
  });
}

export function paddleOfferTerms(tier: AcademyDirectTicketTier, env: Env = process.env) {
  const terms = paddleTermsFor(tier, env);
  const summitTerms = tier === "accelerator" ? paddleTermsFor("vault", env) : terms;
  if (!terms || !summitTerms) return null;
  if (terms.programmeEndsAt && Date.parse(terms.programmeEndsAt) <= Date.now()) return null;
  return { terms, summitTerms };
}

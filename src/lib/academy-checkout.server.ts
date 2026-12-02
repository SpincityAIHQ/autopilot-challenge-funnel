import { paddleCheckoutConfiguration, paddleOfferTerms } from "./academy-paddle-config.server";
import { paddleGateway, resolveNativePaddlePrice } from "./academy-paddle-payments.server";
import {
  ACADEMY_DIRECT_TICKET_PRICES,
  type AcademyDirectTicketTier,
} from "./academy-ticket-catalogue";

/**
 * Legacy store handoffs remain retired. Direct checkout uses Lovable Payments.
 */
export function academyCheckoutUrl(
  _tier: string,
  _env: Record<string, string | undefined> = process.env,
): string | null {
  return null;
}

export type AcademyPaddleOffer = {
  priceId: string;
  amountCents: number;
  currency: "USD";
  accessHours: number;
  summitAccessHours: number;
  programmeEndsAt: string | null;
  testMode: boolean;
};

/** Reuse the existing private administrator session for Paddle sandbox checkout. */
async function academyPaddleOwnerSession() {
  const owners = (process.env.SUMMIT_OWNER_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (!owners.length) return false;
  try {
    const [{ getCookie }, { hashToken }, { supabaseAdmin }] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("./access-tokens.server"),
      import("@/integrations/supabase/client.server"),
    ]);
    const token = getCookie("summit_rs");
    if (!token || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return false;
    const { data, error } = await supabaseAdmin
      .from("resource_sessions")
      .select("buyer_email,issued_scopes")
      .eq("session_hash", hashToken(token))
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    return (
      !error &&
      Boolean(
        data?.issued_scopes.includes("owner") && owners.includes(data.buyer_email.toLowerCase()),
      )
    );
  } catch {
    return false;
  }
}

/** Native provider Price IDs and the public client token are safe checkout inputs. */
export async function academyPaddleOffers(env: Record<string, string | undefined> = process.env) {
  const unavailable = {
    ga: null,
    vip: null,
    vault: null,
    accelerator: null,
    clientToken: null,
    successUrl: null,
  };
  const config = paddleCheckoutConfiguration(env);
  if (!config || (config.environment === "sandbox" && !(await academyPaddleOwnerSession())))
    return unavailable;
  const testMode = config.environment === "sandbox";
  const read = paddleGateway(config.environment, globalThis.fetch, env);
  async function offer(tier: AcademyDirectTicketTier): Promise<AcademyPaddleOffer | null> {
    const terms = paddleOfferTerms(tier, env);
    if (!terms) return null;
    try {
      const priceId = await resolveNativePaddlePrice(tier, read);
      if (!priceId) return null;
      return {
        priceId,
        amountCents: ACADEMY_DIRECT_TICKET_PRICES[tier],
        currency: "USD",
        accessHours: terms.terms.hours,
        summitAccessHours: terms.summitTerms.hours,
        programmeEndsAt: terms.terms.programmeEndsAt,
        testMode,
      };
    } catch {
      return null;
    }
  }
  const [ga, vip, vault, accelerator] = await Promise.all([
    offer("ga"),
    offer("vip"),
    offer("vault"),
    offer("accelerator"),
  ]);
  return ga || vip || vault || accelerator
    ? {
        ga,
        vip,
        vault,
        accelerator,
        clientToken: config.clientToken,
        successUrl: config.successUrl,
      }
    : unavailable;
}

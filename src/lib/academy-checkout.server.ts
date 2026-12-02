import {
  stripeCheckoutConfiguration,
  stripeCheckoutTicket,
  type StripeTicketTier,
} from "./academy-stripe-config.server";

/**
 * Legacy GET handoffs remain retired. Direct checkout uses a same-origin POST.
 */
export function academyCheckoutUrl(
  _tier: string,
  _env: Record<string, string | undefined> = process.env,
): string | null {
  return null;
}

export type AcademyStripeOffer = {
  amountCents: number;
  currency: "USD";
  accessHours: number;
  summitAccessHours: number;
  programmeEndsAt: string | null;
  testMode: boolean;
};

/** Reuse the existing private administrator session for Stripe sandbox checkout. */
export async function academyStripeOwnerSession() {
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

/** Public checkout loader data. Price identifiers and credentials stay server-side. */
export async function academyStripeOffers(env: Record<string, string | undefined> = process.env) {
  const config = stripeCheckoutConfiguration(env);
  if (!config || (!config.live && !(await academyStripeOwnerSession())))
    return { ga: null, vip: null, vault: null, accelerator: null };
  const testMode = !config.live;
  function offer(tier: StripeTicketTier): AcademyStripeOffer | null {
    const ticket = stripeCheckoutTicket(tier, env);
    if (!ticket) return null;
    return {
      amountCents: ticket.amountCents,
      currency: "USD",
      accessHours: ticket.terms.hours,
      summitAccessHours: ticket.summitTerms.hours,
      programmeEndsAt: ticket.terms.programmeEndsAt,
      testMode,
    };
  }
  return {
    ga: offer("ga"),
    vip: offer("vip"),
    vault: offer("vault"),
    accelerator: offer("accelerator"),
  };
}

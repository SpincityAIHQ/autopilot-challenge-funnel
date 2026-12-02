import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { explicitProgrammeEnd } from "./academy-access-terms.server";
import { academyStripeOwnerSession } from "./academy-checkout.server";
import { readLimitedBody } from "./academy-http.server";
import {
  stripeCheckoutConfiguration,
  stripeCheckoutTicket,
  stripeCredentials,
  stripePriceId,
  stripeTicketAmount,
  stripeWebhookSecret,
  type StripeTicket,
  type StripeTicketTerms,
  type StripeTicketTier,
} from "./academy-stripe-config.server";
import { consumeRateLimit } from "./rate-limit";
import { ACADEMY_DIRECT_TICKET_TIERS } from "./academy-ticket-catalogue";

const SOURCE = "spincity-autopilot-ticket-v1";
const SESSION_ID = /^cs_(live|test)_[a-zA-Z0-9]{1,180}$/;
const PAYMENT_ID = /^pi_[a-zA-Z0-9]{1,100}$/;
const CHARGE_ID = /^ch_[a-zA-Z0-9]{1,100}$/;
const EVENT_ID = /^evt_[a-zA-Z0-9]{1,100}$/;
const NO_STORE = { "Cache-Control": "no-store" };
const termsSchema = z.object({
  hours: z.number().int().min(1).max(87600),
  version: z.string().min(1).max(100),
  programmeEndsAt: z.string().nullable(),
});
const orderSchema = z.object({
  reference: z.string().uuid(),
  tier: z.enum(ACADEMY_DIRECT_TICKET_TIERS),
  priceId: z.custom<string>(stripePriceId),
  amountCents: z.custom<number>(stripeTicketAmount),
  live: z.boolean(),
});
const checkoutTermsSchema = z.object({ summit: termsSchema, accelerator: termsSchema.optional() });

type Credentials = NonNullable<ReturnType<typeof stripeCredentials>>;
type Json = Record<string, unknown>;

const asObject = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
const matches = (value: unknown, pattern: RegExp): value is string =>
  typeof value === "string" && pattern.test(value);
const sessionIdMatchesMode = (id: unknown, live: boolean): id is string =>
  matches(id, SESSION_ID) && id.startsWith(live ? "cs_live_" : "cs_test_");
function digest(secret: string, value: string) {
  return createHmac("sha256", secret).update(value).digest();
}
function equalDigest(expected: Buffer, received: unknown) {
  return (
    matches(received, /^[a-f0-9]{64}$/i) && timingSafeEqual(expected, Buffer.from(received, "hex"))
  );
}

export function stripeTicketMetadata(
  ticket: StripeTicket,
  credentials: Credentials,
  reference: string,
) {
  const order = JSON.stringify({
    reference,
    tier: ticket.tier,
    priceId: ticket.priceId,
    amountCents: ticket.amountCents,
    live: credentials.live,
  });
  const terms = JSON.stringify({
    summit: ticket.summitTerms,
    ...(ticket.tier === "accelerator" ? { accelerator: ticket.terms } : {}),
  });
  if (order.length > 500 || terms.length > 500) throw new Error("STRIPE_TICKET_METADATA_TOO_LONG");
  return {
    academy_source: SOURCE,
    academy_order: order,
    academy_terms: terms,
    academy_signature: digest(credentials.ticketSecret, `${SOURCE}\n${order}\n${terms}`).toString(
      "hex",
    ),
  };
}

/** Checkout-time price and terms remain verifiable after the catalogue changes. */
function stripeTicketFromSession(session: Json, credentials: Credentials) {
  const data = asObject(session.metadata);
  const order = data.academy_order;
  const terms = data.academy_terms;
  if (
    data.academy_source !== SOURCE ||
    typeof order !== "string" ||
    typeof terms !== "string" ||
    !equalDigest(
      digest(credentials.ticketSecret, `${SOURCE}\n${order}\n${terms}`),
      data.academy_signature,
    )
  )
    throw new Error("STRIPE_TICKET_SIGNATURE_INVALID");
  const ticket = orderSchema.parse(JSON.parse(order));
  const { summit, accelerator } = checkoutTermsSchema.parse(JSON.parse(terms));
  if (
    ticket.live !== credentials.live ||
    ticket.reference !== session.client_reference_id ||
    summit.programmeEndsAt !== null ||
    Boolean(accelerator) !== (ticket.tier === "accelerator") ||
    (accelerator && !explicitProgrammeEnd(accelerator.programmeEndsAt ?? undefined))
  )
    throw new Error("STRIPE_TICKET_TERMS_INVALID");
  return { ...ticket, summit, accelerator };
}

function stripeReader(credentials: Credentials, fetchImpl: typeof fetch = globalThis.fetch) {
  return async function stripe(
    path: string,
    body?: URLSearchParams,
    idempotencyKey?: string,
  ): Promise<Json> {
    const response = await fetchImpl(`https://api.stripe.com/v1${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${credentials.secretKey}`,
        ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error("STRIPE_API_UNAVAILABLE");
    return asObject(await response.json());
  };
}

function oneTimeUsdPrice(
  price: Json,
  ticket: { priceId: string; amountCents: number },
  live: boolean,
) {
  return (
    price.id === ticket.priceId &&
    price.livemode === live &&
    price.type === "one_time" &&
    price.currency === "usd" &&
    price.unit_amount === ticket.amountCents &&
    price.billing_scheme === "per_unit"
  );
}

export async function createStripeHostedCheckout(
  ticket: StripeTicket,
  config: Credentials & { origin: string },
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<string> {
  const stripe = stripeReader(config, fetchImpl);
  const price = await stripe(`/prices/${ticket.priceId}`);
  if (price.active !== true || !oneTimeUsdPrice(price, ticket, config.live))
    throw new Error("STRIPE_PRICE_MISMATCH");
  const reference = randomUUID();
  const body = new URLSearchParams({
    mode: "payment",
    ui_mode: "hosted",
    currency: "usd",
    "payment_method_types[0]": "card",
    "line_items[0][price]": ticket.priceId,
    "line_items[0][quantity]": "1",
    success_url: `${config.origin}/redeem?checkout=complete`,
    cancel_url: `${config.origin}/checkout?status=canceled`,
    client_reference_id: reference,
    "payment_intent_data[metadata][academy_source]": SOURCE,
  });
  if (ticket.tier === "accelerator") {
    const now = Math.floor(Date.now() / 1_000);
    const cohortEnds = Math.floor(Date.parse(ticket.terms.programmeEndsAt ?? "") / 1_000);
    if (!(cohortEnds > now + 31 * 60)) throw new Error("STRIPE_COHORT_PAUSED");
    body.set("expires_at", String(Math.min(cohortEnds - 30, now + 23 * 60 * 60)));
  }
  for (const [key, value] of Object.entries(stripeTicketMetadata(ticket, config, reference))) {
    body.set(`metadata[${key}]`, value);
  }
  const session = await stripe("/checkout/sessions", body, `${SOURCE}:${reference}`);
  if (
    !sessionIdMatchesMode(session.id, config.live) ||
    session.livemode !== config.live ||
    session.mode !== "payment" ||
    session.status !== "open" ||
    session.client_reference_id !== reference ||
    session.currency !== "usd" ||
    session.amount_total !== ticket.amountCents ||
    typeof session.url !== "string"
  )
    throw new Error("STRIPE_CHECKOUT_MISMATCH");
  stripeTicketFromSession(session, config);
  const url = new URL(session.url);
  if (
    url.origin !== "https://checkout.stripe.com" ||
    url.username ||
    url.password ||
    !url.pathname.split("/").includes(session.id)
  )
    throw new Error("STRIPE_CHECKOUT_URL_INVALID");
  return url.href;
}

function checkoutRedirect(location: string) {
  return new Response(null, { status: 303, headers: { ...NO_STORE, Location: location } });
}

export async function handleStripeCheckout(request: Request, tier: string) {
  const config = stripeCheckoutConfiguration();
  const ticket = stripeCheckoutTicket(tier);
  if (!config || !ticket) return checkoutRedirect("/checkout?status=unavailable");
  if (request.headers.get("origin") !== config.origin) {
    return new Response("Forbidden", { status: 403, headers: NO_STORE });
  }
  try {
    if (!config.live && !(await academyStripeOwnerSession()))
      return checkoutRedirect("/checkout?status=unavailable");
    const type = request.headers.get("content-type")?.split(";")[0];
    const form =
      type === "application/x-www-form-urlencoded"
        ? new URLSearchParams(await readLimitedBody(request, 2_048))
        : null;
    const acknowledgement = form?.getAll("acceptedPolicies");
    if (acknowledgement?.length !== 1 || acknowledgement[0] !== "on")
      return checkoutRedirect("/checkout?status=policy");
    const rate = await consumeRateLimit(
      request,
      "summit-stripe-checkout",
      6,
      60,
      process.env.RATE_LIMIT_HMAC_SECRET ?? "",
    );
    if (!rate.ok) return checkoutRedirect("/checkout?status=unavailable");
    return checkoutRedirect(await createStripeHostedCheckout(ticket, config));
  } catch {
    return checkoutRedirect("/checkout?status=unavailable");
  }
}

export function verifyStripeWebhook(
  raw: string,
  header: string | null,
  secret: string,
  now = Date.now(),
) {
  if (!header || header.length > 2_048 || !secret) return false;
  const entries = header.split(",").map((value) => value.trim().split("="));
  const timestamps = entries.filter(([key]) => key === "t");
  const timestamp = timestamps[0]?.[1];
  if (timestamps.length !== 1 || !matches(timestamp, /^\d{1,12}$/)) return false;
  if (Math.abs(now - Number(timestamp) * 1_000) > 300_000) return false;
  const expected = digest(secret, `${timestamp}.${raw}`);
  return entries.some(([key, value]) => key === "v1" && equalDigest(expected, value));
}

export function evaluateStripeTicket(
  session: Json,
  lineItems: Json,
  payment: Json,
  charge: Json,
  disputes: Json,
  credentials: Credentials,
) {
  const signed = stripeTicketFromSession(session, credentials);
  const line = asObject(Array.isArray(lineItems.data) ? lineItems.data[0] : null);
  const emailValue = asObject(session.customer_details).email;
  const email = typeof emailValue === "string" ? emailValue.trim().toLowerCase() : "";
  if (
    !sessionIdMatchesMode(session.id, credentials.live) ||
    session.livemode !== credentials.live ||
    session.mode !== "payment" ||
    session.status !== "complete" ||
    session.currency !== "usd" ||
    session.amount_total !== signed.amountCents ||
    !Number.isInteger(session.created) ||
    Number(session.created) <= 0 ||
    !Array.isArray(lineItems.data) ||
    lineItems.data.length !== 1 ||
    lineItems.has_more !== false ||
    line.quantity !== 1 ||
    line.amount_total !== signed.amountCents ||
    line.currency !== "usd" ||
    !oneTimeUsdPrice(asObject(line.price), signed, credentials.live) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    !matches(payment.id, PAYMENT_ID) ||
    payment.id !== session.payment_intent ||
    payment.livemode !== credentials.live ||
    payment.status !== "succeeded" ||
    payment.currency !== "usd" ||
    payment.amount !== signed.amountCents ||
    payment.amount_received !== signed.amountCents ||
    !matches(charge.id, CHARGE_ID) ||
    charge.id !== payment.latest_charge ||
    charge.payment_intent !== payment.id ||
    charge.livemode !== credentials.live ||
    charge.paid !== true ||
    charge.captured !== true ||
    charge.status !== "succeeded" ||
    charge.currency !== "usd" ||
    charge.amount !== signed.amountCents ||
    !Number.isInteger(charge.amount_refunded) ||
    Number(charge.amount_refunded) < 0 ||
    Number(charge.amount_refunded) > signed.amountCents ||
    charge.refunded !== (charge.amount_refunded === signed.amountCents) ||
    typeof charge.disputed !== "boolean" ||
    !Array.isArray(disputes.data) ||
    typeof disputes.has_more !== "boolean" ||
    (disputes.has_more && !disputes.data.length) ||
    disputes.data.some((value) => {
      const dispute = asObject(value);
      return dispute.charge !== charge.id || dispute.livemode !== credentials.live;
    })
  )
    throw new Error("STRIPE_PAYMENT_NOT_VERIFIED");
  const disputed = charge.disputed || disputes.data.length > 0;
  const status = charge.refunded
    ? "REFUNDED"
    : disputed
      ? "DISPUTED"
      : charge.amount_refunded
        ? "PARTIALLY_REFUNDED"
        : "PAID";
  if (status === "PAID" && session.payment_status !== "paid")
    throw new Error("STRIPE_PAYMENT_NOT_VERIFIED");
  const priority = { PAID: 0, PARTIALLY_REFUNDED: 1, DISPUTED: 2, REFUNDED: 3 }[status];
  const terms: Partial<Record<StripeTicketTier, StripeTicketTerms>> = {
    [signed.tier === "accelerator" ? "vault" : signed.tier]: signed.summit,
    ...(signed.accelerator ? { accelerator: signed.accelerator } : {}),
  };
  return {
    id: `stripe:${session.id}`,
    email,
    status,
    // Provider creation time is immutable. Terminal states take precedence even if
    // an earlier paid read finishes after a refund/dispute read on another worker.
    updatedAt: new Date(Number(session.created) * 1_000 + priority).toISOString(),
    needsReview: status === "PARTIALLY_REFUNDED" || status === "DISPUTED",
    terms,
    lines: Object.keys(terms).map((tier) => ({
      id: `stripe:${tier}`,
      variantId: signed.priceId,
      tier,
      quantity: 1,
      active: status === "PAID",
    })),
  };
}

export async function reconcileStripeOrder(orderId: string) {
  const credentials = stripeCredentials();
  const sessionId = orderId.startsWith("stripe:") ? orderId.slice(7) : null;
  if (!credentials?.live || !sessionIdMatchesMode(sessionId, true))
    throw new Error("STRIPE_ORDER_UNCONFIGURED");
  const stripe = stripeReader(credentials);
  const session = await stripe(`/checkout/sessions/${sessionId}`);
  if (session.id !== sessionId || !matches(session.payment_intent, PAYMENT_ID))
    throw new Error("STRIPE_SESSION_NOT_VERIFIED");
  const [payment, lineItems] = await Promise.all([
    stripe(`/payment_intents/${session.payment_intent}`),
    stripe(`/checkout/sessions/${sessionId}/line_items?limit=2`),
  ]);
  if (!matches(payment.latest_charge, CHARGE_ID)) throw new Error("STRIPE_CHARGE_MISSING");
  const [charge, disputes] = await Promise.all([
    stripe(`/charges/${payment.latest_charge}`),
    stripe(`/disputes?charge=${payment.latest_charge}&limit=1`),
  ]);
  const snapshot = evaluateStripeTicket(session, lineItems, payment, charge, disputes, credentials);
  const { academyDb } = await import("./academy.server");
  const saved = await academyDb().rpc("academy_reconcile_order", {
    p_order: snapshot.id,
    p_email: snapshot.email,
    p_updated: snapshot.updatedAt,
    p_status: snapshot.status,
    p_review: snapshot.needsReview,
    p_lines: snapshot.lines,
  });
  if (saved.error) throw new Error("STRIPE_RECONCILIATION_NOT_SAVED");
  if (saved.data === true && snapshot.status === "PAID") {
    const { ensureOrderCodes } = await import("./academy-access.server");
    await ensureOrderCodes(snapshot.id, (tier) => snapshot.terms[tier as StripeTicketTier] ?? null);
  }
  return { ok: true, needsReview: snapshot.needsReview };
}

const CHECKOUT_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
]);
const PAYMENT_STATE_EVENTS = new Set([
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
]);

export async function handleStripePaymentWebhook(request: Request) {
  // Webhook processing stays enabled when the sales switch is turned off, so older
  // orders still get refund and dispute updates.
  const credentials = stripeCredentials();
  const secret = stripeWebhookSecret();
  if (!credentials || !secret)
    return new Response("Not configured", { status: 503, headers: NO_STORE });
  let raw: string;
  try {
    raw = await readLimitedBody(request, 512_000);
  } catch {
    return new Response("Payload too large", { status: 413, headers: NO_STORE });
  }
  if (!verifyStripeWebhook(raw, request.headers.get("stripe-signature"), secret))
    return new Response("Invalid signature", { status: 401, headers: NO_STORE });
  let event: Json;
  try {
    event = asObject(JSON.parse(raw));
  } catch {
    return new Response("Invalid body", { status: 400, headers: NO_STORE });
  }
  if (
    !matches(event.id, EVENT_ID) ||
    typeof event.type !== "string" ||
    event.livemode !== credentials.live ||
    event.account != null
  )
    return new Response("Invalid event", { status: 400, headers: NO_STORE });
  // This app database holds production entitlements. Test events never write to it.
  if (!credentials.live)
    return new Response("Test event accepted without provisioning access", { headers: NO_STORE });
  const object = asObject(asObject(event.data).object);
  let sessionId: string;
  try {
    if (CHECKOUT_EVENTS.has(event.type)) {
      if (asObject(object.metadata).academy_source !== SOURCE)
        return new Response("Ignored", { headers: NO_STORE });
      if (!sessionIdMatchesMode(object.id, true))
        return new Response("Invalid session", { status: 400, headers: NO_STORE });
      stripeTicketFromSession(object, credentials);
      sessionId = object.id;
    } else if (PAYMENT_STATE_EVENTS.has(event.type)) {
      const stripe = stripeReader(credentials);
      let paymentId = object.payment_intent;
      if (!matches(paymentId, PAYMENT_ID) && matches(object.charge, CHARGE_ID)) {
        const charge = await stripe(`/charges/${object.charge}`);
        if (charge.id !== object.charge || charge.livemode !== true)
          throw new Error("STRIPE_CHARGE_LOOKUP_INVALID");
        paymentId = charge.payment_intent;
      }
      if (!matches(paymentId, PAYMENT_ID)) return new Response("Ignored", { headers: NO_STORE });
      const result = await stripe(`/checkout/sessions?payment_intent=${paymentId}&limit=2`);
      if (!Array.isArray(result.data) || result.has_more !== false)
        throw new Error("STRIPE_SESSION_LOOKUP_INVALID");
      const sessions = result.data
        .map(asObject)
        .filter((value) => asObject(value.metadata).academy_source === SOURCE);
      if (!sessions.length) return new Response("Ignored", { headers: NO_STORE });
      if (sessions.length !== 1 || !sessionIdMatchesMode(sessions[0].id, true))
        throw new Error("STRIPE_SESSION_LOOKUP_INVALID");
      stripeTicketFromSession(sessions[0], credentials);
      sessionId = sessions[0].id;
    } else {
      return new Response("Ignored", { headers: NO_STORE });
    }
    const { academyDb } = await import("./academy.server");
    const saved = await academyDb()
      .from("academy_commerce_receipts")
      .upsert(
        {
          event_id: `stripe:${event.id}`,
          order_id: `stripe:${sessionId}`,
          topic: `stripe/${event.type}`,
        },
        { onConflict: "event_id", ignoreDuplicates: true },
      );
    if (saved.error) throw new Error("STRIPE_RECEIPT_NOT_SAVED");
    return new Response("Recorded", { headers: NO_STORE });
  } catch {
    return new Response("Payment verification unavailable", { status: 503, headers: NO_STORE });
  }
}

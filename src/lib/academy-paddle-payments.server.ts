import { createHmac, timingSafeEqual } from "node:crypto";
import { readLimitedBody } from "./academy-http.server";
import { paddleOfferByPrice } from "./paddle-offers";
import { GATEWAY_BASE_URL, type PaddleEnv } from "./paddle.server";

/**
 * Payments for the Summit offers.
 *
 * The webhook only proves that the provider wants us to look at a transaction:
 * it is signature-checked, then stored as a durable receipt. The grant decision
 * is made later from a provider API readback alone, and is handed to the same
 * `academy_reconcile_order` path every other provider uses. Webhook bodies and
 * browser claims never enter the grant decision.
 */
type Json = Record<string, unknown>;
export type PaddleOrderSnapshot = {
  id: string; email: string; updatedAt: string; status: string; needsReview: boolean;
  lines: { id: string; variantId: string; tier: string; quantity: number; active: boolean }[];
};

const transactionId = /^txn_[a-z0-9]{20,40}$/;
const eventIdPattern = /^evt_[a-z0-9]{20,40}$/;
const SIGNATURE_TOLERANCE_SECONDS = 300;
export const PADDLE_TOPICS = new Set([
  "transaction.paid",
  "transaction.completed",
  "transaction.updated",
  "transaction.canceled",
  "transaction.past_due",
  "adjustment.created",
  "adjustment.updated",
]);

function object(value: unknown): Json {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("PADDLE_RESPONSE_REQUIRES_REVIEW");
  return value as Json;
}
function txn(value: unknown): string {
  if (typeof value !== "string" || !transactionId.test(value)) throw new Error("PADDLE_INVALID_TRANSACTION");
  return value;
}
function stamp(value: unknown): number {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new Error("PADDLE_INVALID_UPDATE_TIME");
  return Date.parse(value);
}
/** The provider sends money as integer strings in the lowest denomination. */
function cents(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,12}$/.test(value)) return null;
  return Number(value);
}
/**
 * The human-readable ID the app gave a price when it was created. The provider
 * returns it as `import_meta.external_id`; the camelCase spelling is accepted
 * too so a response that has already been normalised still matches.
 */
function externalId(value: Json): string | null {
  const meta = value.import_meta ?? value.importMeta;
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return null;
  const id = (meta as Json).external_id ?? (meta as Json).externalId;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

/**
 * Credentials for one environment. The test account is tried first in user
 * flows, the live account only in the published app; a missing key fails closed.
 */
export function paddlePaymentConfiguration(
  environment: PaddleEnv,
  env: Record<string, string | undefined> = process.env,
) {
  const apiKey = (environment === "sandbox" ? env.PADDLE_SANDBOX_API_KEY : env.PADDLE_LIVE_API_KEY)?.trim();
  const secret = (environment === "sandbox" ? env.PAYMENTS_SANDBOX_WEBHOOK_SECRET : env.PAYMENTS_LIVE_WEBHOOK_SECRET)?.trim();
  if (!apiKey || apiKey.length < 20 || !secret || secret.length < 20) throw new Error("PADDLE_PAYMENTS_NOT_CONFIGURED");
  return { apiKey, secret, environment, apiBase: GATEWAY_BASE_URL };
}

/** Verifies `Paddle-Signature: ts=...;h1=...` over `${ts}:${rawBody}`. */
export function verifyPaddleSignature(raw: string, header: string | null, secret: string, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!header || header.length > 1000 || secret.length < 20) return false;
  let ts = "";
  const hashes: string[] = [];
  for (const part of header.split(";")) {
    const [key, value] = part.split("=", 2).map((s) => s?.trim() ?? "");
    if (key === "ts") ts = value;
    else if (key === "h1" && /^[a-f0-9]{64}$/.test(value)) hashes.push(value);
  }
  if (!/^\d{9,11}$/.test(ts) || !hashes.length) return false;
  if (Math.abs(nowSeconds - Number(ts)) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${ts}:${raw}`).digest();
  return hashes.some((h) => {
    const received = Buffer.from(h, "hex");
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}

/** Pure grant decision from a transaction read back from the provider (with `include=customer`). */
export function evaluatePaddleTransaction(value: unknown, config: { environment: PaddleEnv }): PaddleOrderSnapshot {
  const tx = object(value), id = txn(tx.id);
  const updated = stamp(tx.updated_at);
  const customer = tx.customer && typeof tx.customer === "object" ? object(tx.customer) : {};
  const email = typeof customer.email === "string" ? customer.email.trim().toLowerCase() : "";
  let review = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254;
  review ||= customer.id !== undefined && customer.id !== tx.customer_id;
  // Only one-time USD purchases sold from this site are eligible; test money never grants.
  review ||= config.environment !== "live" || tx.currency_code !== "USD" || Boolean(tx.subscription_id);
  const items = Array.isArray(tx.items) ? tx.items : [];
  review ||= !items.length || items.length > 10;
  const seen = new Set<string>();
  const lines: PaddleOrderSnapshot["lines"] = [];
  for (const raw of items.slice(0, 10)) {
    const item = object(raw), price = object(item.price);
    const offer = paddleOfferByPrice(externalId(price) ?? price.id);
    if (!offer) { review = true; continue; }
    if (seen.has(offer.priceId)) { review = true; continue; }
    seen.add(offer.priceId);
    const unit = price.unit_price && typeof price.unit_price === "object" ? object(price.unit_price) : {};
    review ||= item.quantity !== 1 || cents(unit.amount) !== offer.amountCents || unit.currency_code !== "USD";
    // Delivered outside this site: keep the paid order visible to the team, activate nothing here.
    if (offer.fulfilledByTeam) { review = true; continue; }
    offer.tiers.forEach((tier, index) => {
      lines.push({
        id: `paddle:${offer.priceId}${index ? `:${tier}` : ""}`,
        variantId: `paddle:${offer.priceId}`,
        tier,
        quantity: 1,
        active: false,
      });
    });
  }
  const details = tx.details && typeof tx.details === "object" ? object(tx.details) : {};
  const totals = details.totals && typeof details.totals === "object" ? object(details.totals) : {};
  const adjusted = details.adjusted_totals && typeof details.adjusted_totals === "object" ? object(details.adjusted_totals) : totals;
  const grand = cents(totals.grand_total), adjustedGrand = cents(adjusted.grand_total);
  review ||= grand === null || adjustedGrand === null || grand <= 0 || adjustedGrand > grand;
  let status = "UNVERIFIED";
  if (grand !== null && adjustedGrand !== null && grand > 0) {
    if (adjustedGrand === 0) status = "REFUNDED";
    else if (adjustedGrand < grand) status = "PARTIALLY_REFUNDED";
    else if (tx.status === "completed" || tx.status === "paid") status = "PAID";
  }
  review ||= status !== "PAID";
  for (const line of lines) line.active = status === "PAID" && !review;
  return { id: `paddle:${id}`, email, updatedAt: new Date(updated).toISOString(), status, needsReview: review, lines };
}

export function createPaddlePaymentReader(
  environment: PaddleEnv,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  const config = paddlePaymentConfiguration(environment, env);
  const lovableApiKey = env.LOVABLE_API_KEY?.trim() ?? "";
  return {
    secret: config.secret,
    environment: config.environment,
    async transaction(id: string) {
      txn(id);
      const response = await fetchImpl(`${config.apiBase}/transactions/${id}?include=customer`, {
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "X-Connection-Api-Key": config.apiKey,
          "Lovable-API-Key": lovableApiKey,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error("PADDLE_READBACK_UNAVAILABLE");
      // Provider responses stay server-only; errors never echo bodies or credentials.
      const raw = await readLimitedBody(new Request("https://internal.invalid", { method: "POST", body: response.body, duplex: "half" } as RequestInit), 500000);
      let body: Json;
      try { body = object(JSON.parse(raw)); } catch { throw new Error("PADDLE_RESPONSE_INVALID"); }
      const data = object(body.data);
      if (data.id !== id) throw new Error("PADDLE_WRONG_TRANSACTION");
      return data;
    },
    async order(id: string) {
      return evaluatePaddleTransaction(await this.transaction(id), { environment: config.environment });
    },
  };
}

export async function reconcilePaddleOrder(namespacedId: string) {
  const parts = namespacedId.split(":");
  if (parts.length !== 2 || parts[0] !== "paddle") throw new Error("PADDLE_INVALID_ORDER_NAMESPACE");
  const id = txn(parts[1]);
  // A durable receipt does not record which account it came from, so the live
  // account is read first and the test account second. Test money never grants
  // access, so a test transaction that lands here is recorded for review.
  let snapshot: PaddleOrderSnapshot | null = null;
  let lastError: unknown = null;
  for (const environment of ["live", "sandbox"] as const) {
    try {
      snapshot = await createPaddlePaymentReader(environment).order(id);
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!snapshot) throw lastError instanceof Error ? lastError : new Error("PADDLE_READBACK_UNAVAILABLE");
  const { academyDb } = await import("./academy.server");
  const result = await academyDb().rpc("academy_reconcile_order", {
    p_order: snapshot.id, p_email: snapshot.email, p_updated: snapshot.updatedAt,
    p_status: snapshot.status, p_review: snapshot.needsReview, p_lines: snapshot.lines,
  });
  if (result.error) throw new Error("RECONCILIATION_NOT_SAVED");
  if (result.data === true) {
    const { ensureOrderCodes } = await import("./academy-access.server");
    await ensureOrderCodes(snapshot.id);
  }
  return { ok: true, needsReview: snapshot.needsReview };
}

/** Transaction reference named by a signed notification, or null when the topic is not ours. */
export function paddleNotificationReference(body: unknown): { eventId: string; topic: string; orderId: string } | null {
  const event = object(body);
  const topic = typeof event.event_type === "string" ? event.event_type : "";
  if (!PADDLE_TOPICS.has(topic)) return null;
  if (typeof event.event_id !== "string" || !eventIdPattern.test(event.event_id)) throw new Error("PADDLE_INVALID_EVENT");
  const data = object(event.data);
  const reference = topic.startsWith("adjustment.") ? data.transaction_id : data.id;
  return { eventId: `paddle:${event.event_id}`, topic: `paddle/${topic}`, orderId: `paddle:${txn(reference)}` };
}

export async function handlePaddleWebhook(request: Request, environment: PaddleEnv) {
  let config: ReturnType<typeof paddlePaymentConfiguration>;
  try { config = paddlePaymentConfiguration(environment); } catch { return new Response("Not configured", { status: 503 }); }
  let raw: string;
  try { raw = await readLimitedBody(request, 256000); } catch { return new Response("Payload too large", { status: 413 }); }
  if (!verifyPaddleSignature(raw, request.headers.get("paddle-signature"), config.secret))
    return new Response("Invalid signature", { status: 401 });
  let reference: ReturnType<typeof paddleNotificationReference>;
  try { reference = paddleNotificationReference(JSON.parse(raw)); } catch { return new Response("Invalid body", { status: 400 }); }
  if (!reference) return new Response("Ignored", { status: 200 });
  const { academyDb } = await import("./academy.server");
  const saved = await academyDb().from("academy_commerce_receipts").upsert(
    { event_id: reference.eventId, order_id: reference.orderId, topic: reference.topic },
    { onConflict: "event_id", ignoreDuplicates: true },
  );
  if (saved.error) return new Response("Unable to persist", { status: 503 });
  // A scheduler processes durable receipts; acknowledging this receipt does not claim access was granted.
  return new Response("Recorded", { status: 200 });
}

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  paddleGatewayCredentials,
  paddleTermsFor,
  paddleWebhookSecret,
  PADDLE_PRICE_EXTERNAL_IDS,
  type PaddleEnvironment,
} from "./academy-paddle-config.server";
import { readLimitedBody } from "./academy-http.server";
import {
  ACADEMY_DIRECT_TICKET_PRICES,
  ACADEMY_DIRECT_TICKET_TIERS,
  type AcademyDirectTicketTier,
} from "./academy-ticket-catalogue";

const TRANSACTION_ID = /^txn_[a-z0-9]{26}$/;
const CUSTOMER_ID = /^ctm_[a-z0-9]{26}$/;
const PRICE_ID = /^pri_[a-z0-9]{26}$/;
const ADJUSTMENT_ID = /^adj_[a-z0-9]{26}$/;
const LINE_ID = /^txnitm_[a-z0-9]{26}$/;
const EVENT_ID = /^evt_[a-z0-9]{26}$/;
const WEBHOOK_EVENTS = new Set([
  "transaction.completed",
  "adjustment.created",
  "adjustment.updated",
]);
const NO_STORE = { "Cache-Control": "no-store" };
const providerMoney = z
  .string()
  .regex(/^\d{1,12}$/)
  .transform(Number);
const priceSchema = z.object({
  id: z.string().regex(PRICE_ID),
  status: z.string().optional(),
  billing_cycle: z.unknown().refine((value) => value === null),
  unit_price: z.object({ amount: providerMoney, currency_code: z.literal("USD") }),
  unit_price_overrides: z.array(z.unknown()).optional(),
  import_meta: z.object({ external_id: z.string() }).nullable().optional(),
});
const transactionItemSchema = z.object({
  price: z
    .object({ import_meta: z.object({ external_id: z.string() }).nullable().optional() })
    .passthrough(),
});
const transactionHeaderSchema = z.object({
  id: z.string().regex(TRANSACTION_ID),
  items: z.array(transactionItemSchema),
});
const timeSchema = z.string().datetime({ offset: true });
const transactionSchema = transactionHeaderSchema.extend({
  status: z.literal("completed"),
  collection_mode: z.literal("automatic"),
  currency_code: z.literal("USD"),
  customer_id: z.string().regex(CUSTOMER_ID),
  subscription_id: z.null(),
  discount_id: z.null(),
  updated_at: timeSchema,
  items: z.array(z.object({ price: priceSchema, quantity: z.literal(1) })).length(1),
  details: z.object({
    line_items: z
      .array(
        z.object({
          id: z.string().regex(LINE_ID),
          price_id: z.string().regex(PRICE_ID),
          quantity: z.literal(1),
          totals: z.object({
            subtotal: providerMoney,
            tax: providerMoney,
            total: providerMoney,
            discount: providerMoney,
          }),
        }),
      )
      .length(1),
    totals: z.object({
      grand_total: providerMoney,
      credit: providerMoney,
      discount: providerMoney,
    }),
  }),
  payments: z.array(z.object({ status: z.string(), amount: providerMoney })),
});
const adjustmentSchema = z.object({
  id: z.string().regex(ADJUSTMENT_ID),
  transaction_id: z.string().regex(TRANSACTION_ID),
  customer_id: z.string().regex(CUSTOMER_ID),
  currency_code: z.literal("USD"),
  action: z.enum([
    "credit",
    "credit_reverse",
    "refund",
    "chargeback",
    "chargeback_reverse",
    "chargeback_warning",
    "chargeback_warning_reverse",
  ]),
  status: z.enum(["pending_approval", "approved", "rejected", "reversed"]),
  type: z.enum(["full", "partial"]),
  updated_at: timeSchema,
  items: z.array(
    z.object({
      item_id: z.string().regex(LINE_ID),
      type: z.enum(["full", "partial", "tax", "proration"]),
      amount: z
        .string()
        .regex(/^-?\d{1,12}$/)
        .transform(Number)
        .nullable()
        .optional(),
    }),
  ),
});

function externalPriceTier(id: string | undefined) {
  return ACADEMY_DIRECT_TICKET_TIERS.find((tier) => PADDLE_PRICE_EXTERNAL_IDS[tier] === id);
}

function matchesPrice(price: z.infer<typeof priceSchema>, tier: AcademyDirectTicketTier) {
  return (
    price.import_meta?.external_id === PADDLE_PRICE_EXTERNAL_IDS[tier] &&
    price.unit_price.amount === ACADEMY_DIRECT_TICKET_PRICES[tier] &&
    !price.unit_price_overrides?.length
  );
}

export function paddleGateway(
  environment: PaddleEnvironment,
  fetchImpl: typeof fetch = globalThis.fetch,
  env = process.env,
) {
  const credentials = paddleGatewayCredentials(environment, env);
  if (!credentials) throw new Error("PADDLE_CONNECTION_UNAVAILABLE");
  return async (path: string): Promise<unknown> => {
    const response = await fetchImpl(`https://connector-gateway.lovable.dev/paddle${path}`, {
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": credentials.lovableKey,
        "X-Connection-Api-Key": credentials.connectionKey,
      },
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error("PADDLE_CONNECTION_UNAVAILABLE");
    return response.json();
  };
}

export async function resolveNativePaddlePrice(
  tier: AcademyDirectTicketTier,
  read: (path: string) => Promise<unknown>,
) {
  const response = await read(
    `/prices?external_id=${encodeURIComponent(PADDLE_PRICE_EXTERNAL_IDS[tier])}`,
  );
  const { data } = z.object({ data: z.array(z.unknown()) }).parse(response);
  const prices = data.flatMap((row) => {
    const parsed = priceSchema.safeParse(row);
    return parsed.success && parsed.data.status === "active" && matchesPrice(parsed.data, tier)
      ? [parsed.data.id]
      : [];
  });
  return prices.length === 1 ? prices[0] : null;
}

export function verifyPaddleSignature(
  raw: string,
  header: string | null,
  secret: string,
  now = Date.now(),
) {
  if (!header || header.length > 2_048 || !secret) return false;
  const entries = header.split(";").map((entry) => entry.trim().split("="));
  const timestamps = entries.filter(([name]) => name === "ts");
  const stamp = timestamps[0]?.[1];
  if (
    timestamps.length !== 1 ||
    !stamp ||
    !/^\d{1,12}$/.test(stamp) ||
    Math.abs(now - Number(stamp) * 1_000) > 300_000
  )
    return false;
  const expected = createHmac("sha256", secret).update(`${stamp}:${raw}`).digest();
  return entries.some(
    ([key, value]) =>
      key === "h1" &&
      value &&
      /^[a-f0-9]{64}$/i.test(value) &&
      timingSafeEqual(expected, Buffer.from(value, "hex")),
  );
}

export function evaluatePaddleTicket(
  transactionValue: unknown,
  adjustmentValues: unknown[],
  customerValue: unknown,
) {
  const transaction = transactionSchema.parse(transactionValue);
  const item = transaction.items[0];
  const line = transaction.details.line_items[0];
  const total = transaction.details.totals;
  const tier = externalPriceTier(item.price.import_meta?.external_id);
  const customer = z
    .object({
      id: z.string().regex(CUSTOMER_ID),
      email: z.string().trim().toLowerCase().email().max(254),
    })
    .parse(customerValue);
  const captured = transaction.payments.filter((payment) => payment.status === "captured");
  if (
    !tier ||
    !matchesPrice(item.price, tier) ||
    line.price_id !== item.price.id ||
    customer.id !== transaction.customer_id ||
    line.totals.total <= 0 ||
    total.credit !== 0 ||
    total.discount !== 0 ||
    line.totals.discount !== 0 ||
    line.totals.total !== line.totals.subtotal + line.totals.tax ||
    (line.totals.subtotal !== item.price.unit_price.amount &&
      line.totals.total !== item.price.unit_price.amount) ||
    total.grand_total !== line.totals.total ||
    captured.length !== 1 ||
    captured[0].amount !== total.grand_total
  )
    throw new Error("PADDLE_PURCHASE_NOT_VERIFIED");

  let updatedAt = Date.parse(transaction.updated_at);
  const seen = new Set<string>();
  let adjustmentAmount = 0;
  let disputed = false;
  for (const raw of adjustmentValues) {
    const adjustment = adjustmentSchema.parse(raw);
    const { action, status } = adjustment;
    if (
      seen.has(adjustment.id) ||
      adjustment.transaction_id !== transaction.id ||
      adjustment.customer_id !== customer.id
    )
      throw new Error("PADDLE_ADJUSTMENT_NOT_VERIFIED");
    seen.add(adjustment.id);
    updatedAt = Math.max(updatedAt, Date.parse(adjustment.updated_at));
    if (status !== "approved") continue;
    if (action.startsWith("chargeback")) {
      disputed = true;
      continue;
    }
    if (action === "credit_reverse") {
      disputed = true;
      continue;
    }
    if (adjustment.type === "full") {
      adjustmentAmount += line.totals.total;
      continue;
    }
    if (!adjustment.items.length) throw new Error("PADDLE_ADJUSTMENT_NOT_VERIFIED");
    for (const item of adjustment.items) {
      if (item.item_id !== line.id || (item.type !== "full" && (item.amount ?? 0) <= 0))
        throw new Error("PADDLE_ADJUSTMENT_NOT_VERIFIED");
      adjustmentAmount += item.type === "full" ? line.totals.total : item.amount!;
    }
  }
  const status =
    adjustmentAmount >= line.totals.total
      ? "REFUNDED"
      : disputed
        ? "DISPUTED"
        : adjustmentAmount > 0
          ? "PARTIALLY_REFUNDED"
          : "PAID";
  const priority = { PAID: 0, PARTIALLY_REFUNDED: 1, DISPUTED: 2, REFUNDED: 3 }[status];
  const tiers: AcademyDirectTicketTier[] =
    tier === "accelerator" ? ["vault", "accelerator"] : [tier];
  return {
    id: `paddle:${transaction.id}`,
    email: customer.email,
    status,
    updatedAt: new Date(updatedAt + priority).toISOString(),
    needsReview: status === "PARTIALLY_REFUNDED" || status === "DISPUTED",
    lines: tiers.map((tier) => ({
      id: `${line.id}:${tier}`,
      variantId: item.price.id,
      tier,
      quantity: 1,
      active: status === "PAID",
    })),
  };
}

async function allPaddleAdjustments(read: ReturnType<typeof paddleGateway>, id: string) {
  const all = [] as unknown[];
  const seen = new Set<string>();
  let query = new URLSearchParams({ transaction_id: id, per_page: "50" });
  for (let page = 0; page < 10; page++) {
    const response = await read(`/adjustments?${query}`);
    const result = z
      .object({
        data: z.array(z.unknown()),
        meta: z.object({
          pagination: z.object({ has_more: z.boolean(), next: z.string().nullable() }),
        }),
      })
      .parse(response);
    all.push(...result.data);
    if (!result.meta.pagination.has_more) return all;
    const next = new URL(result.meta.pagination.next ?? "");
    const after = next.searchParams.get("after");
    if (next.pathname !== "/adjustments" || !after || !ADJUSTMENT_ID.test(after) || seen.has(after))
      throw new Error("PADDLE_ADJUSTMENTS_INCOMPLETE");
    seen.add(after);
    query = new URLSearchParams({ transaction_id: id, per_page: "50", after });
  }
  throw new Error("PADDLE_ADJUSTMENTS_INCOMPLETE");
}

export async function reconcilePaddleOrder(orderId: string) {
  const id = orderId.startsWith("paddle:") ? orderId.slice(7) : "";
  if (!TRANSACTION_ID.test(id)) throw new Error("PADDLE_TRANSACTION_INVALID");
  const read = paddleGateway("live");
  const { data } = z.object({ data: z.unknown() }).parse(await read(`/transactions/${id}`));
  const header = transactionHeaderSchema.parse(data);
  if (header.id !== id) throw new Error("PADDLE_TRANSACTION_INVALID");
  const hasSummitTicket = header.items.some((item) =>
    externalPriceTier(item.price.import_meta?.external_id),
  );
  if (!hasSummitTicket) return { ok: true, needsReview: false };
  const transaction = transactionSchema.parse(data);
  const [adjustments, customer] = await Promise.all([
    allPaddleAdjustments(read, id),
    read(`/customers/${transaction.customer_id}`).then(z.object({ data: z.unknown() }).parse),
  ]);
  const snapshot = evaluatePaddleTicket(data, adjustments, customer.data);
  const { academyDb } = await import("./academy.server");
  const saved = await academyDb().rpc("academy_reconcile_order", {
    p_order: snapshot.id,
    p_email: snapshot.email,
    p_updated: snapshot.updatedAt,
    p_status: snapshot.status,
    p_review: snapshot.needsReview,
    p_lines: snapshot.lines,
  });
  if (saved.error) throw new Error("PADDLE_RECONCILIATION_NOT_SAVED");
  if (saved.data === true && snapshot.status === "PAID") {
    const { ensureOrderCodes } = await import("./academy-access.server");
    await ensureOrderCodes(snapshot.id, (tier) => paddleTermsFor(tier as AcademyDirectTicketTier));
  }
  return { ok: true, needsReview: snapshot.needsReview };
}

const eventSchema = z.object({
  event_id: z.string().regex(EVENT_ID),
  event_type: z.string(),
  occurred_at: timeSchema,
  data: z.object({ id: z.string(), transaction_id: z.string().optional() }),
});

/** Acknowledgement only records the event; the application scheduler verifies payment before granting access. */
export async function handleNativePaddleWebhook(request: Request, env = process.env) {
  const environments = new URL(request.url).searchParams.getAll("env");
  const environment = environments[0];
  if (environments.length !== 1 || (environment !== "sandbox" && environment !== "live"))
    return new Response("Invalid environment", { status: 400, headers: NO_STORE });
  const secret = paddleWebhookSecret(environment, env);
  if (!secret || !paddleGatewayCredentials(environment, env))
    return new Response("Not configured", { status: 503, headers: NO_STORE });
  const receivedAt = Date.now();
  let raw: string;
  try {
    raw = await readLimitedBody(request, 512_000);
  } catch {
    return new Response("Payload too large", { status: 413, headers: NO_STORE });
  }
  if (!verifyPaddleSignature(raw, request.headers.get("paddle-signature"), secret, receivedAt))
    return new Response("Invalid signature", { status: 401, headers: NO_STORE });
  let parsed: ReturnType<typeof eventSchema.safeParse>;
  try {
    parsed = eventSchema.safeParse(JSON.parse(raw));
  } catch {
    return new Response("Invalid body", { status: 400, headers: NO_STORE });
  }
  if (!parsed.success) return new Response("Invalid event", { status: 400, headers: NO_STORE });
  const event = parsed.data;
  if (!WEBHOOK_EVENTS.has(event.event_type)) return new Response("Ignored", { headers: NO_STORE });
  const id =
    event.event_type === "transaction.completed" ? event.data.id : event.data.transaction_id;
  if (!id || !TRANSACTION_ID.test(id))
    return new Response("Invalid transaction", { status: 400, headers: NO_STORE });
  // Sandbox verification never writes live access records or sends customer email.
  if (environment === "sandbox")
    return new Response("Sandbox event accepted", { headers: NO_STORE });
  try {
    const { academyDb } = await import("./academy.server");
    const saved = await academyDb()
      .from("academy_commerce_receipts")
      .upsert(
        {
          event_id: `paddle:${event.event_id}`,
          order_id: `paddle:${id}`,
          topic: `paddle/${event.event_type}`,
        },
        { onConflict: "event_id", ignoreDuplicates: true },
      );
    if (saved.error) throw new Error("PADDLE_RECEIPT_NOT_SAVED");
    return new Response("Recorded", { headers: NO_STORE });
  } catch {
    return new Response("Please retry", { status: 503, headers: NO_STORE });
  }
}

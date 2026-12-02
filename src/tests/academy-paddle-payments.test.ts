import { describe, expect, it } from "bun:test";
import { createHmac } from "node:crypto";
import {
  paddleCheckoutConfiguration,
  paddleOfferTerms,
  PADDLE_PRICE_EXTERNAL_IDS,
} from "@/lib/academy-paddle-config.server";
import {
  evaluatePaddleTicket,
  handleNativePaddleWebhook,
  paddleGateway,
  resolveNativePaddlePrice,
  verifyPaddleSignature,
} from "@/lib/academy-paddle-payments.server";
import {
  ACADEMY_DIRECT_TICKET_PRICES,
  ACADEMY_DIRECT_TICKET_TIERS,
  type AcademyDirectTicketTier,
} from "@/lib/academy-ticket-catalogue";

const stamp = "2026-12-02T12:00:00.000Z";
const adjustmentStamp = "2026-12-02T12:04:00.021113Z";
const terms = { starts: "redemption", hours: 72, version: "approved-test-fixture" };
const env = {
  ACADEMY_PADDLE_CHECKOUT_ENABLED: "true",
  ACADEMY_PADDLE_PUBLIC_ORIGIN: "https://preview.example.test",
  VITE_PAYMENTS_CLIENT_TOKEN: "test_onlySampleToken",
  LOVABLE_API_KEY: "fixture-lovable-key",
  PADDLE_SANDBOX_API_KEY: "fixture-sandbox-connection-key",
  PADDLE_LIVE_API_KEY: "fixture-live-connection-key",
  PAYMENTS_SANDBOX_WEBHOOK_SECRET: "fixture-sandbox-secret",
  PAYMENTS_LIVE_WEBHOOK_SECRET: "fixture-live-secret",
  ACADEMY_PADDLE_ACCESS_TERMS_JSON: JSON.stringify({
    ga: terms,
    vip: terms,
    vault: terms,
    accelerator: { ...terms, hours: 48 },
  }),
  ACADEMY_PADDLE_ACCELERATOR_ENDS_AT: "2099-01-01T00:00:00Z",
};
const id = (prefix: string) => `${prefix}_${"1".repeat(26)}`;

function fixture(tier: AcademyDirectTicketTier = "accelerator") {
  const amount = ACADEMY_DIRECT_TICKET_PRICES[tier];
  const customer = { id: id("ctm"), email: " Buyer@Example.test " };
  const price = {
    id: id("pri"),
    status: "active",
    billing_cycle: null,
    unit_price: { amount: String(amount), currency_code: "USD" },
    unit_price_overrides: [],
    import_meta: { external_id: PADDLE_PRICE_EXTERNAL_IDS[tier] },
  };
  const line = {
    id: id("txnitm"),
    price_id: price.id,
    quantity: 1,
    totals: { subtotal: String(amount), tax: "300", total: String(amount + 300), discount: "0" },
  };
  const transaction = {
    id: id("txn"),
    status: "completed",
    collection_mode: "automatic",
    currency_code: "USD",
    customer_id: customer.id,
    subscription_id: null,
    discount_id: null,
    updated_at: stamp,
    items: [{ price, quantity: 1 }],
    details: {
      line_items: [line],
      totals: { grand_total: line.totals.total, credit: "0", discount: "0" },
    },
    payments: [{ status: "captured", amount: line.totals.total }],
  };
  const adjustment = {
    id: id("adj"),
    transaction_id: transaction.id,
    customer_id: customer.id,
    currency_code: "USD",
    action: "refund",
    status: "approved",
    type: "full",
    updated_at: adjustmentStamp,
    items: [{ item_id: line.id, type: "full", amount: null }],
  };
  return { transaction, price, line, customer, adjustment };
}

describe("Lovable-managed Paddle setup", () => {
  it("keeps the sales switch off by default and selects the matching environment", () => {
    expect(paddleCheckoutConfiguration({})).toBeNull();
    expect(paddleCheckoutConfiguration(env)?.environment).toBe("sandbox");
    expect(paddleCheckoutConfiguration({ ...env, PADDLE_SANDBOX_API_KEY: undefined })).toBeNull();
    expect(
      paddleCheckoutConfiguration({ ...env, VITE_PAYMENTS_CLIENT_TOKEN: "live_onlySampleToken" }),
    ).toBeNull();
  });

  it("needs paid Paddle-specific terms per offer and the Accelerator cohort cutoff", () => {
    const legacyOnly = {
      ...env,
      ACADEMY_PADDLE_ACCESS_TERMS_JSON: undefined,
      ACADEMY_ACCESS_TERMS_JSON: JSON.stringify({ vault: terms }),
    };
    for (const tier of ACADEMY_DIRECT_TICKET_TIERS)
      expect(paddleOfferTerms(tier, legacyOnly)).toBeNull();
    expect(paddleOfferTerms("ga", env)?.terms.hours).toBe(72);
    expect(paddleOfferTerms("accelerator", env)?.terms.hours).toBe(48);
    expect(
      paddleOfferTerms("accelerator", {
        ...env,
        ACADEMY_PADDLE_ACCELERATOR_ENDS_AT: "2001-01-01T00:00:00Z",
      }),
    ).toBeNull();
  });

  it("uses only the native Lovable gateway and the matching connection credentials", async () => {
    const fetchStub = (async (url, options) => {
      expect(url).toBe("https://connector-gateway.lovable.dev/paddle/prices?external_id=test");
      const headers = new Headers(options?.headers);
      expect(headers.get("Lovable-API-Key")).toBe(env.LOVABLE_API_KEY);
      expect(headers.get("X-Connection-Api-Key")).toBe(env.PADDLE_SANDBOX_API_KEY);
      expect(options?.redirect).toBe("error");
      return Response.json({ data: [] });
    }) as typeof fetch;
    expect(await paddleGateway("sandbox", fetchStub, env)("/prices?external_id=test")).toEqual({
      data: [],
    });
  });

  it("gives the overlay one active native Price at each exact approved amount", async () => {
    expect(ACADEMY_DIRECT_TICKET_TIERS.map((tier) => ACADEMY_DIRECT_TICKET_PRICES[tier])).toEqual([
      2_200, 9_700, 29_700, 400_000,
    ]);
    for (const tier of ACADEMY_DIRECT_TICKET_TIERS) {
      const { price } = fixture(tier);
      expect(
        await resolveNativePaddlePrice(tier, async (path) => {
          expect(path).toBe(`/prices?external_id=${PADDLE_PRICE_EXTERNAL_IDS[tier]}`);
          return { data: [price] };
        }),
      ).toBe(price.id);
    }
    const { price } = fixture("vault");
    expect(
      await resolveNativePaddlePrice("vault", async () => ({
        data: [{ ...price, status: "archived" }],
      })),
    ).toBeNull();
    expect(
      await resolveNativePaddlePrice("vault", async () => ({
        data: [{ ...price, unit_price: { ...price.unit_price, amount: "29800" } }],
      })),
    ).toBeNull();
    expect(
      await resolveNativePaddlePrice("vault", async () => ({ data: [price, price] })),
    ).toBeNull();
  });
});

describe("Paddle verified purchase and adjustments", () => {
  it("authenticates sandbox notifications without requiring a production access store", async () => {
    const body = JSON.stringify({
      event_id: id("evt"),
      event_type: "transaction.completed",
      occurred_at: new Date().toISOString(),
      data: { id: id("txn") },
    });
    const now = Math.floor(Date.now() / 1_000);
    const h1 = createHmac("sha256", env.PAYMENTS_SANDBOX_WEBHOOK_SECRET)
      .update(`${now}:${body}`)
      .digest("hex");
    const request = (mode: string) =>
      new Request(`https://preview.example.test/api/public/payments/webhook?env=${mode}`, {
        method: "POST",
        body,
        headers: { "Paddle-Signature": `ts=${now};h1=${h1}` },
      });
    const sandbox = await handleNativePaddleWebhook(request("sandbox"), env);
    expect(sandbox.status).toBe(200);
    expect(await sandbox.text()).toBe("Sandbox event accepted");
    expect((await handleNativePaddleWebhook(request("live"), env)).status).toBe(401);
  });
  it("checks ts:raw body HMAC, exact expiry, and multi-signature rotation", () => {
    const raw = '{"event_type":"transaction.completed"}';
    const current = 1_730_000_000;
    const secret = env.PAYMENTS_LIVE_WEBHOOK_SECRET;
    const h1 = createHmac("sha256", secret).update(`${current}:${raw}`).digest("hex");
    const header = `ts=${current};h1=${"0".repeat(64)};h1=${h1}`;
    expect(verifyPaddleSignature(raw, header, secret, current * 1_000)).toBe(true);
    expect(verifyPaddleSignature(`${raw} `, header, secret, current * 1_000)).toBe(false);
    expect(
      verifyPaddleSignature(raw, header, env.PAYMENTS_SANDBOX_WEBHOOK_SECRET, current * 1_000),
    ).toBe(false);
    expect(verifyPaddleSignature(raw, header, secret, current * 1_000 + 301_000)).toBe(false);
  });

  it("accepts a captured tax-inclusive or tax-exclusive total, limited to the paid ticket tiers", () => {
    for (const tier of ACADEMY_DIRECT_TICKET_TIERS) {
      const { transaction, customer } = fixture(tier);
      const result = evaluatePaddleTicket(transaction, [], customer);
      expect(result.email).toBe("buyer@example.test");
      expect(result.status).toBe("PAID");
      expect(result.lines.map((line) => line.tier)).toEqual(
        tier === "accelerator" ? ["vault", "accelerator"] : [tier],
      );
      expect(result.lines.every((line) => line.active)).toBe(true);
    }
    const { transaction, line, customer } = fixture("ga");
    Object.assign(line.totals, { total: "2200", subtotal: "1900" });
    transaction.details.totals.grand_total = "2200";
    transaction.payments[0].amount = "2200";
    expect(evaluatePaddleTicket(transaction, [], customer).status).toBe("PAID");
  });

  it("rejects unpaid, wrong-money, mixed order, recurring, discount, and wrong purchaser", () => {
    const { transaction, customer, price } = fixture();
    expect(() => evaluatePaddleTicket({ ...transaction, status: "paid" }, [], customer)).toThrow();
    expect(() =>
      evaluatePaddleTicket({ ...transaction, currency_code: "EUR" }, [], customer),
    ).toThrow();
    expect(() =>
      evaluatePaddleTicket(
        { ...transaction, items: [...transaction.items, ...transaction.items] },
        [],
        customer,
      ),
    ).toThrow();
    expect(() =>
      evaluatePaddleTicket({ ...transaction, items: [{ quantity: 2, price }] }, [], customer),
    ).toThrow();
    expect(() =>
      evaluatePaddleTicket(
        {
          ...transaction,
          items: [
            {
              quantity: 1,
              price: { ...price, billing_cycle: { interval: "month", frequency: 1 } },
            },
          ],
        },
        [],
        customer,
      ),
    ).toThrow();
    expect(() =>
      evaluatePaddleTicket({ ...transaction, discount_id: id("dsc") }, [], customer),
    ).toThrow();
    expect(() =>
      evaluatePaddleTicket(
        { ...transaction, payments: [{ status: "captured", amount: "500" }] },
        [],
        customer,
      ),
    ).toThrow();
    expect(() =>
      evaluatePaddleTicket(transaction, [], { ...customer, id: `ctm_${"2".repeat(26)}` }),
    ).toThrow();
  });

  it("keeps pending/rejected refunds, holds partial and contested payments, and deactivates both tiers on approved full refund", () => {
    const { transaction, customer, adjustment, line } = fixture();
    const paid = evaluatePaddleTicket(transaction, [], customer);
    const evaluate = (value: unknown) => evaluatePaddleTicket(transaction, [value], customer);
    expect(evaluate({ ...adjustment, status: "pending_approval" }).status).toBe("PAID");
    expect(evaluate({ ...adjustment, status: "rejected" }).status).toBe("PAID");
    expect(
      evaluate({
        ...adjustment,
        type: "partial",
        items: [{ item_id: line.id, type: "partial", amount: "50" }],
      }).status,
    ).toBe("PARTIALLY_REFUNDED");
    expect(evaluate({ ...adjustment, action: "chargeback_warning" }).status).toBe("DISPUTED");
    const refunded = evaluate(adjustment);
    expect(refunded.status).toBe("REFUNDED");
    expect(refunded.updatedAt > paid.updatedAt).toBe(true);
    expect(refunded.lines.every((line) => !line.active)).toBe(true);
    expect(() => evaluate({ ...adjustment, transaction_id: `txn_${"2".repeat(26)}` })).toThrow();
  });
});

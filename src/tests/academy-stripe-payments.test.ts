import { describe, expect, it } from "bun:test";
import { rejects } from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  createStripeHostedCheckout,
  evaluateStripeTicket,
  stripeTicketMetadata,
  verifyStripeWebhook,
} from "@/lib/academy-stripe-payments.server";
import {
  stripeCheckoutConfiguration,
  stripeCheckoutTicket,
} from "@/lib/academy-stripe-config.server";
import {
  ACADEMY_DIRECT_TICKET_TIERS,
  type AcademyDirectTicketTier,
} from "@/lib/academy-ticket-catalogue";

const terms = { starts: "redemption", hours: 72, version: "fixture-1" };
const env = {
  ACADEMY_STRIPE_CHECKOUT_ENABLED: "true",
  ACADEMY_STRIPE_MODE: "test",
  ACADEMY_STRIPE_PUBLIC_ORIGIN: "https://preview.example.test",
  ACADEMY_STRIPE_SECRET_KEY: "sk_test_fixture",
  ACADEMY_STRIPE_WEBHOOK_SECRET: "whsec_testfixtureonly1234567890",
  ACADEMY_STRIPE_TICKET_SECRET: "fixture-ticket-secret-for-tests-only",
  RATE_LIMIT_HMAC_SECRET: "fixture-rate-limit-key",
  ACADEMY_STRIPE_GA_PRICE_ID: "price_gaFixture",
  ACADEMY_STRIPE_VIP_PRICE_ID: "price_vipFixture",
  ACADEMY_STRIPE_VAULT_PRICE_ID: "price_vaultFixture",
  ACADEMY_STRIPE_ACCELERATOR_PRICE_ID: "price_acceleratorFixture",
  ACADEMY_STRIPE_ACCELERATOR_ENDS_AT: "2099-01-01T00:00:00Z",
  ACADEMY_STRIPE_ACCESS_TERMS_JSON: JSON.stringify({
    ga: { ...terms, hours: 24 },
    vip: { ...terms, hours: 36 },
    vault: terms,
    accelerator: { ...terms, hours: 48 },
  }),
};
const reference = "12a45d75-30cf-4638-b42d-0aa240173cb6";
const noDispute = { data: [], has_more: false };

function fixtures(tier: AcademyDirectTicketTier = "accelerator") {
  const sandbox = stripeCheckoutConfiguration(env)!;
  const config = { ...sandbox, live: true, secretKey: "sk_live_fixture" };
  const ticket = stripeCheckoutTicket(tier, env)!;
  const { priceId, amountCents } = ticket;
  const price = {
    id: priceId,
    livemode: true,
    active: true,
    type: "one_time",
    currency: "usd",
    unit_amount: amountCents,
    billing_scheme: "per_unit",
  };
  const session = {
    id: "cs_live_fixture",
    client_reference_id: reference,
    livemode: true,
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    currency: "usd",
    amount_total: amountCents,
    created: 1_730_000_000,
    customer_details: { email: " Buyer@example.test " },
    payment_intent: "pi_fixture",
    metadata: stripeTicketMetadata(ticket, config, reference),
  };
  const line = { quantity: 1, amount_total: amountCents, currency: "usd", price };
  const lineItems = { data: [line], has_more: false };
  const payment = {
    id: "pi_fixture",
    latest_charge: "ch_fixture",
    livemode: true,
    status: "succeeded",
    currency: "usd",
    amount: amountCents,
    amount_received: amountCents,
  };
  const charge = {
    id: "ch_fixture",
    payment_intent: payment.id,
    livemode: true,
    paid: true,
    captured: true,
    status: "succeeded",
    currency: "usd",
    amount: amountCents,
    amount_refunded: 0,
    refunded: false,
    disputed: false,
  };
  return { config, ticket, session, price, line, lineItems, charge, payment };
}

describe("direct Stripe checkout configuration", () => {
  it("stays off without explicit setup and rejects cross-mode keys and unapproved live sales", () => {
    expect(stripeCheckoutConfiguration({})).toBeNull();
    expect(stripeCheckoutConfiguration(env)?.live).toBe(false);
    expect(stripeCheckoutConfiguration({ ...env, ACADEMY_STRIPE_MODE: "live" })).toBeNull();
    expect(
      stripeCheckoutConfiguration({
        ...env,
        ACADEMY_STRIPE_MODE: "live",
        ACADEMY_STRIPE_SECRET_KEY: "sk_live_fixture",
      }),
    ).toBeNull();
  });

  it("offers only explicit one-time tiers and isolates Stripe terms from older providers", () => {
    expect(
      ACADEMY_DIRECT_TICKET_TIERS.map((tier) => stripeCheckoutTicket(tier, env)?.amountCents),
    ).toEqual([2_200, 9_700, 29_700, 400_000]);
    expect(stripeCheckoutTicket("free", env)).toBeNull();
    const legacyOnly = {
      ...env,
      ACADEMY_STRIPE_ACCESS_TERMS_JSON: undefined,
      ACADEMY_ACCESS_TERMS_JSON: JSON.stringify({ vault: terms }),
    };
    for (const tier of ACADEMY_DIRECT_TICKET_TIERS)
      expect(stripeCheckoutTicket(tier, legacyOnly)).toBeNull();
    expect(
      stripeCheckoutTicket("vault", {
        ...env,
        ACADEMY_STRIPE_VIP_PRICE_ID: env.ACADEMY_STRIPE_VAULT_PRICE_ID,
      }),
    ).toBeNull();
    expect(
      stripeCheckoutTicket("accelerator", {
        ...env,
        ACADEMY_STRIPE_ACCELERATOR_ENDS_AT: "2000-01-01T00:00:00Z",
      }),
    ).toBeNull();
    expect(
      stripeCheckoutTicket("ga", {
        ...env,
        ACADEMY_STRIPE_ACCESS_TERMS_JSON: JSON.stringify({ ga: terms }),
      })?.terms.hours,
    ).toBe(72);
    expect(stripeCheckoutTicket("accelerator", env)?.summitTerms.hours).toBe(72);
  });
});

describe("Stripe hosted Checkout", () => {
  it("uses the selected server-only price, a single quantity and a fixed on-site return", async () => {
    const { config, ticket, price, session } = fixtures("vault");
    let called = 0;
    const fetchStub = (async (url, request) => {
      called++;
      if (called === 1) {
        expect(url).toBe(`https://api.stripe.com/v1/prices/${ticket.priceId}`);
        return Response.json(price);
      }
      const body = request?.body as URLSearchParams;
      expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
      expect(body.get("line_items[0][price]")).toBe(ticket.priceId);
      expect(body.get("line_items[0][quantity]")).toBe("1");
      expect(body.get("success_url")).toBe(`${config.origin}/redeem?checkout=complete`);
      expect(body.get("metadata[academy_signature]")).toMatch(/^[a-f0-9]{64}$/);
      const metadata = Object.fromEntries(
        [...body]
          .filter(([key]) => key.startsWith("metadata["))
          .map(([key, value]) => [key.slice(9, -1), value]),
      );
      return Response.json({
        ...session,
        status: "open",
        client_reference_id: body.get("client_reference_id"),
        metadata,
        url: `https://checkout.stripe.com/c/pay/${session.id}`,
      });
    }) as typeof fetch;
    expect(await createStripeHostedCheckout(ticket, config, fetchStub)).toBe(
      "https://checkout.stripe.com/c/pay/cs_live_fixture",
    );
    expect(called).toBe(2);
  });

  it("rejects changed provider prices before checkout creation and disallows foreign checkout URLs", async () => {
    const { config, ticket, price, session } = fixtures("vault");
    const wrongPrice = (async () => Response.json({ ...price, unit_amount: 100 })) as typeof fetch;
    await rejects(createStripeHostedCheckout(ticket, config, wrongPrice), /STRIPE_PRICE_MISMATCH/);
    const foreignUrl = (async (url, request) => {
      if (String(url).includes("/prices/")) return Response.json(price);
      const body = request?.body as URLSearchParams;
      const checkoutReference = body.get("client_reference_id")!;
      return Response.json({
        ...session,
        status: "open",
        client_reference_id: checkoutReference,
        metadata: stripeTicketMetadata(ticket, config, checkoutReference),
        url: `https://wrong.example.test/c/pay/${session.id}`,
      });
    }) as typeof fetch;
    await rejects(
      createStripeHostedCheckout(ticket, config, foreignUrl),
      /STRIPE_CHECKOUT_URL_INVALID/,
    );
  });
});

describe("Stripe webhook signing and payment authority", () => {
  it("checks exact raw body, signing time and any valid v1 rotation signature", () => {
    const secret = env.ACADEMY_STRIPE_WEBHOOK_SECRET;
    const body = '{"type":"checkout.session.completed"}';
    const timestamp = 1_730_000_000;
    const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    const header = `t=${timestamp},v1=${"0".repeat(64)},v1=${signature}`;
    expect(verifyStripeWebhook(body, header, secret, timestamp * 1_000)).toBe(true);
    expect(verifyStripeWebhook(`${body} `, header, secret, timestamp * 1_000)).toBe(false);
    expect(verifyStripeWebhook(body, header, secret, timestamp * 1_000 + 301_000)).toBe(false);
    expect(verifyStripeWebhook(body, `t=${timestamp},${header}`, secret, timestamp * 1_000)).toBe(
      false,
    );
  });

  it("assigns the purchased Summit tier or both bundle tiers on one verified one-time charge", () => {
    for (const tier of ACADEMY_DIRECT_TICKET_TIERS) {
      const { config, ticket, session, lineItems, payment, charge } = fixtures(tier);
      const order = evaluateStripeTicket(session, lineItems, payment, charge, noDispute, config);
      expect(order.email).toBe("buyer@example.test");
      expect(order.status).toBe("PAID");
      expect(order.lines.map((line) => [line.tier, line.active])).toEqual(
        tier === "accelerator"
          ? [
              ["vault", true],
              ["accelerator", true],
            ]
          : [[tier, true]],
      );
      expect(order.terms[tier]?.hours).toBe(ticket.terms.hours);
      if (tier === "accelerator") expect(order.terms.vault?.hours).toBe(72);
    }
  });

  it("rejects unpaid, test-mode, multi-line, mismatched currency, price or charge, and tampered terms", () => {
    const { config, session, line, lineItems, payment, charge } = fixtures();
    const evaluate = (s = session, l = lineItems, p = payment, c = charge) =>
      evaluateStripeTicket(s, l, p, c, noDispute, config);
    expect(() => evaluate({ ...session, payment_status: "unpaid" })).toThrow(
      "STRIPE_PAYMENT_NOT_VERIFIED",
    );
    expect(() => evaluate({ ...session, livemode: false })).toThrow("STRIPE_PAYMENT_NOT_VERIFIED");
    expect(() => evaluate(session, { ...lineItems, data: [line, line] })).toThrow(
      "STRIPE_PAYMENT_NOT_VERIFIED",
    );
    expect(() => evaluate(session, { ...lineItems, data: [{ ...line, currency: "eur" }] })).toThrow(
      "STRIPE_PAYMENT_NOT_VERIFIED",
    );
    expect(() => evaluate(session, { ...lineItems, data: [{ ...line, quantity: 2 }] })).toThrow(
      "STRIPE_PAYMENT_NOT_VERIFIED",
    );
    expect(() =>
      evaluate(session, {
        ...lineItems,
        data: [{ ...line, price: { ...line.price, id: "price_other" } }],
      }),
    ).toThrow("STRIPE_PAYMENT_NOT_VERIFIED");
    expect(() =>
      evaluate(session, lineItems, payment, { ...charge, payment_intent: "pi_other" }),
    ).toThrow("STRIPE_PAYMENT_NOT_VERIFIED");
    expect(() =>
      evaluate({ ...session, metadata: { ...session.metadata, academy_terms: "{}" } }),
    ).toThrow("STRIPE_TICKET_SIGNATURE_INVALID");
  });

  it("holds partial refunds and disputes, and revokes both fully refunded grants ahead of stale paid reads", () => {
    const { config, session, lineItems, payment, charge } = fixtures();
    const paid = evaluateStripeTicket(session, lineItems, payment, charge, noDispute, config);
    const partial = evaluateStripeTicket(
      session,
      lineItems,
      payment,
      { ...charge, amount_refunded: 50 },
      noDispute,
      config,
    );
    const refunded = evaluateStripeTicket(
      session,
      lineItems,
      payment,
      { ...charge, refunded: true, amount_refunded: charge.amount },
      noDispute,
      config,
    );
    const dispute = evaluateStripeTicket(
      session,
      lineItems,
      payment,
      charge,
      { data: [{ charge: charge.id, livemode: true }], has_more: false },
      config,
    );
    expect(partial.needsReview).toBe(true);
    expect(dispute.status).toBe("DISPUTED");
    expect(dispute.needsReview).toBe(true);
    expect(refunded.status).toBe("REFUNDED");
    for (const state of [partial, refunded, dispute]) {
      expect(state.lines.every((line) => !line.active)).toBe(true);
      expect(state.updatedAt > paid.updatedAt).toBe(true);
    }
  });
});

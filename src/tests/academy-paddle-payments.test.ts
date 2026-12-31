import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  createPaddlePaymentReader,
  evaluatePaddleTransaction,
  paddleNotificationReference,
  paddlePaymentConfiguration,
  verifyPaddleSignature,
} from "../lib/academy-paddle-payments.server";
import { PADDLE_OFFERS, paddleOffer } from "../lib/paddle-offers";

// Synthetic fixtures only: these identifiers do not configure live customers or transactions.
const FULL = "full_summit";
const INNER = "inner_city";
const TXN = "txn_01testfixture0000000000aa";
const secret = "synthetic-paddle-secret-0123456789";
const GATEWAY = "https://connector-gateway.lovable.dev/paddle";
const env = {
  PADDLE_LIVE_API_KEY: "pdl_live_apikey_synthetic_fixture_000",
  PADDLE_SANDBOX_API_KEY: "pdl_sandbox_apikey_synthetic_fixture_0",
  PAYMENTS_LIVE_WEBHOOK_SECRET: secret,
  PAYMENTS_SANDBOX_WEBHOOK_SECRET: "synthetic-sandbox-secret-0123456789",
  LOVABLE_API_KEY: "lovable-synthetic-project-key-0000",
};
const production = { environment: "live" as const };

function transaction(priceId = FULL, amount = "19700") {
  return {
    id: TXN,
    status: "completed",
    customer_id: "ctm_01testfixture0000000000aa",
    customer: { id: "ctm_01testfixture0000000000aa", email: "Learner@Example.com" },
    currency_code: "USD",
    subscription_id: null,
    updated_at: "2026-12-28T10:00:00Z",
    items: [{
      quantity: 1,
      price: {
        id: "pri_01synthetic000000000000000",
        import_meta: { external_id: priceId },
        unit_price: { amount, currency_code: "USD" },
      },
    }],
    details: { totals: { grand_total: amount }, adjusted_totals: { grand_total: amount } },
  };
}
function sign(raw: string, ts: number, key = secret) {
  return `ts=${ts};h1=${createHmac("sha256", key).update(`${ts}:${raw}`).digest("hex")}`;
}

describe("Paddle offers", () => {
  it("sells exactly the two approved prices with their amounts", () => {
    assert.equal(paddleOffer("full_summit").priceId, FULL);
    assert.equal(paddleOffer("full_summit").amountCents, 19700);
    assert.equal(paddleOffer("inner_city").priceId, INNER);
    assert.equal(paddleOffer("inner_city").amountCents, 1100000);
    assert.equal(PADDLE_OFFERS.length, 2);
  });
  it("delivers Inner City through the team, outside this site", () => {
    assert.deepEqual(paddleOffer("inner_city").tiers, []);
    assert.equal(paddleOffer("inner_city").fulfilledByTeam, true);
  });
  it("maps purchases onto existing tiers only", () => {
    for (const offer of PADDLE_OFFERS)
      for (const tier of offer.tiers) assert.ok(["ga", "vip", "vault", "accelerator"].includes(tier));
  });
});

describe("Paddle signature", () => {
  const raw = JSON.stringify({ event_id: "evt_01testfixture0000000000aa" });
  const now = 1798500000;
  it("accepts a current signature from the endpoint secret", () => {
    assert.equal(verifyPaddleSignature(raw, sign(raw, now), secret, now), true);
  });
  it("rejects a wrong secret, a changed body, a stale timestamp and malformed headers", () => {
    assert.equal(verifyPaddleSignature(raw, sign(raw, now, "another-secret-0123456789xx"), secret, now), false);
    assert.equal(verifyPaddleSignature(`${raw} `, sign(raw, now), secret, now), false);
    assert.equal(verifyPaddleSignature(raw, sign(raw, now - 301), secret, now), false);
    assert.equal(verifyPaddleSignature(raw, null, secret, now), false);
    assert.equal(verifyPaddleSignature(raw, "ts=abc;h1=zz", secret, now), false);
  });
});

describe("verified Paddle payment eligibility", () => {
  it("grants the complete Summit for one fully paid live Full Summit", () => {
    const result = evaluatePaddleTransaction(transaction(), production);
    assert.equal(result.status, "PAID");
    assert.equal(result.needsReview, false);
    assert.equal(result.id, `paddle:${TXN}`);
    assert.equal(result.email, "learner@example.com");
    assert.deepEqual(result.lines.map((l) => [l.tier, l.active]), [["vault", true]]);
  });
  it("records a paid Inner City order for the team and activates nothing on this site", () => {
    const result = evaluatePaddleTransaction(transaction(INNER, "1100000"), production);
    assert.equal(result.status, "PAID");
    assert.equal(result.needsReview, true);
    assert.deepEqual(result.lines, []);
  });
  it("accepts the paid status before Paddle marks the transaction completed", () => {
    const tx = transaction(); tx.status = "paid";
    assert.equal(evaluatePaddleTransaction(tx, production).lines[0].active, true);
  });
  for (const [label, change] of Object.entries({
    "test environment": (_t: any): any => "sandbox",
    "unpaid transaction": (t: any): any => (t.status = "billed"),
    "cancelled transaction": (t: any): any => (t.status = "canceled"),
    "unknown price": (t: any): any => (t.items[0].price.import_meta.external_id = "some_other_offer"),
    "two units": (t: any): any => (t.items[0].quantity = 2),
    "changed unit price": (t: any): any => (t.items[0].price.unit_price.amount = "100"),
    "other currency": (t: any): any => (t.currency_code = "EUR"),
    "subscription": (t: any): any => (t.subscription_id = "sub_01testfixture0000000000aa"),
    "missing email": (t: any): any => (t.customer = {}),
    "contradictory customer": (t: any): any => (t.customer.id = "ctm_01different000000000000aa"),
    "full refund": (t: any): any => (t.details.adjusted_totals.grand_total = "0"),
    "partial refund": (t: any): any => (t.details.adjusted_totals.grand_total = "9700"),
    "missing totals": (t: any): any => (t.details = {}),
  })) {
    it(`does not grant for ${label}`, () => {
      const tx = transaction();
      const environment = change(tx) === "sandbox" ? "sandbox" : "live";
      const result = evaluatePaddleTransaction(tx, { environment });
      assert.equal(result.lines.some((l) => l.active), false);
      assert.equal(result.needsReview, true);
    });
  }
  it("records refunds as refunds", () => {
    const tx = transaction(); tx.details.adjusted_totals.grand_total = "0";
    assert.equal(evaluatePaddleTransaction(tx, production).status, "REFUNDED");
  });
  it("rejects malformed transaction identities", () => {
    const tx = transaction(); tx.id = "not-a-transaction";
    assert.throws(() => evaluatePaddleTransaction(tx, production));
  });
});

describe("Paddle notifications", () => {
  it("records transaction and adjustment notifications against the transaction", () => {
    assert.deepEqual(
      paddleNotificationReference({ event_id: "evt_01testfixture0000000000aa", event_type: "transaction.completed", data: { id: TXN } }),
      { eventId: "paddle:evt_01testfixture0000000000aa", topic: "paddle/transaction.completed", orderId: `paddle:${TXN}` },
    );
    assert.equal(
      paddleNotificationReference({ event_id: "evt_01testfixture0000000000ab", event_type: "adjustment.updated", data: { id: "adj_01x", transaction_id: TXN } })?.orderId,
      `paddle:${TXN}`,
    );
  });
  it("ignores other topics and rejects bad references", () => {
    assert.equal(paddleNotificationReference({ event_id: "evt_01testfixture0000000000aa", event_type: "customer.created", data: {} }), null);
    assert.throws(() => paddleNotificationReference({ event_id: "bad", event_type: "transaction.paid", data: { id: TXN } }));
    assert.throws(() => paddleNotificationReference({ event_id: "evt_01testfixture0000000000aa", event_type: "transaction.paid", data: { id: "x" } }));
  });
});

describe("payment configuration and readback", () => {
  it("fails closed when an environment is not fully configured", () => {
    assert.throws(() => paddlePaymentConfiguration("live", {}), /NOT_CONFIGURED/);
    assert.throws(() => paddlePaymentConfiguration("live", { ...env, PAYMENTS_LIVE_WEBHOOK_SECRET: "" }), /NOT_CONFIGURED/);
    assert.throws(() => paddlePaymentConfiguration("sandbox", { ...env, PADDLE_SANDBOX_API_KEY: "" }), /NOT_CONFIGURED/);
    assert.equal(paddlePaymentConfiguration("live", env).apiBase, GATEWAY);
  });
  it("reads the transaction with the customer through the gateway and evaluates it", async () => {
    let requested = "";
    const fake = (async (url: string, init: RequestInit) => {
      requested = url;
      const headers = init.headers as Record<string, string>;
      assert.equal(headers["X-Connection-Api-Key"], env.PADDLE_LIVE_API_KEY);
      assert.equal(headers["Lovable-API-Key"], env.LOVABLE_API_KEY);
      return new Response(JSON.stringify({ data: transaction() }), { status: 200 });
    }) as unknown as typeof fetch;
    const result = await createPaddlePaymentReader("live", env, fake).order(TXN);
    assert.equal(requested, `${GATEWAY}/transactions/${TXN}?include=customer`);
    assert.equal(result.status, "PAID");
  });
  it("fails closed when the provider returns another transaction or an error", async () => {
    const other = (async () => new Response(JSON.stringify({ data: { ...transaction(), id: "txn_01otherfixture000000000000" } }))) as unknown as typeof fetch;
    await assert.rejects(createPaddlePaymentReader("live", env, other).order(TXN), /WRONG_TRANSACTION/);
    const down = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    await assert.rejects(createPaddlePaymentReader("live", env, down).order(TXN), /READBACK_UNAVAILABLE/);
  });
});

describe("landing offer copy rules", () => {
  const copy = readFileSync("src/components/SummitOffers.tsx", "utf8");
  const page = readFileSync("src/routes/index.tsx", "utf8");
  it("shows new visitors only the headline, the video and the sign-up, and offers only once signed in", () => {
    const headline = page.indexOf("<h1>"), video = page.indexOf("<SummitSalesVideo"), free = page.indexOf("<FreeTrainingEvent"), gate = page.indexOf("{signedIn ?"), bundle = page.indexOf("<FullSummitOffer"), end = page.indexOf("<InnerCityOffer");
    assert.ok(headline > -1 && video > headline && free > video && gate > free && bundle > gate && end > bundle);
    for (const gone of ["academy-lead", "Meet Thoth", "Your progress, your choices", "Already with us?", "FunnelVideoSlot"])
      assert.equal(page.includes(gone), false, gone);
  });
  it("uses one plain buy button per offer, like the book", () => {
    assert.ok(copy.includes('label="Buy Full Summit · $197 →"') && copy.includes('label="Buy Inner City · $11,000 →"'));
  });
  it("frames Free Training as free, on Sunday, January 3, 2027, through the free account, before Summit #2", () => {
    for (const phrase of ["Free Training · Sunday, January 3, 2027", "free to attend", "front door to Summit #2 the following weekend, January 9–10, 2027", "Entry is through your free account", 'academyJoinHref("/class")'])
      assert.ok(copy.includes(phrase), phrase);
    assert.ok(page.includes('startDate: "2027-01-03T18:00:00-05:00"') && page.includes("isAccessibleForFree: true"));
  });
  it("names the end offer Inner City only, dates Summit #2 as the weekend of January 9–10, 2027, and mentions no VIP day", () => {
    assert.ok(copy.includes("Inner City"));
    assert.equal(/Q1/i.test(copy) || /Q1 Accelerator/i.test(page), false);
    // Spin, Dec 28 7:50 PM: Summit #2 is January 9–10, 2027 and Free Training is Sunday, January 3, 2027.
    assert.ok(copy.includes("January 9–10, 2027"));
    assert.equal(/January 2–3/.test(copy) || /January 2–3/.test(page), false);
    assert.equal(copy.replace(/January 9–10, 2027|January 3, 2027|Saturday, January 9 and Sunday, January 10, 2027/g, "").match(/January\s+(?!2027\b)\d|Jan\.?\s+\d|\b\d{1,2}(st|nd|rd|th)\b/), null);
    assert.equal(/third day|day 3|day three/i.test(copy), false);
    assert.ok(copy.includes("January 2027"));
    assert.equal(/\bVIP\b/.test(copy), false);
  });
  it("makes the two-Summit bundle clear and makes no income claims", () => {
    for (const phrase of [
      "The $197 Full Summit includes Summit #1 and a ticket to Summit #2, two public days",
      "September, all five days, watchable now",
      "two public days on the\n          weekend of January 9–10, 2027",
      "the weekend of January 9–10, 2027",
      "Five days plus two days",
      "seven days of action, especially\n          updated action January 2027",
      "before the new year",
    ])
      assert.ok(copy.replace(/\s+/g, " ").includes(phrase.replace(/\s+/g, " ")), phrase);
    assert.equal(/\b(income|earn|revenue|profit|make \$|six figures|guarantee)/i.test(copy), false);
  });
  it("speaks as we/us, never solo I", () => {
    const text = copy.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.equal(/(^|[\s>"'])(I|I'm|I’m|I'll|my|me)\b/.test(text), false);
  });
  it("carries January, never August, in the public metadata", () => {
    const meta = readFileSync("src/lib/site-meta.ts", "utf8");
    assert.equal(/August|Aug\b/.test(meta) || /August|Aug\b/.test(page), false);
    assert.ok(meta.includes("January 9–10, 2027") && page.includes('startDate: "2027-01-09T12:00:00-05:00"'));
    for (const route of ["src/routes/checkout.tsx", "src/routes/next-steps.tsx", "src/routes/reserve/index.tsx"]) {
      const head = readFileSync(route, "utf8").split("component:")[0];
      assert.equal(/August|Aug\b/.test(head), false, route);
    }
  });
  it("reads Free to attend once in the Free Training block", () => {
    assert.equal(/Free\s*<\/span>\s*<span[^>]*>\s*free to attend/i.test(copy) || /free free/i.test(copy), false);
    assert.ok(copy.includes("Free to attend."));
  });
});

describe("final legal pages for Paddle's domain review", () => {
  const privacy = readFileSync("src/routes/privacy.tsx", "utf8");
  const terms = readFileSync("src/routes/terms.tsx", "utf8");
  const refunds = readFileSync("src/routes/refund-policy.tsx", "utf8");
  it("carries no draft or pending labels and stays indexable", () => {
    for (const page of [privacy, terms, refunds]) {
      assert.equal(/pre-launch|\bdraft\b|pending|counsel review|noindex/i.test(page), false);
    }
  });
  it("names Paddle as merchant of record on all three pages", () => {
    assert.ok(/Paddle is the merchant of\s+record/.test(privacy));
    assert.ok(/Merchant of Record for orders placed through its checkout/.test(terms));
    assert.ok(/Paddle is the merchant of record/.test(refunds));
  });
  it("has acceptance, ownership and suspension sections in the terms", () => {
    for (const heading of ["Agreeing to these terms", "Ownership", "When access ends", "Acceptable use"]) assert.ok(terms.includes(heading), heading);
  });
  it("mirrors the book's 14-day Paddle refund window", () => {
    assert.ok(refunds.includes("within 14 days of purchase"));
  });
  it("shows the event times", () => {
    const copy = readFileSync("src/components/SummitOffers.tsx", "utf8");
    assert.ok(copy.includes("January 3, 2027 · 6:00 PM ET") && copy.includes("12:00–6:00 PM ET both days"));
    assert.ok(terms.includes("12:00–6:00 PM ET both days") && terms.includes("6:00 PM ET"));
  });
});

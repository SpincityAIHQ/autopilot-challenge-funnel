import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";

const checkout = readFileSync("src/routes/checkout.tsx", "utf8");
const vipUpgrade = readFileSync("src/routes/offer/vip-upgrade.tsx", "utf8");
const vault = readFileSync("src/routes/offer/implementation-vault.tsx", "utf8");
const intensive = readFileSync("src/routes/strategy-intensive.tsx", "utf8");

describe("direct checkout offer selection", () => {
  it("limits the buyer to the Full Summit or Accelerator offer", () => {
    expect(checkout).toContain('tier: "vault"');
    expect(checkout).toContain('tier: "accelerator"');
    expect(checkout).not.toContain('tier: "ga"');
    expect(checkout).not.toContain('tier: "vip"');
    expect(checkout).not.toContain('name="tier"');
  });

  it("displays server-configured one-time prices and hides unavailable handoffs", () => {
    expect(checkout).toContain("academyStripeOffers()");
    expect(checkout).toContain("formatUsd(offer.amountCents)");
    expect(checkout).toContain("USD · one-time");
    expect(checkout).toContain("{purchasable ?");
    expect(checkout).toContain("Checkout is currently unavailable");
    expect(checkout).not.toMatch(/\$\d/);
  });
});

describe("private-page pricing visibility", () => {
  it("VIP page renders the VIP upgrade price and is noindex", () => {
    expect(vipUpgrade.includes("UPSELLS.vip_upgrade")).toBe(true);
    expect(vipUpgrade.includes("formatUsd")).toBe(true);
    for (const price of ["$22", "$199", "$1,000", "$55"]) {
      expect(vipUpgrade.includes(price)).toBe(false);
    }
    expect(vipUpgrade.includes('name: "robots", content: "noindex"')).toBe(true);
  });

  it("Vault page renders the Vault price and is noindex", () => {
    expect(vault.includes("UPSELLS.vault")).toBe(true);
    expect(vault.includes("formatUsd")).toBe(true);
    for (const price of ["$22", "$77", "$1,000"]) {
      expect(vault.includes(price)).toBe(false);
    }
    expect(vault.includes('name: "robots", content: "noindex"')).toBe(true);
  });

  it("Intensive page renders the Intensive price and is noindex", () => {
    expect(intensive.includes("UPSELLS.intensive")).toBe(true);
    expect(intensive.includes("formatUsd")).toBe(true);
    for (const price of ["$22", "$77", "$199"]) {
      expect(intensive.includes(price)).toBe(false);
    }
    expect(intensive.includes('name: "robots", content: "noindex"')).toBe(true);
  });
});

describe("declines go to /next-steps", () => {
  it("VIP decline routes to /next-steps", () => {
    expect(vipUpgrade.includes('to="/next-steps"')).toBe(true);
  });

  it("Vault decline routes to /next-steps", () => {
    expect(vault.includes('to="/next-steps"')).toBe(true);
  });

  it("Intensive decline routes to /next-steps", () => {
    expect(intensive.includes('to="/next-steps"')).toBe(true);
  });
});

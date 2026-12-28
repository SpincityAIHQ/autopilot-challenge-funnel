/**
 * Paddle offers sold on the landing page.
 *
 * Price IDs are public Paddle identifiers (they are also sent from the browser
 * to open checkout), so they live here and not in a secret. Each offer lists
 * the existing academy tiers a verified, fully paid purchase activates; no new
 * tier or access rule is introduced for Paddle.
 */
export type PaddleOfferId = "full_summit" | "inner_city";
export type PaddleGrantTier = "vault";

export interface PaddleOffer {
  id: PaddleOfferId;
  name: string;
  priceId: string;
  amountCents: number;
  currency: "USD";
  /** Existing tiers activated by one paid unit, in order. */
  tiers: readonly PaddleGrantTier[];
  /**
   * True when the purchase is delivered outside this site. The paid order is
   * still recorded, flagged for the team, and activates nothing here.
   */
  fulfilledByTeam?: boolean;
}

export const PADDLE_OFFERS: readonly PaddleOffer[] = [
  {
    id: "full_summit",
    name: "AI AutoPilot Summit — Full Summit",
    priceId: "pri_01mawm8xca49b0tghxbwvmkf9j",
    amountCents: 19700,
    currency: "USD",
    // "vault" is the complete Summit: both main days, both after-hours sessions and Day 3.
    tiers: ["vault"],
  },
  {
    id: "inner_city",
    name: "Inner City",
    priceId: "pri_01mawmsa27a4nbaq2pxkg03bry",
    amountCents: 1100000,
    currency: "USD",
    // Inner City is the top tier of the Masters community (Spin, Dec 25), which
    // lives outside this site, so the team admits each buyer there.
    tiers: [],
    fulfilledByTeam: true,
  },
] as const;

export function paddleOfferByPrice(priceId: unknown): PaddleOffer | undefined {
  return PADDLE_OFFERS.find((offer) => offer.priceId === priceId);
}

export function paddleOffer(id: PaddleOfferId): PaddleOffer {
  return PADDLE_OFFERS.find((offer) => offer.id === id)!;
}

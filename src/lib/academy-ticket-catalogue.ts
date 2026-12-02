export const ACADEMY_DIRECT_TICKET_TIERS = ["ga", "vip", "vault", "accelerator"] as const;
export type AcademyDirectTicketTier = (typeof ACADEMY_DIRECT_TICKET_TIERS)[number];

/** Confirmed one-time prices in USD cents. */
export const ACADEMY_DIRECT_TICKET_PRICES = {
  ga: 2_200,
  vip: 9_700,
  vault: 29_700,
  accelerator: 400_000,
} as const satisfies Record<AcademyDirectTicketTier, number>;

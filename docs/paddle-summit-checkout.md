# Summit checkout in Lovable

Use Lovable’s built-in Payments with Paddle, as on The 4-Hour Work Month. Paddle handles the one-time payment. The Summit app handles verified purchase email, activation and course access.

| Offer | Price (USD) | Paddle price external ID | Access |
| --- | ---: | --- | --- |
| General Admission | $22 | `spincity-autopilot-ga` | Day 1 and Day 2 main replays via `ga`. |
| Summit + VIP | $97 | `spincity-autopilot-vip` | Both main replays and both VIP replays via `vip`. |
| Full Summit + Emerald Vault | $297 | `spincity-autopilot-vault` | All five Summit replays and the Emerald Vault via `vault`. |
| Autopilot Accelerator | $4,000 | `spincity-autopilot-accelerator` | Full Summit, Emerald Vault and the Accelerator classroom and replays via `vault` and `accelerator`. |

## Connect the Summit project

Open Payments on the existing [Summit project](https://lovable.dev/projects/a72733d7-aec2-4623-b297-1fbb2ce4de2e) and choose the built-in Paddle provider. Use the project’s managed test environment and create four fixed, one-time USD prices. The managed connection provisions the checkout and notification destinations. The [Lovable Payments documentation](https://docs.lovable.dev/features/payments) describes the setup.

Set `ACADEMY_PADDLE_PUBLIC_ORIGIN` to the exact HTTPS origin of the environment. Configure `ACADEMY_PADDLE_ACCESS_TERMS_JSON` with a term per applicable tier using integer `hours`, `starts` set to `redemption` and a `version` label. Set `ACADEMY_PADDLE_ACCELERATOR_ENDS_AT` to the confirmed ISO date and time with timezone. Keep these separate from legacy purchase terms. `ACADEMY_PADDLE_CHECKOUT_ENABLED` controls new checkout availability. Keep offer prices and approved terms stable while checkouts or receipts are outstanding. The academy stores the original access terms when it issues each purchase code.

The app uses Lovable’s managed gateway for price and transaction lookup. Its managed webhook is `/api/public/payments/webhook?env=sandbox` or `/api/public/payments/webhook?env=live`. Completed and verified transactions feed the existing Academy order reconciliation and access-code queue. Price, currency and quantity identify the purchased offer on the server. Refunds and disputes are scoped to the associated order. Buyers return to `/redeem` and activate lessons with their verified checkout email. Earlier Shopify, HighLevel, Skool and imported ticket paths remain available to existing buyers.

## Test before going live

1. Confirm the four offers, approved access windows, Accelerator cutoff and refund policy. Earlier offers listed 48 hours for GA replays and 30 days for VIP recordings. Each Accelerator purchase includes a Summit access term and its own Accelerator term.
2. Test the four managed checkouts in the Summit preview. Verify totals, fulfillment, purchase email, repeated activation and refund scope, plus a historical ticket. Keep preview purchases isolated from live grants.
3. Complete the Summit project’s live Payments setup and domain review. Verify that the published checkout accepts a payment and the buyer can open the matching lessons.

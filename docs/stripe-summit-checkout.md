# Direct Summit checkout

The Summit site offers four one-time purchases through Stripe Checkout and the academy’s existing purchase-email activation. Buyers get access in the Summit app. Existing grants from Shopify, HighLevel, Skool and imports keep their verification paths.

| Offer | Price (USD) | New order grants |
| --- | ---: | --- |
| General Admission | $22 | `ga` opens the Day 1 and Day 2 main sessions. |
| Summit + VIP | $97 | `vip` opens the main sessions and both VIP recordings. |
| Full Summit + Emerald Vault | $297 | `vault` opens all five Summit recordings and the Emerald Vault. |
| Autopilot Accelerator | $4,000 | `vault` and `accelerator` open Full Summit, the Emerald Vault and the Accelerator classroom. Each grant has its own access term. |

## Configure test checkout

Use an isolated HTTPS preview and Stripe test keys. Create one fixed, one-time USD Price per offer at the exact amount in the table. Set `ACADEMY_STRIPE_MODE=test`, give `ACADEMY_STRIPE_PUBLIC_ORIGIN` the exact preview origin without a trailing slash, and set the corresponding `PRICE_ID` values from `.env.example`. Set distinct checkout metadata and Stripe webhook secrets in server Secrets. The rate limiter needs a working Supabase connection and `RATE_LIMIT_HMAC_SECRET`.

Set `ACADEMY_STRIPE_ACCESS_TERMS_JSON` to the approved `ga`, `vip`, `vault` and `accelerator` term objects. Each takes `hours` as a positive integer, `starts` as `"redemption"` and `version` as a nonempty label for the agreed terms. Earlier offers listed 48 hours for GA replays and 30 days for VIP recordings. Confirm that those terms apply to the new offers. Enable the Accelerator offer only with a future `ACADEMY_STRIPE_ACCELERATOR_ENDS_AT` ISO timestamp with timezone. Stripe records the price and terms for each checkout so later catalog edits apply to new purchases. Existing Shopify and HighLevel terms use their original settings.

Register a Stripe webhook for your account at `/api/public/webhooks/stripe`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated` and `charge.dispute.closed`. The Stripe key needs to read Prices, Checkout Sessions, line items, PaymentIntents, Charges and Disputes, and create Checkout Sessions. Set `ACADEMY_STRIPE_CHECKOUT_ENABLED=true` only in the test preview while validating the handoff.

Sign in through the app’s owner login and complete all four purchases with Stripe test cards. Verify the labels, amounts, cancellation return, receipt email address and confirmation return. Test-mode webhook requests never create academy grants or send academy access emails. The completed Checkout redirect opens the activation page and does not prove payment.

## Activate production

1. Confirm the access durations, Accelerator end date and refund policy. Update the Terms, Privacy and Refund Policy pages with the approved offer details. Set `VITE_SUMMIT_LEGAL_READY=true` after review.
2. Use the Summit domain as the production origin. Configure the four live Stripe Price IDs. Use `ACADEMY_STRIPE_MODE=live` with a live API key and the live webhook endpoint’s signing secret. Keep the metadata signing secret stable for existing Stripe orders.
3. Verify the existing scheduler, access-code tables and grants. Enable paid access, purchase codes, verified email activation and transactional access email. Verify the Lovable transactional sender delivers to an owner inbox before taking customer payments.
4. Check all four offers, then verify a paid purchase through Stripe, scheduler receipt, access email, purchase-email verification, and activation. Confirm repeated delivery and activation leave the original access window intact. Check a refund revokes only the corresponding order and an older Shopify or imported ticket still opens the correct lessons.

Disputed and partly refunded purchases are held for review. Turning off `ACADEMY_STRIPE_CHECKOUT_ENABLED` stops new Stripe checkouts. Keep the Stripe webhook and read access configured so the app can reconcile previously sold orders.

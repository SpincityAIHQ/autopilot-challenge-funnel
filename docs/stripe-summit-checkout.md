# Direct Summit checkout

The Summit site offers Full Summit and Autopilot Accelerator as one-time purchases. Both use Stripe Checkout and the academy’s existing purchase-email activation. Neither purchase depends on Skool. Existing grants from Shopify, HighLevel, Skool and imports keep their existing verification paths.

| Offer | New order grants |
| --- | --- |
| Full Summit | `vault` opens all five Summit recordings and the Emerald Vault. |
| Autopilot Accelerator | `vault` and `accelerator` open Full Summit, the Emerald Vault and the Accelerator classroom. Each grant has its own access term. |

## Configure test checkout

Use an isolated HTTPS preview and Stripe test keys. Create one fixed, one-time USD Price per offer. Set `ACADEMY_STRIPE_MODE=test`, give `ACADEMY_STRIPE_PUBLIC_ORIGIN` the exact preview origin without a trailing slash, and set the corresponding `PRICE_ID` and `AMOUNT_CENTS` values from `.env.example`. Set distinct checkout metadata and Stripe webhook secrets in server Secrets. The rate limiter needs a working Supabase connection and `RATE_LIMIT_HMAC_SECRET`.

Set `ACADEMY_STRIPE_ACCESS_TERMS_JSON` to `vault` and `accelerator` term objects. Each takes `hours` as a positive integer, `starts` as `"redemption"` and `version` as a nonempty label for the agreed terms. Enable the Accelerator offer only with a future `ACADEMY_STRIPE_ACCELERATOR_ENDS_AT` ISO timestamp with timezone. Stripe records the price and terms for each checkout so later catalog edits apply to new purchases. Existing Shopify and HighLevel terms use their original settings.

Register a Stripe webhook for your account at `/api/public/webhooks/stripe`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated` and `charge.dispute.closed`. The Stripe key needs to read Prices, Checkout Sessions, line items, PaymentIntents, Charges and Disputes, and create Checkout Sessions. Set `ACADEMY_STRIPE_CHECKOUT_ENABLED=true` only in the test preview while validating the handoff.

Sign in through the app’s owner login and complete both purchases with Stripe test cards. Verify the label, amount, cancellation return, receipt email address and confirmation return. Test-mode webhook requests never create academy grants or send academy access emails. The completed Checkout redirect opens the activation page and does not prove payment.

## Activate production

1. Confirm both prices, access durations, Accelerator end date and refund policy. Update the Terms, Privacy and Refund Policy pages with the approved offer details. Set `VITE_SUMMIT_LEGAL_READY=true` after review.
2. Use the Summit domain as the production origin. Configure the live Stripe Prices and corresponding amounts. Use `ACADEMY_STRIPE_MODE=live` with a live API key and the live webhook endpoint’s signing secret. Keep the metadata signing secret stable for existing Stripe orders.
3. Verify the existing scheduler, access-code tables and grants. Enable paid access, purchase codes, verified email activation and transactional access email. Verify the Lovable transactional sender delivers to an owner inbox before taking customer payments.
4. Check both offers, then verify a paid purchase through Stripe, scheduler receipt, access email, purchase-email verification, and activation. Confirm repeated delivery and activation leave the original access window intact. Check a refund revokes only the corresponding order and an older Shopify or imported ticket still opens the correct lessons.

Disputed and partly refunded purchases are held for review. Turning off `ACADEMY_STRIPE_CHECKOUT_ENABLED` stops new Stripe checkouts. Keep the Stripe webhook and read access configured so the app can reconcile previously sold orders.

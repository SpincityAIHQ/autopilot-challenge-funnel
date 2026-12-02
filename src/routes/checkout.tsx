import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AcademyFrame } from "@/components/AcademyFrame";
import { useQaReviewMode } from "@/hooks/use-qa-review";
import { SUPPORT_TEXT_HREF, SUPPORT_TEXT_NUMBER } from "@/lib/academy";
import { academyJoinHref } from "@/lib/academy-navigation";
import { ACADEMY_DIRECT_TICKET_PRICES } from "@/lib/academy-ticket-catalogue";
import { applyReserveNoStoreHeaders } from "@/lib/reserve-headers";

const searchSchema = z.object({
  status: z.enum(["canceled", "policy", "unavailable"]).optional().catch(undefined),
});

const getOffers = createServerFn({ method: "GET" }).handler(async () => {
  await applyReserveNoStoreHeaders();
  const { academyStripeOffers } = await import("@/lib/academy-checkout.server");
  return academyStripeOffers();
});

export const Route = createFileRoute("/checkout")({
  validateSearch: (input) => searchSchema.parse(input),
  loader: () => getOffers(),
  head: () => ({
    meta: [
      { title: "Summit & Accelerator Access | AI AutoPilot" },
      {
        name: "description",
        content: "Compare General Admission, Summit + VIP, Full Summit and Accelerator access.",
      },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "/checkout" }],
  }),
  component: Checkout,
});

const OFFER_DETAILS = [
  {
    tier: "ga",
    id: "ga",
    name: "General Admission",
    includes: ["Day 1 and Day 2 main Summit recordings", "Lesson notes and activity sheets"],
  },
  {
    tier: "vip",
    id: "vip",
    name: "Summit + VIP",
    includes: ["Both main Summit recordings", "Both recorded VIP after-hours rooms"],
  },
  {
    tier: "vault",
    id: "full-summit",
    name: "Full Summit + Emerald Vault",
    includes: [
      "All five Summit recordings, including both VIP rooms and the Day 3 Emerald intensive",
      "Emerald Vault templates, playbooks and tools",
    ],
  },
  {
    tier: "accelerator",
    id: "accelerator",
    name: "Autopilot Accelerator",
    includes: [
      "Everything in Full Summit, including the Emerald Vault",
      "Accelerator class replays and activity sheets",
      "Your personal lesson checklist and progress tracker",
    ],
  },
] as const;

const STATUS_MESSAGES = {
  canceled: "You returned from checkout. If you already paid, check your inbox for access.",
  policy: "Review and accept the policies before continuing to secure checkout.",
  unavailable: "Secure checkout could not open. Try again in a moment or contact support.",
};

function formatUsd(amountCents: number) {
  const digits = amountCents % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amountCents / 100);
}

function duration(hours: number) {
  if (hours % 24 === 0) {
    const days = hours / 24;
    return `${days} ${days === 1 ? "day" : "days"}`;
  }
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

const cutoffFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "America/New_York",
});

function Checkout() {
  const offers = Route.useLoaderData();
  const { status } = Route.useSearch();
  const qaReview = useQaReviewMode();
  const checkoutAvailable = Object.values(offers).some(
    (offer) => offer && (!qaReview || offer.testMode),
  );

  return (
    <AcademyFrame>
      <section className="academy-section">
        <div className="academy-section-heading">
          <h1>Choose your AI AutoPilot access</h1>
          <p className="academy-lead">
            Start with the main Summit replays or get VIP, Emerald Vault, and Accelerator access.
          </p>
        </div>

        {status ? (
          <p role="status" className="academy-status mb-6">
            {STATUS_MESSAGES[status]}
          </p>
        ) : null}
        {!checkoutAvailable && !status ? (
          <p role="status" className="academy-status mb-6">
            Checkout is currently unavailable.
          </p>
        ) : null}

        <div className="academy-two">
          {OFFER_DETAILS.map((details) => {
            const offer = offers[details.tier];
            const purchasable = offer && (!qaReview || offer.testMode);
            return (
              <article
                className={`academy-card academy-offer scroll-mt-24 ${details.tier === "accelerator" ? "academy-card-featured" : ""}`}
                key={details.tier}
                id={details.id}
                aria-labelledby={`${details.id}-title`}
              >
                <h2 id={`${details.id}-title`}>{details.name}</h2>
                <p className="academy-price">
                  {formatUsd(ACADEMY_DIRECT_TICKET_PRICES[details.tier])}{" "}
                  <small>USD · one-time</small>
                </p>
                <ul className="list-disc space-y-2 pl-5">
                  {details.includes.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                {offer ? (
                  <p className="academy-muted">
                    {duration(offer.accessHours)} of access after activation
                    {offer.programmeEndsAt
                      ? `, through ${cutoffFormat.format(new Date(offer.programmeEndsAt))} Eastern at the latest`
                      : ""}
                    .
                    {details.tier === "accelerator"
                      ? ` Your included Summit and Vault access lasts ${duration(offer.summitAccessHours)} after activation.`
                      : ""}
                  </p>
                ) : null}

                {purchasable ? (
                  <form
                    method="post"
                    action={`/api/public/checkout/${details.tier}`}
                    className="mt-auto w-full pt-5"
                  >
                    <label className="mb-4 flex items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        name="acceptedPolicies"
                        required
                        className="mt-1 size-4 shrink-0"
                      />
                      <span>
                        I agree to the{" "}
                        <Link to="/terms" className="underline">
                          terms
                        </Link>{" "}
                        and{" "}
                        <Link to="/refund-policy" className="underline">
                          refund policy
                        </Link>
                        .
                      </span>
                    </label>
                    {offer.testMode ? (
                      <p className="academy-muted mb-3">Test checkout. No real charge.</p>
                    ) : null}
                    <button className="academy-button" type="submit">
                      Continue to {offer.testMode ? "test" : "secure"} checkout
                    </button>
                  </form>
                ) : checkoutAvailable ? (
                  <p className="academy-muted">
                    Checkout is currently unavailable for this option.
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>

        <div className="academy-callout academy-card academy-card-gold">
          <div>
            <h2>Open your purchase</h2>
            <p>
              After payment is confirmed, check your inbox for an access email. Sign in with the
              email you used at checkout, then activate your purchased lessons.
            </p>
          </div>
          <a className="academy-button academy-button-secondary" href="/redeem">
            Activate my access
          </a>
        </div>

        <div className="academy-actions">
          <a className="academy-text-button" href={academyJoinHref("/class")}>
            Start the free training
          </a>
          <Link to="/privacy" className="academy-text-button">
            Privacy
          </Link>
          <a className="academy-text-button" href={SUPPORT_TEXT_HREF}>
            Text support at {SUPPORT_TEXT_NUMBER}
          </a>
        </div>
      </section>
    </AcademyFrame>
  );
}

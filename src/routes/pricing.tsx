import { createFileRoute } from "@tanstack/react-router";
import { AcademyFrame } from "@/components/AcademyFrame";
import { FullSummitOffer, InnerCityOffer } from "@/components/SummitOffers";
import { CANONICAL_HOME_URL } from "@/lib/site-meta";

const PRICING_TITLE = "Pricing — AI AutoPilot Summit";
const PRICING_DESCRIPTION =
  "Compare the Full Summit and Inner City offers, see what each includes, and choose your next step.";
const PRICING_URL = `${CANONICAL_HOME_URL}/pricing`;

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: PRICING_TITLE },
      { name: "description", content: PRICING_DESCRIPTION },
      { property: "og:title", content: PRICING_TITLE },
      { property: "og:description", content: PRICING_DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: PRICING_URL },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: PRICING_URL }],
  }),
  component: PricingPage,
});

function PricingPage() {
  return (
    <AcademyFrame>
      <section className="academy-hero academy-hero-stacked" aria-labelledby="pricing-title">
        <p className="academy-eyebrow">AI AutoPilot Summit</p>
        <h1 id="pricing-title">Choose your next step.</h1>
        <p className="summit-offer-lead">
          Compare the Full Summit and Inner City offers, see what each includes, and choose the one
          that fits your next step.
        </p>
      </section>
      <FullSummitOffer />
      <InnerCityOffer />
    </AcademyFrame>
  );
}

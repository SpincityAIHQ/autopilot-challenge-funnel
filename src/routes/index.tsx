import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AcademyFrame } from "@/components/AcademyFrame";
import { useAcademySession } from "@/lib/academy-client";
import { FreeTrainingEvent, FullSummitOffer, InnerCityOffer, SummitSalesVideo } from "@/components/SummitOffers";
import { SUMMIT_TITLE, SUMMIT_DESCRIPTION, CANONICAL_HOME_URL, SOCIAL_IMAGE_URL } from "@/lib/site-meta";
/** Summit #2: two public days, live online, January 9–10, 2027, 12:00–6:00 PM ET both days. */
const SUMMIT_2_EVENT = {
  "@context": "https://schema.org",
  "@type": "Event",
  name: "AI AutoPilot Summit #2",
  description: "Two public days of AI AutoPilot Summit, live online.",
  startDate: "2027-01-09T12:00:00-05:00",
  endDate: "2027-01-10T18:00:00-05:00",
  eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
  eventStatus: "https://schema.org/EventScheduled",
  location: { "@type": "VirtualLocation", url: CANONICAL_HOME_URL },
  image: [SOCIAL_IMAGE_URL],
  organizer: { "@type": "Organization", name: "SpinCityHQ", url: CANONICAL_HOME_URL },
};
/** Free Training: our newest webinar, free to attend, Sunday, January 3, 2027 at 6:00 PM ET. */
const FREE_TRAINING_EVENT = {
  "@context": "https://schema.org",
  "@type": "Event",
  name: "AI AutoPilot Free Training",
  description: "Our newest webinar, free to attend, and the front door to AI AutoPilot Summit #2.",
  startDate: "2027-01-03T18:00:00-05:00",
  isAccessibleForFree: true,
  eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
  eventStatus: "https://schema.org/EventScheduled",
  location: { "@type": "VirtualLocation", url: CANONICAL_HOME_URL },
  image: [SOCIAL_IMAGE_URL],
  organizer: { "@type": "Organization", name: "SpinCityHQ", url: CANONICAL_HOME_URL },
};
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [{ title: SUMMIT_TITLE }, { name: "description", content: SUMMIT_DESCRIPTION }],
    links: [{ rel: "canonical", href: CANONICAL_HOME_URL }],
    scripts: [
      { type: "application/ld+json", children: JSON.stringify(FREE_TRAINING_EVENT) },
      { type: "application/ld+json", children: JSON.stringify(SUMMIT_2_EVENT) },
    ],
  }),
  component: Home,
});
/**
 * Brand-new visitors see three things only: the headline, the video and the
 * sign-up. The purchase blocks appear once someone is signed in.
 */
function Home() {
  const session = useAcademySession();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const signedIn = mounted && !session.loading && Boolean(session.email);
  return (
    <AcademyFrame>
      <section className="academy-hero academy-hero-stacked landing-headline">
        <h1>
          Your expertise.
          <br />
          Your business.
          <br />
          <em>Your AI team.</em>
        </h1>
      </section>
      <div id="how-it-works" style={{ scrollMarginTop: 100 }}>
        <SummitSalesVideo />
      </div>
      <FreeTrainingEvent />
      {signedIn ? (
        <>
          <FullSummitOffer />
          <InnerCityOffer />
        </>
      ) : null}
    </AcademyFrame>
  );
}

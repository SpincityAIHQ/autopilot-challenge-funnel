import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AcademyFrame } from "@/components/AcademyFrame";
import { SupportPanel } from "@/components/OpenAccess";
import {
  LESSONS,
  lessonHref,
  tierAllows,
  type Ticket,
} from "@/lib/academy";
import { academyApi, useAcademySession, useCatalogue } from "@/lib/academy-client";

export const Route = createFileRoute("/summit")({
  head: () => ({
    meta: [
      { title: "Summit sessions | AI AutoPilot" },
      {
        name: "description",
        content: "Explore the five recorded AI AutoPilot Summit sessions and get access.",
      },
      { property: "og:title", content: "Summit sessions | AI AutoPilot" },
      {
        property: "og:description",
        content: "Five recorded Summit sessions, each with notes, an activity sheet and your tutor.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Summit,
});

/** The five paid Summit recordings, in the order they are meant to be watched. */
const SUMMIT_IDS = [
  "business-before-ai",
  "hire-the-ai-team",
  "coordinate-the-business",
  "measure-the-system",
  "own-the-platform",
];

function Summit() {
  const session = useAcademySession();
  const catalogue = useCatalogue();
  const [access, setAccess] = useState<{ email: string; grants: string[]; ticket: Ticket } | null>(null);
  useEffect(() => {
    const email = session.email;
    if (!email) return;
    let active = true;
    academyApi<{ grants: string[]; ticket: Ticket }>("dashboard")
      .then((d) => {
        if (active) setAccess({ email, grants: d.grants ?? [], ticket: d.ticket });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [session.email]);
  const current = access?.email === session.email ? access : null;
  const lessons = SUMMIT_IDS.map((id) => LESSONS.find((l) => l.id === id)!).filter(Boolean);
  return (
    <AcademyFrame ticket={current?.ticket}>
      <section className="academy-section">
        <div className="academy-section-heading">
          <p className="academy-eyebrow">Summit · recorded August 29–31, 2026</p>
          <h1>Welcome to the Summit.</h1>
          <p className="academy-lead">
            Three days, recorded and waiting for you. Pick a session and step into the classroom.
          </p>
        </div>

        <div className="academy-learning-grid">
          {lessons.map((l, i) => {
            const unlocked = current ? tierAllows(current.grants, l.tier) : false;
            const connected = catalogue ? catalogue.connected.includes(l.id) : true;
            const minimumTicket = l.tier === "ga" ? "General Admission" : l.tier === "vip" ? "Summit + VIP" : "Full Summit";
            return (
              <article className="academy-card" key={l.id} data-locked={!unlocked}>
                <span className="academy-number">
                  {String(i + 1).padStart(2, "0")} / {l.stage}
                </span>
                <h2>{l.title}</h2>
                <p>{l.summary}</p>
                <p className="academy-muted">
                  {unlocked
                    ? connected
                      ? "Ready to watch."
                      : "Recording not connected yet."
                    : `Requires ${minimumTicket} or higher.`}
                </p>
                <a
                  className={`academy-button ${unlocked ? "" : "academy-button-secondary"}`}
                  href={unlocked ? lessonHref(l.id) : "#tickets"}
                >
                  {unlocked ? "Open the classroom" : "Get access"}
                </a>
              </article>
            );
          })}
        </div>

        <div className="mt-12 scroll-mt-24" id="tickets">
          <SupportPanel heading="Choose your access" />
        </div>
        <div className="academy-callout academy-card academy-card-gold">
          <div>
            <p className="academy-eyebrow">Already purchased?</p>
            <h2>Activate your ticket.</h2>
            <p>
              Sign in with the email you used at checkout and activate your ticket when you are ready
              to begin. Previously issued purchase codes still work on the same page.
            </p>
          </div>
          <a className="academy-button academy-button-secondary" href="/redeem">
            Activate my purchased lessons
          </a>
        </div>
      </section>
    </AcademyFrame>
  );
}

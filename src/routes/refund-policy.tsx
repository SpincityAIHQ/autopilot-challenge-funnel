import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/refund-policy")({
  head: () => ({
    meta: [
      { title: "Refund Policy — AI AutoPilot Summit" },
      {
        name: "description",
        content:
          "How to request a refund for an AI AutoPilot Summit purchase through Paddle within 14 days, and how to get help with access.",
      },
      { property: "og:url", content: "/refund-policy" },
    ],
    links: [{ rel: "canonical", href: "/refund-policy" }],
  }),
  component: Refunds,
});

const CONTACT = "Sebastian@spincityhq.com";

function Refunds() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-16 text-muted-foreground">
      <Link to="/" className="text-xs hover:text-foreground">
        ← Home
      </Link>
      <p className="eyebrow mt-4">Refund Policy</p>
      <h1 className="mt-3 font-display text-2xl text-foreground">Refund Policy</h1>
      <p className="mt-2 text-xs uppercase tracking-widest text-muted-foreground">
        Last updated: 2026-12-29
      </p>

      <div className="mt-8 space-y-4 text-sm leading-relaxed">
        <h2 className="mt-6 font-heading text-base text-foreground">If your receipt is from Paddle</h2>
        <p>
          Paddle is the merchant of record for orders placed through its checkout. To request a
          refund, go to{" "}
          <a className="underline" href="https://paddle.net/">
            Paddle buyer support
          </a>{" "}
          with the email address and transaction number on your receipt. Explain what happened,
          including whether you were charged twice, bought the wrong offer, or could not access
          your order.
        </p>
        <p>
          You may request a refund through Paddle within 14 days of purchase. Paddle reviews each
          request under its{" "}
          <a className="underline" href="https://www.paddle.com/legal/refund-policy">
            refund policy
          </a>{" "}
          and applicable consumer law. A full refund ends the access supplied by that order. Your
          statutory rights still apply, including any longer period required by law.
        </p>

        <h2 className="mt-6 font-heading text-base text-foreground">Earlier orders placed another way</h2>
        <p>
          Contact SpincityHQ LLC directly at{" "}
          <a className="underline" href={`mailto:${CONTACT}`}>
            {CONTACT}
          </a>
          . Include your purchase email, what you bought, the payment date and your payment
          reference so we can look up the order.
        </p>

        <h2 className="mt-6 font-heading text-base text-foreground">If you need help opening your access</h2>
        <p>
          Email us from your purchase address and tell us what you are trying to open. We can help
          with access. You can also request a refund directly from Paddle for a Paddle order.
        </p>

        <p className="mt-8 text-xs">
          SpincityHQ LLC · Atlanta, GA ·{" "}
          <a className="underline" href={`mailto:${CONTACT}`}>
            {CONTACT}
          </a>
          . See also our <Link className="underline" to="/terms">terms</Link>.
        </p>
      </div>
    </main>
  );
}

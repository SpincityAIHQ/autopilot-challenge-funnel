import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — AI AutoPilot Summit" },
      {
        name: "description",
        content:
          "Who runs the AI AutoPilot Summit, what each purchase includes, how Paddle handles payment, and the rules for using the site.",
      },
      { property: "og:url", content: "/terms" },
    ],
    links: [{ rel: "canonical", href: "/terms" }],
  }),
  component: Terms,
});

const CONTACT = "Sebastian@spincityhq.com";

function Terms() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-16 text-muted-foreground">
      <Link to="/" className="text-xs hover:text-foreground">
        ← Home
      </Link>
      <p className="eyebrow mt-4">Terms of Service</p>
      <h1 className="mt-3 font-display text-2xl text-foreground">Terms of Service</h1>
      <p className="mt-2 text-xs uppercase tracking-widest text-muted-foreground">
        Last updated: 2026-12-29
      </p>

      <div className="mt-8 space-y-4 text-sm leading-relaxed">
        <h2 className="mt-6 font-heading text-base text-foreground">Agreeing to these terms</h2>
        <p>
          SpincityHQ LLC operates this site and the AI AutoPilot Summit learning experience. By
          creating an account, using the site or making a purchase, you agree to these terms with
          SpincityHQ LLC. If you do not agree, please do not use the site.
        </p>

        <h2 className="mt-6 font-heading text-base text-foreground">What you get</h2>
        <ul className="list-disc space-y-3 pl-5">
          <li>
            <strong className="text-foreground">Free Training.</strong> Free to attend on Sunday,
            January 3, 2027 at 6:00 PM ET. Entry is through a free account. No payment is taken.
          </li>
          <li>
            <strong className="text-foreground">AI AutoPilot Summit — Full Summit.</strong> A
            one-time US $197 purchase. It includes the Summit #1 recordings (September, all five
            days, watchable in your classroom) and a ticket to Summit #2, two public days live
            online on Saturday, January 9 and Sunday, January 10, 2027, 12:00–6:00 PM ET both days.
          </li>
          <li>
            <strong className="text-foreground">Inner City.</strong> A one-time US $11,000
            purchase for the top tier of our Masters community. After payment, our team welcomes
            you into Inner City using the email you used at checkout.
          </li>
        </ul>
        <p>
          Each purchase is digital and carries no recurring charge. The price you pay is the amount
          shown at checkout and on your receipt.
        </p>

        <h2 className="mt-6 font-heading text-base text-foreground">Payment and receipts</h2>
        <p>
          Our online order process is conducted by our reseller Paddle.com. Paddle.com is the
          Merchant of Record for orders placed through its checkout. Paddle provides payment
          customer service and handles returns. You buy from Paddle as our authorized reseller. Paddle shows the
          currency, any applicable tax and your total before payment, handles billing and issues
          your receipt. Its{" "}
          <a className="underline" href="https://www.paddle.com/legal/checkout-buyer-terms">
            buyer terms
          </a>{" "}
          apply to that transaction. For an earlier order placed another way, contact us with your
          order details.
        </p>

        <h2 className="mt-6 font-heading text-base text-foreground">Delivery and use</h2>
        <p>
          Create your account, or sign in, with the same email you use at checkout. Your access
          opens in your classroom once the payment is confirmed. If your access stays locked, email
          us from your purchase address with your receipt number so we can find the order.
        </p>
        <p>
          Your purchase gives you access for your own use. Please get our permission before
          reselling or distributing recordings or materials, sharing paid files, or giving others
          access through your account.
        </p>

        <h2 className="mt-6 font-heading text-base text-foreground">No guarantees</h2>
        <p>
          No income, sales or specific business-outcome guarantees are made. What you build during
          and after the Summit depends on the work you bring and the effort you continue after the
          sessions end.
        </p>

        <h2 className="mt-6 font-heading text-base text-foreground">Acceptable use</h2>
        <p>
          Do not use this site unlawfully, commit fraud, send spam, infringe intellectual property,
          share malicious software, probe security, scrape protected content, or interfere with the
          classroom or other members. Keep your sign-in links and account access private.
        </p>

        <h2 className="mt-6 font-heading text-base text-foreground">Ownership</h2>
        <p>
          SpincityHQ LLC and its licensors own the Summit recordings, lessons, videos, software,
          documentation and branding. Your access for your own use does not transfer ownership. We
          do not guarantee uninterrupted or error-free service.
        </p>

        <h2 className="mt-6 font-heading text-base text-foreground">When access ends</h2>
        <p>
          You can stop using the site at any time. We may suspend or end access for material breach
          of these terms, non-payment, security or fraud risk, or repeated or serious policy
          violations. A full refund ends only the access supplied by that order; separate purchases
          remain unaffected. See our{" "}
          <Link className="underline" to="/refund-policy">
            refund policy
          </Link>{" "}
          for refunds. Your rights under applicable consumer law still apply.
        </p>

        <p className="mt-8 text-xs">
          SpincityHQ LLC · Atlanta, GA ·{" "}
          <a className="underline" href={`mailto:${CONTACT}`}>
            {CONTACT}
          </a>
        </p>
      </div>
    </main>
  );
}

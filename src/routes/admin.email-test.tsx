import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

/**
 * Owner-only page for the inbox test: sends one Summit email template to the
 * verified owner address, so the sender can be checked in a real inbox.
 * The server fixes the recipient and refuses anyone but the signed-in owner.
 */
export const Route = createFileRoute("/admin/email-test")({
  head: () => ({
    meta: [
      { title: "Email test — internal" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "description", content: "Internal owner email test." },
    ],
  }),
  component: EmailTestPage,
});

const LABELS: Record<string, string> = {
  "academy-access-activated": "Payment confirmation (access opened)",
  "academy-purchase-access-code": "Purchase access code",
  "academy-account-welcome": "Free account welcome",
  "academy-never-started": "Reminder: not started",
  "academy-learning-inactivity": "Reminder: paused learning",
};

type Info = { templates: string[]; ownerTestReady: boolean };

function EmailTestPage() {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [results, setResults] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch("/api/public/admin/academy-email-test", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Sign in at /admin/owner-login with the owner account first.");
        setInfo((await res.json()) as Info);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  async function send(template: string) {
    setResults((r) => ({ ...r, [template]: "Sending…" }));
    const res = await fetch("/api/public/admin/academy-email-test", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ template, runId: `t${Date.now()}` }),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as { accepted?: boolean; reason?: string | null } | null;
    setResults((r) => ({
      ...r,
      [template]: body?.accepted
        ? "Accepted by the email service. Check your inbox for the sender."
        : `Not sent: ${body?.reason ?? res.status}`,
    }));
  }

  return (
    <main className="mx-auto max-w-2xl px-5 py-16 text-muted-foreground">
      <h1 className="font-display text-2xl text-foreground">Email test</h1>
      <p className="mt-2 text-sm">Each button sends one test email to the owner inbox only.</p>
      {error ? <p className="mt-6 text-sm text-foreground">{error}</p> : null}
      {info && !info.ownerTestReady ? (
        <p className="mt-6 text-sm text-foreground">The owner email test is switched off on the server.</p>
      ) : null}
      <ul className="mt-8 space-y-4">
        {info?.templates.map((t) => (
          <li key={t} className="flex flex-wrap items-center gap-3">
            <button type="button" className="academy-button" onClick={() => send(t)} disabled={!info.ownerTestReady}>
              Send: {LABELS[t] ?? t}
            </button>
            {results[t] ? <span className="text-xs">{results[t]}</span> : null}
          </li>
        ))}
      </ul>
    </main>
  );
}

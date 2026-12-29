import { useCallback, useState } from "react";
import { VideoSlot } from "./VideoSlot";
import { normalizeVideoEmbedUrl } from "@/lib/video-embed";
import { academyJoinHref } from "@/lib/academy-navigation";
import { paddleOffer, type PaddleOfferId } from "@/lib/paddle-offers";

/**
 * Landing-page selling blocks: the sales video slot, the Full Summit bundle
 * and the Inner City end offer. Checkout runs in Paddle's own overlay; this
 * page never sees card details and never grants access. Access opens only
 * after Paddle's signed notification is verified against Paddle's API.
 */

type PaddleGlobal = {
  Environment: { set: (env: "sandbox" | "production") => void };
  Initialize: (options: { token: string }) => void;
  Checkout: {
    open: (options: {
      items: { priceId: string; quantity: number }[];
      customData?: Record<string, string>;
      settings?: { displayMode?: "overlay"; theme?: "dark" | "light"; successUrl?: string };
    }) => void;
  };
};

const PADDLE_SCRIPT = "https://cdn.paddle.com/paddle/v2/paddle.js";
let paddleReady: Promise<PaddleGlobal> | null = null;

function paddleToken(): string | null {
  const raw = (import.meta.env as Record<string, string | undefined>).VITE_PADDLE_CLIENT_TOKEN;
  const token = typeof raw === "string" ? raw.trim() : "";
  return /^(live|test)_[A-Za-z0-9]{10,}$/.test(token) ? token : null;
}

function loadPaddle(token: string): Promise<PaddleGlobal> {
  if (paddleReady) return paddleReady;
  paddleReady = new Promise<PaddleGlobal>((resolve, reject) => {
    const start = () => {
      const paddle = (window as unknown as { Paddle?: PaddleGlobal }).Paddle;
      if (!paddle) return reject(new Error("PADDLE_UNAVAILABLE"));
      if (token.startsWith("test_")) paddle.Environment.set("sandbox");
      paddle.Initialize({ token });
      resolve(paddle);
    };
    if ((window as unknown as { Paddle?: PaddleGlobal }).Paddle) return start();
    const script = document.createElement("script");
    script.src = PADDLE_SCRIPT;
    script.async = true;
    script.onload = start;
    script.onerror = () => reject(new Error("PADDLE_UNAVAILABLE"));
    document.head.appendChild(script);
  }).catch((error) => {
    paddleReady = null;
    throw error;
  });
  return paddleReady;
}

export function PaddleCheckoutButton({ offer, label, className }: { offer: PaddleOfferId; label: string; className?: string }) {
  const token = paddleToken();
  const [state, setState] = useState<"idle" | "opening" | "error">("idle");
  const open = useCallback(async () => {
    if (!token) return;
    setState("opening");
    try {
      const paddle = await loadPaddle(token);
      paddle.Checkout.open({
        items: [{ priceId: paddleOffer(offer).priceId, quantity: 1 }],
        customData: { offer },
        settings: {
          displayMode: "overlay",
          theme: "dark",
          successUrl: `${window.location.origin}${academyJoinHref("/learn")}`,
        },
      });
      setState("idle");
    } catch {
      setState("error");
    }
  }, [offer, token]);

  return (
    <div className="summit-offer-cta">
      <button
        type="button"
        className={className ?? "academy-button summit-offer-button"}
        onClick={open}
        disabled={!token || state === "opening"}
        data-price-id={paddleOffer(offer).priceId}
      >
        {state === "opening" ? "Opening secure checkout…" : label}
      </button>
      {!token ? (
        <p className="academy-muted summit-offer-fine">Secure checkout is being connected.</p>
      ) : state === "error" ? (
        <p className="academy-muted summit-offer-fine" role="alert">
          Checkout could not open. Refresh the page and try again.
        </p>
      ) : null}
    </div>
  );
}

/** Sales video area: an empty 16:9 slot until the recorded video URL is added. */
export function SummitSalesVideo() {
  const raw = (import.meta.env as Record<string, string | undefined>).VITE_SUMMIT_SALES_VSL_URL;
  const url = normalizeVideoEmbedUrl(raw ?? null);
  return (
    <section className="summit-vsl" aria-label="AI AutoPilot Summit video">
      {url ? (
        <VideoSlot url={url} label="Watch first · AI AutoPilot Summit" className="w-full" />
      ) : (
        <div className="summit-vsl-frame" role="img" aria-label="Video coming soon">
          <span className="academy-eyebrow">AI AutoPilot Summit 2.0</span>
          <p>Video coming soon</p>
        </div>
      )}
    </section>
  );
}

/** Free Training on Sunday, January 3, 2027: the front door to Summit #2 the following weekend. */
export function FreeTrainingEvent() {
  return (
    <section className="academy-section summit-offer summit-offer-free" id="free-training" aria-labelledby="free-training-title">
      <div className="summit-offer-card">
        <p className="academy-eyebrow summit-offer-eyebrow">Free Training · Sunday, January 3, 2027 · 6:00 PM ET</p>
        <h2 id="free-training-title">Start here: Free Training.</h2>
        <p className="summit-offer-lead">
          Join us Sunday, January 3, 2027 at 6:00 PM ET for our newest webinar. It's free to attend,
          and it's your front door to Summit #2 the following weekend, January 9–10, 2027.
        </p>
        <div className="summit-offer-price">
          <span className="summit-offer-amount">Free to attend.</span>
        </div>
        <div className="summit-offer-cta">
          <a className="academy-button summit-offer-button" href={academyJoinHref("/class")}>
            Create your free account
          </a>
        </div>
        <p className="academy-muted summit-offer-fine">Entry is through your free account.</p>
      </div>
    </section>
  );
}

export function FullSummitOffer() {
  return (
    <section className="academy-section summit-offer summit-offer-bundle" id="full-summit" aria-labelledby="full-summit-title">
      <div className="summit-offer-card">
        <p className="academy-eyebrow summit-offer-eyebrow">New Year deal · AI AutoPilot Summit — Full Summit</p>
        <h2 id="full-summit-title">Two Summits. Seven days of action.</h2>
        <p className="summit-offer-lead">
          The $197 Full Summit includes Summit #1 and a ticket to Summit #2, two public days on the
          weekend of January 9–10, 2027, from 12:00 to 6:00 PM ET each day. Five days plus two days equals seven days of action, especially
          updated action January 2027.
        </p>
        <ul className="summit-offer-list">
          <li>
            <strong>Summit #1</strong>
            <span>September, all five days, watchable now.</span>
          </li>
          <li>
            <strong>Summit #2</strong>
            <span>Your ticket to two public days: Saturday, January 9 and Sunday, January 10, 2027, 12:00–6:00 PM ET both days.</span>
          </li>
        </ul>
        <p className="summit-offer-deal">New Year deal: pick it up before the new year and you get both.</p>
        <div className="summit-offer-price">
          <span className="summit-offer-amount">$197</span>
          <span className="summit-offer-terms">one-time · both Summits</span>
        </div>
        <PaddleCheckoutButton offer="full_summit" label="Buy Full Summit · $197 →" />
        <p className="academy-muted summit-offer-fine">
          Secure checkout by Paddle. Your Summit #1 access opens after payment. Create your account
          with the same email you use at checkout.
        </p>
      </div>
    </section>
  );
}

export function InnerCityOffer() {
  return (
    <section className="academy-section summit-offer summit-offer-inner-city" id="inner-city" aria-labelledby="inner-city-title">
      <div className="summit-offer-card summit-offer-card-gold">
        <p className="academy-eyebrow summit-offer-eyebrow">The top tier</p>
        <h2 id="inner-city-title">Inner City</h2>
        <p className="summit-offer-lead">
          Inner City is the top tier of our Masters community, where we build alongside you so you put
          your AI team to work with us, not alone.
        </p>
        <div className="summit-offer-price">
          <span className="summit-offer-amount">$11,000</span>
          <span className="summit-offer-terms">one-time</span>
        </div>
        <PaddleCheckoutButton offer="inner_city" label="Buy Inner City · $11,000 →" />
        <p className="academy-muted summit-offer-fine">
          Secure checkout by Paddle. After payment, our team welcomes you into Inner City using the email
          you use at checkout.
        </p>
      </div>
    </section>
  );
}

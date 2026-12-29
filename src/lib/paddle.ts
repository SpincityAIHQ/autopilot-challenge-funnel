import { resolvePaddlePrice } from "@/utils/payments.functions";

/**
 * Browser-side payment setup.
 *
 * The client token is shipped in the bundle by design; which environment the
 * visitor is in is derived from its prefix so the value stays correct after the
 * build-time swap that puts the live token into the published app.
 */
export type PaddleEnvironment = "sandbox" | "live";

const clientToken = ((import.meta.env as Record<string, string | undefined>).VITE_PAYMENTS_CLIENT_TOKEN ?? "").trim();

export function getPaddleEnvironment(): PaddleEnvironment {
  return clientToken.startsWith("test_") ? "sandbox" : "live";
}

/** True only when a real token is present; without it the buy buttons stay disabled. */
export function hasPaddleToken(): boolean {
  return /^(live|test)_[A-Za-z0-9]{10,}$/.test(clientToken);
}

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

export async function initializePaddle(): Promise<PaddleGlobal> {
  if (!hasPaddleToken()) throw new Error("PADDLE_TOKEN_MISSING");
  return loadPaddle(clientToken);
}

/** Resolves the app's own price ID to the one the checkout overlay needs. */
export async function getPaddlePriceId(priceId: string): Promise<string> {
  return resolvePaddlePrice({ data: { priceId, environment: getPaddleEnvironment() } });
}

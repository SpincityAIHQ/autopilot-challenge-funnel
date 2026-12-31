/**
 * Server-side payment access.
 *
 * The app never holds provider API keys of its own. Every call is routed
 * through Lovable's connector gateway, which needs the project key plus the
 * connection key for the environment being used. Nothing here reaches the
 * browser: this module is imported only from server functions and webhook
 * handlers.
 */
export type PaddleEnv = "sandbox" | "live";

export const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev/paddle";

function required(env: Record<string, string | undefined>, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`${key} is not configured`);
  return value;
}

/** Connection key for the environment being used: test first, live second. */
export function getConnectionApiKey(env: PaddleEnv, envVars: Record<string, string | undefined> = process.env): string {
  return required(envVars, env === "sandbox" ? "PADDLE_SANDBOX_API_KEY" : "PADDLE_LIVE_API_KEY");
}

/** Signing secret for the environment being used. */
export function getWebhookSecret(env: PaddleEnv, envVars: Record<string, string | undefined> = process.env): string {
  return required(envVars, env === "sandbox" ? "PAYMENTS_SANDBOX_WEBHOOK_SECRET" : "PAYMENTS_LIVE_WEBHOOK_SECRET");
}

/** One authenticated call to the provider API through the gateway. */
export function gatewayFetch(
  env: PaddleEnv,
  path: string,
  init?: RequestInit,
  envVars: Record<string, string | undefined> = process.env,
): Promise<Response> {
  const connectionApiKey = getConnectionApiKey(env, envVars);
  return fetch(`${GATEWAY_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Connection-Api-Key": connectionApiKey,
      "Lovable-API-Key": required(envVars, "LOVABLE_API_KEY"),
      ...init?.headers,
    },
  });
}

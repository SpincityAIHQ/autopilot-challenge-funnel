import { createServerFn } from "@tanstack/react-start";

import { gatewayFetch, type PaddleEnv } from "@/lib/paddle.server";

/**
 * Turns a human-readable price ID (the one stored in the app's offer list) into
 * the provider's internal ID, which is what the checkout overlay actually
 * needs. The internal ID differs between test and live, so it is never stored
 * in the app.
 *
 * A price ID is public information — the browser sends it to open checkout —
 * so this resolver returns nothing private.
 */
export const resolvePaddlePrice = createServerFn({ method: "GET" })
  .inputValidator((data: { priceId: string; environment: PaddleEnv }) => data)
  .handler(async ({ data }) => {
    const response = await gatewayFetch(
      data.environment,
      `/prices?external_id=${encodeURIComponent(data.priceId)}`,
    );
    if (!response.ok) throw new Error("PRICE_LOOKUP_UNAVAILABLE");
    const result = (await response.json()) as { data?: { id?: unknown }[] };
    const id = result.data?.[0]?.id;
    if (typeof id !== "string" || !id) throw new Error("PRICE_NOT_FOUND");
    return id;
  });

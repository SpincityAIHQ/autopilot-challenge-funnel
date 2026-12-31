import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const resolvePaddlePrice = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => z.object({
    priceId: z.enum(["full_summit", "inner_city"]),
    environment: z.enum(["sandbox", "live"]),
  }).parse(data))
  .handler(async ({ data }) => {
    const { gatewayFetch } = await import("./paddle.server");
    const response = await gatewayFetch(data.environment, `/prices?external_id=${encodeURIComponent(data.priceId)}`);
    if (!response.ok) throw new Error("PRICE_LOOKUP_UNAVAILABLE");
    const result = await response.json() as { data?: { id?: unknown }[] };
    const id = result.data?.[0]?.id;
    if (typeof id !== "string" || !/^pri_[a-z0-9]+$/.test(id)) throw new Error("PRICE_NOT_FOUND");
    return id;
  });

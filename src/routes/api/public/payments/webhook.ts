import { createFileRoute } from "@tanstack/react-router";

import type { PaddleEnv } from "@/lib/paddle.server";

/**
 * Provider notifications land here for both environments; the `env` query
 * parameter says which account sent the event, so the handler verifies the
 * signature with that account's secret.
 */
export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const environment: PaddleEnv = url.searchParams.get("env") === "live" ? "live" : "sandbox";
        try {
          const { handlePaddleWebhook } = await import("@/lib/academy-paddle-payments.server");
          return await handlePaddleWebhook(request, environment);
        } catch {
          return new Response("Service unavailable", { status: 503 });
        }
      },
    },
  },
});

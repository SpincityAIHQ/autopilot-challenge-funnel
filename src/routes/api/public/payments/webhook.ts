import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleNativePaddleWebhook } = await import("@/lib/academy-paddle-payments.server");
        return handleNativePaddleWebhook(request);
      },
    },
  },
});

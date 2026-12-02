import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/webhooks/stripe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleStripePaymentWebhook } = await import("@/lib/academy-stripe-payments.server");
        return handleStripePaymentWebhook(request);
      },
    },
  },
});

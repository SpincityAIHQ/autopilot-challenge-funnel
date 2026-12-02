import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/checkout/$tier")({
  server: {
    handlers: {
      GET: async () =>
        new Response(null, {
          status: 302,
          headers: { Location: "/summit", "Cache-Control": "no-store" },
        }),
      POST: async ({ request, params }) => {
        const { handleStripeCheckout } = await import("@/lib/academy-stripe-payments.server");
        return handleStripeCheckout(request, params.tier);
      },
    },
  },
});

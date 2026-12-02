import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/checkout/$tier")({
  server: {
    handlers: {
      GET: async () =>
        new Response(null, {
          status: 302,
          headers: { Location: "/summit", "Cache-Control": "no-store" },
        }),
    },
  },
});

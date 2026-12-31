import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/webhooks/paddle")({
  server: { handlers: { POST: async ({ request }) => {
    try {
      const { handlePaddleWebhook } = await import("@/lib/academy-paddle-payments.server");
      const environment = new URL(request.url).searchParams.get("env") === "sandbox" ? "sandbox" : "live";
      return await handlePaddleWebhook(request, environment);
    } catch { return new Response("Service unavailable", { status: 503 }); }
  } } },
});

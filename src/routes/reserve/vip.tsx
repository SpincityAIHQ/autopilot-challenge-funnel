import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { applyReserveNoStoreHeaders } from "@/lib/reserve-headers";
import { ReserveFrame } from "@/components/reserve/ReserveFrame";
import { RevealOnView } from "@/components/reserve/RevealOnView";
import { FunnelVideoSlot } from "@/components/FunnelVideoSlot";
import { getCommasConfig } from "@/lib/challenge-config";
import { isValidReservationToken } from "@/lib/reservation-token";
import { getReservationByToken } from "@/lib/reservation.functions";
import { SUPPORT_TEXT_NUMBER } from "@/lib/academy";

const searchSchema = z.object({ t: z.string().optional() });

export const Route = createFileRoute("/reserve/vip")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Your reservation — AI AutoPilot 2-Day Summit" },
      { name: "description", content: "See replay and account access for your original Summit reservation." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  beforeLoad: async () => {
    await applyReserveNoStoreHeaders();
  },
  loaderDeps: ({ search }) => ({ t: search.t }),
  loader: async ({ deps }) => {
    if (!deps.t || !isValidReservationToken(deps.t)) {
      throw redirect({ to: "/reserve" });
    }
    const r = await getReservationByToken({ data: { token: deps.t } });
    if (!r) throw redirect({ to: "/reserve" });
    return { first_name: r.first_name, tier: r.tier_reserved, token: deps.t };
  },
  component: ReserveVipPage,
});

function ReserveVipPage() {
  const { first_name, token } = Route.useLoaderData();
  const cfg = getCommasConfig();

  function recordVipReservation() {
    void fetch("/api/public/reserve-upgrade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, step: "vip" }),
      keepalive: true,
    }).catch(() => undefined);
  }

  return (
    <ReserveFrame>
      <main className="mx-auto max-w-3xl px-5 py-14 sm:py-24">
        <RevealOnView delayMs={0}>
          <p className="reserve-eyebrow reserve-eyebrow--centered reserve-gold-text text-center">
            Your original Summit reservation
          </p>
          <h1 className="mt-3 text-center reserve-display reserve-gold-text text-3xl sm:text-[42px] leading-tight">
            General Admission
          </h1>
          <p className="mt-4 text-center reserve-body-lg">
            {first_name ? `${first_name}, ` : ""}the August 29-30 live Summit has ended.
            You can watch the recordings in the Summit classroom.
          </p>
        </RevealOnView>

        <RevealOnView delayMs={80}>
          <FunnelVideoSlot
            url={cfg.sectionVideos.checkout}
            label="Watch: General Admission and the VIP option"
            envKey="VITE_SUMMIT_VIDEO_CHECKOUT"
            className="mt-8"
          />
        </RevealOnView>

        <div className="mt-5 space-y-10">
          <RevealOnView delayMs={160}>
            <section className="reserve-card reserve-card--emerald p-6 sm:p-8">
              <p className="reserve-eyebrow reserve-gold-text">Full Summit access</p>
              <p className="mt-4 reserve-body-lg">
                Get all five Summit recordings, including the VIP rooms and the Day 3 Emerald
                intensive, plus the Emerald Vault.
              </p>
              <a
                href="/checkout#full-summit"
                className="reserve-cta-primary mt-5 block w-full rounded-xl py-4 text-center reserve-body-lg"
              >
                See Full Summit access
              </a>
              <p className="mt-3 text-center reserve-note-15" style={{ opacity: 0.7 }}>
                Already purchased? <a className="underline" href="/redeem">Activate your ticket</a>.
              </p>

              <div className="my-6 flex items-center gap-4">
                <div className="reserve-hairline flex-1" />
                <span className="reserve-eyebrow reserve-gold-text" style={{ paddingTop: 0 }}>
                  or
                </span>
                <div className="reserve-hairline flex-1" />
              </div>

              <Link
                to="/reserve/vault"
                search={{ t: token }}
                onClick={recordVipReservation}
                className="block w-full rounded-xl py-4 text-center reserve-body-lg reserve-gold-btn"
              >
                See what VIP and Emerald include
              </Link>
              <p className="mt-3 text-center reserve-note-15" style={{ opacity: 0.7 }}>
                Questions? Text {SUPPORT_TEXT_NUMBER} about the Accelerator
                or a 1-on-1 consultation.
              </p>
            </section>
          </RevealOnView>
        </div>
      </main>
    </ReserveFrame>
  );
}

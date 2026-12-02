import { SUPPORT_OPTIONS } from "@/lib/academy";

export function SupportPanel({ heading }: { heading?: string }) {
  return (
    <section className="academy-section" style={{ paddingTop: 8 }}>
      <div className="academy-section-heading">
        <h2>{heading ?? "Find your next step"}</h2>
      </div>
      <div className="academy-three">
        {SUPPORT_OPTIONS.map((o) => (
          <article className="academy-card" key={o.id}>
            <p className="academy-eyebrow">{o.eyebrow}</p>
            <h2>{o.title}</h2>
            <p>{o.body}</p>
            <a
              className="academy-button"
              href={o.href}
              {...(o.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            >
              {o.actionLabel}
            </a>
          </article>
        ))}
      </div>
    </section>
  );
}

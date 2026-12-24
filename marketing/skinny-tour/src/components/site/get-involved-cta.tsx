import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { useSignupBoard } from "@/hooks/use-signup-board";
import { hasEnoughSignups, roleTotals } from "@/lib/recruitment";

const STATS = [
  { role: "player", label: "Players" },
  { role: "director", label: "Directors" },
  { role: "facility", label: "Host facilities" },
] as const;

/** Home page band that sends visitors to the Get involved page. */
export function GetInvolvedCta() {
  const { counts } = useSignupBoard();
  const totals = roleTotals(counts);

  return (
    <section aria-labelledby="get-involved-cta-title" className="mx-auto max-w-6xl px-4 pt-10">
      <div className="grid gap-6 rounded-xl border-2 border-ink bg-brand p-5 text-brand-foreground shadow-hard sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="min-w-0">
          <p className="font-mono text-xs font-bold uppercase tracking-widest">Now recruiting</p>
          <h2 id="get-involved-cta-title" className="mt-2 text-5xl sm:text-6xl">
            Play it. Run it. Host it.
          </h2>
          <p className="mt-2 max-w-xl text-base">
            We are signing up players, tournament directors and facilities to host tour stops.
          </p>
          {hasEnoughSignups(counts) ? (
            <dl className="mt-5 grid max-w-md grid-cols-3 gap-2">
              {STATS.map((stat) => (
                <div key={stat.role} className="min-w-0 border-l-2 border-ink pl-3">
                  <dd className="font-mono text-2xl font-bold tabular-nums sm:text-3xl">
                    {totals[stat.role]}
                  </dd>
                  <dt className="text-xs font-bold sm:text-sm">{stat.label}</dt>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-4 text-lg font-bold">Be one of the first to join.</p>
          )}
        </div>
        <Link
          to="/get-involved"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-ink bg-hero px-6 text-base font-bold text-hero-foreground transition-opacity hover:opacity-90"
        >
          Get involved
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

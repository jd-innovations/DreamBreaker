import { Link } from "@tanstack/react-router";
import { ArrowRight, MapPin } from "lucide-react";

import { EVENTS } from "@/lib/tour-data";

export function Hero() {
  const next = EVENTS[0];
  return (
    <section id="top" className="relative isolate overflow-hidden bg-hero text-hero-foreground">
      <img
        src="/images/hero-court.jpg"
        alt="Overhead view of a skinny singles match on a dark indoor court, the two playing halves in red, crowd on both sides"
        width={1942}
        height={809}
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 -z-10 size-full object-cover object-[70%_center] opacity-50"
      />
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-hero/80 via-hero/40 to-transparent md:bg-linear-to-r md:from-hero/80 md:via-hero/35 md:to-transparent" />

      <div className="mx-auto flex min-h-[34rem] max-w-6xl flex-col justify-end px-4 pb-8 pt-40 md:min-h-[38rem] md:justify-center md:py-20">
        <p className="inline-flex w-fit items-center rounded-full border-2 border-brand px-3 py-1 text-sm font-bold text-brand">
          2027 Season
        </p>
        <h1 className="mt-4 max-w-3xl text-7xl sm:text-8xl md:text-9xl">
          Half the court.
          <br />
          <span className="text-brand">All the pressure.</span>
        </h1>
        <p className="mt-4 max-w-md text-base text-hero-muted">
          The home of skinny singles: results, rankings, the player feed and sign-ups for every
          tour stop.
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link
            to="/"
            hash="events"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-base font-bold text-brand-foreground transition-opacity hover:opacity-90"
          >
            Find an event
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <Link
            to="/"
            hash="rankings"
            className="inline-flex min-h-12 items-center justify-center rounded-full border-2 border-hero-foreground/60 px-6 text-base font-bold transition-colors hover:bg-hero-foreground/10"
          >
            See the rankings
          </Link>
        </div>

        {next ? (
          <a
            href={next.registerUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-8 grid max-w-xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 border-hero-foreground/40 bg-hero/85 p-3 transition-colors hover:border-brand"
          >
            <span className="rounded-full bg-brand px-2.5 py-1 text-[0.6875rem] font-bold uppercase tracking-wider text-brand-foreground">
              Next up
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{next.name}</span>
              <span className="flex items-center gap-1 text-sm text-hero-muted">
                <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {next.month} {next.days} · {next.location}
                </span>
              </span>
            </span>
            <ArrowRight className="size-5 shrink-0 text-brand" aria-hidden="true" />
          </a>
        ) : null}
      </div>
      <div className="retro-stripes h-4" aria-hidden="true" />
    </section>
  );
}

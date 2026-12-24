import { ExternalLink, MapPin } from "lucide-react";

import { EVENTS } from "@/lib/tour-data";
import { cn } from "@/lib/utils";

import { LevelBadge, Section } from "./section";

export function Events() {
  return (
    <Section sample id="events" eyebrow="Sign up and play" title="Upcoming events">
      <ul className="grid gap-3 lg:grid-cols-2">
        {EVENTS.map((event) => (
          <li
            key={event.id}
            className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 rounded-xl border-2 border-ink bg-card shadow-hard p-4 text-card-foreground sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center"
          >
            <div className="flex w-[4.75rem] flex-col self-start items-center justify-center rounded-lg bg-hero py-2 text-hero-foreground">
              <span className="text-xs font-bold uppercase tracking-widest text-brand">
                {event.month}
              </span>
              <span className="whitespace-nowrap font-mono text-lg font-bold leading-tight">
                {event.days}
              </span>
              <span className="text-[0.6875rem] text-hero-muted">{event.year}</span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <LevelBadge level={event.level} />
                <span className="font-mono text-xs font-medium text-muted-foreground">
                  {event.points} pts
                </span>
                <span
                  className={cn(
                    "text-xs font-bold",
                    event.status === "Filling fast" ? "text-destructive" : "text-up",
                    event.status === "Opens soon" && "text-muted-foreground",
                  )}
                >
                  {event.status}
                </span>
              </div>
              <h3 className="mt-1.5 text-2xl leading-none tracking-wide">{event.name}</h3>
              <p className="mt-0.5 flex items-start gap-1 text-sm text-muted-foreground">
                <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  {event.location} · {event.venue}
                </span>
              </p>
            </div>
            <a
              href={event.registerUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Register for ${event.name} on Pickleballapp.app`}
              className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-ink bg-brand px-5 text-sm font-bold text-brand-foreground transition-opacity hover:opacity-90 sm:col-span-1"
            >
              Register
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted-foreground">
        Registration opens in a new tab on Pickleballapp.app.
      </p>
    </Section>
  );
}

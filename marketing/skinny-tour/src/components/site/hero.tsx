import { Link } from "@tanstack/react-router";
import { ArrowRight, MapPin, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import heroImage from "@/assets/hero-retro.jpg.asset.json";
import heroLoop from "@/assets/hero-retro-loop.mp4.asset.json";
import { EVENTS } from "@/lib/tour-data";

export function Hero() {
  const next = EVENTS[0];
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  // Start the loop only for visitors who have not asked their device for reduced motion.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    video.muted = true;
    video.play().catch(() => {
      // Autoplay blocked (e.g. low power mode): the still photo stays and the button can start it.
    });
  }, []);

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.muted = true;
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }

  return (
    <section id="top" className="relative isolate overflow-hidden bg-hero text-hero-foreground">
      <img
        src={heroImage.url}
        alt="A player in a striped polo and headband lunges for a low orange ball on a sunlit clay-colored court"
        width={1792}
        height={1008}
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 -z-10 size-full object-cover object-[72%_center]"
      />
      {/* The photo above is the first paint; the loop fades in over it once it plays. */}
      <video
        ref={videoRef}
        src={heroLoop.url}
        poster={heroImage.url}
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
        tabIndex={-1}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="absolute inset-0 -z-10 size-full object-cover object-[72%_center]"
      />
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-hero via-hero/70 to-hero/10 md:bg-linear-to-r md:from-hero md:via-hero/75 md:to-transparent" />

      <button
        type="button"
        onClick={togglePlayback}
        aria-label={playing ? "Pause background video" : "Play background video"}
        className="absolute right-4 top-4 z-10 inline-flex size-10 items-center justify-center rounded-full border border-hero-foreground/30 bg-hero/70 text-hero-foreground transition-colors hover:bg-hero focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand"
      >
        {playing ? (
          <Pause className="size-4" aria-hidden="true" />
        ) : (
          <Play className="size-4" aria-hidden="true" />
        )}
      </button>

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

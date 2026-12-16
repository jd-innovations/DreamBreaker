import { Fragment, type CSSProperties } from "react";
import Link from "next/link";
import { AppleLogo, ArrowRight, Plus, Heart, Lightning, Trophy, Users, UsersThree, Smiley, MapPin, Calendar, CalendarBlank, UserPlus } from "@phosphor-icons/react/dist/ssr";
import { PageShell } from "@/components/layout/page-shell";
import { HERO_IMG, eventCover } from "@/lib/stock-images";
import { createClient } from "@/lib/supabase/server";
import { getPlatformStats } from "@/lib/platform-stats";
import Image from "next/image";
import { SafeImage } from "@/components/shared/safe-image";
import { Reveal } from "@/components/shared/reveal";
import { CountUp } from "@/components/shared/count-up";


// Hero entrance stagger, read by .hero-in / .hero-bar in globals.css.
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

const COMMUNITY_STEPS = [
  { n: 1, icon: Plus, title: "Create in a minute", desc: "Organizers create a round robin in just a few taps." },
  { n: 2, icon: Users, title: "Share the link", desc: "Players join instantly without creating an account." },
  { n: 3, icon: Trophy, title: "Live standings", desc: "Matches are generated automatically and standings update live." },
];

interface FeaturedCard {
  id: string;
  name: string;
  img: string;
  location: string;
  date: string;
  filled: number;
  spots: number;
  prize: string;
  status: string;
  featured: boolean;
}

async function getFeaturedTournaments(): Promise<FeaturedCard[]> {
  try {
    const supabase = await createClient();
    // This is a Server Component — there's no viewer-local clock to read
    // before hydration, so UTC "today" is the only defensible boundary here
    // (unlike the client-side pages, which use the browser's own local
    // date). Same bug this fixed on /tournaments: status alone never
    // excluded a past event_date, so a tournament stuck in
    // registration_closed with a past date stayed featured indefinitely.
    const todayUtc = new Date().toISOString().slice(0, 10);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase as any)
      .from("tournaments")
      .select("id,name,city,state,cover_img_url,event_date,draw_size,spots_filled,prize_pool_cents,status,featured")
      .in("status", ["open", "filling_fast", "registration_closed"])
      .gte("event_date", todayUtc)
      // Featured first, then soonest events fill the remaining slots.
      .order("featured", { ascending: false })
      .order("event_date", { ascending: true })
      .limit(3);
    const rows = (data ?? []) as Array<{
      id: string; name: string; city: string | null; state: string | null;
      cover_img_url: string | null; event_date: string | null; draw_size: number | null;
      spots_filled: number | null; prize_pool_cents: number | null; status: string; featured: boolean | null;
    }>;
    if (rows.length === 0) return [];
    return rows.map((t) => ({
      id: t.id,
      name: t.name,
      // Same default as the app and the rest of the site (missed on 2026-10-11).
      img: eventCover(t.cover_img_url),
      location: [t.city, t.state].filter(Boolean).join(", "),
      date: t.event_date ? new Date(t.event_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "TBD",
      filled: t.spots_filled ?? 0,
      spots: t.draw_size ?? 0,
      prize: t.prize_pool_cents ? `$${(t.prize_pool_cents / 100).toLocaleString()}` : "—",
      status: t.status,
      featured: !!t.featured,
    }));
  } catch {
    return [];
  }
}

// Landing-page presentation of the shared counts. The query itself lives in
// lib/platform-stats.ts so the auth page renders the same numbers rather than
// its own copy — the fabricated figures existed in both files, and 6.1
// originally only fixed this one.
//
// "PRIZE PAID '25" is gone rather than zeroed: no payouts table exists in this
// schema at all, so a hardcoded "$0" would be just as invented as "$1.2M", and
// would silently stay $0 after payouts ship.
async function getStatTiles(): Promise<{ label: string; value: number | undefined }[]> {
  const stats = await getPlatformStats();

  return [
    { label: "ACTIVE PLAYERS", value: stats?.activePlayers },
    { label: "LIVE TOURNAMENTS", value: stats?.liveTournaments },
    { label: "PARTNERS MATCHED", value: stats?.partnersMatched },
  ];
}

const features = [
  { icon: Lightning, tag: "HOLD MY SPOT", title: "Reserve your slot in seconds", body: "Pay a small non-refundable deposit to lock your tournament entry. It counts toward your entry fee. Confirm later, no scramble." },
  { icon: UserPlus, tag: "PARTNER FINDER", title: "Find playing partners", body: "Swipe left to pass, right to connect. Filter by skill, distance and availability." },
  { icon: Trophy, tag: "BRACKETS", title: "Live brackets & rankings", body: "Auto-generated draws. Live scores and standings." },
];

// The six reasons the app's onboarding asks about ("What brings you to
// PickleballApp?"), with lines from its "All set" screen. Same words on both,
// so the website promises what the app shows on day one (COPY_ALIGNMENT.md).
const reasons = [
  { icon: Users, title: "Find Playing Partners", body: "Compatible players you'll enjoy playing with." },
  { icon: CalendarBlank, title: "Find Community Play", body: "Games and partners when you're available." },
  { icon: Trophy, title: "Play Tournaments", body: "Tournaments and events you'll love." },
  { icon: MapPin, title: "Discover Courts", body: "Courts near you, and a home court to call your own." },
  { icon: UsersThree, title: "Join Groups", body: "Your local pickleball community." },
  { icon: Smiley, title: "Meet Local Players", body: "The players around you, one connection at a time." },
];

export default async function LandingPage() {
  const stats = await getStatTiles();
  // Real open tournaments only. This used to fall back to three invented
  // events, complete with entry fees, prize pools and director names, on a
  // public marketing page (item 6.1).
  const featuredList: FeaturedCard[] = await getFeaturedTournaments();

  return (
    <PageShell overlayHeader>
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-border">
        <div className="absolute inset-0">
          <Image src={HERO_IMG} alt="" fill priority sizes="100vw" className="object-cover object-center opacity-50 dark:opacity-60" />
          <div className="absolute inset-0 bg-black/50" />
          <div className="absolute inset-0 bg-gradient-to-r from-background via-background/85 to-background/20 dark:from-background dark:via-background/70 dark:to-transparent" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:pt-48 lg:pb-32">
          <div className="max-w-3xl">
            <div className="hero-in inline-flex items-center gap-2 mb-6">
              <span className="h-2 w-2 rounded-full bg-primary animate-pulse-glow" />
              <span className="font-mono text-[11px] tracking-[0.35em] text-primary">THE PICKLEBALL OPERATING SYSTEM</span>
            </div>
            <h1 className="font-display text-foreground text-6xl sm:text-7xl lg:text-8xl leading-[0.85] tracking-wide">
              <span className="hero-in inline-block" style={d(100)}>PLAY.</span><br />
              <span className="hero-in inline-block" style={d(220)}>ENGAGE.</span><br />
              <span className="hero-in inline-block text-primary" style={d(340)}>BELONG.</span>
            </h1>
            <div className="hero-bar h-1 w-16 bg-primary my-7" style={d(550)} />
            <p className="hero-in text-base sm:text-lg text-muted-foreground max-w-md" style={d(650)}>
              Compete in elite pickleball tournaments. Find partners. Hold your spot. Earn your rank. Make your mark.
            </p>
            <div className="hero-in mt-9 flex flex-col sm:flex-row gap-3 max-w-xl" style={d(800)}>
              <Link href="/tournaments" className="flex-1">
                <button className="w-full rounded-full h-14 bg-secondary/80 text-foreground hover:bg-secondary border border-border text-sm font-display tracking-[0.2em] flex items-center justify-between px-7 transition-colors" data-testid="hero-explore-btn">
                  EXPLORE TOURNAMENTS <ArrowRight size={18} weight="bold" />
                </button>
              </Link>
              {/* /get-app redirects to the App Store with a campaign token
                  (ct=web_hero) so installs from this button are attributed. */}
              <a
                href="/get-app?ct=web_hero"
                className="sm:flex-1 shrink-0 w-full rounded-full h-14 bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-display tracking-[0.2em] flex items-center justify-between px-7 transition-colors"
                data-testid="hero-download-ios-btn"
              >
                {/* .font-display uppercases everything; keep the brand spelling. */}
                <span>DOWNLOAD FOR <span className="normal-case">iOS</span></span> <AppleLogo size={20} weight="fill" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* STATS */}
      <section className="border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-2 lg:grid-cols-3 gap-y-8">
          {stats.map((s) => (
            <div key={s.label} className="border-l-2 border-primary pl-4">
              <div className="font-display text-4xl lg:text-5xl tracking-wide">{s.value === undefined ? "—" : <CountUp value={s.value} />}</div>
              <div className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground mt-1">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <Reveal className="flex items-end justify-between flex-wrap gap-4 mb-10">
          <div>
            <div className="font-mono text-[11px] tracking-[0.3em] text-primary mb-3">/ THE PLATFORM</div>
            <h2 className="font-display text-4xl sm:text-5xl lg:text-6xl tracking-wide max-w-xl">WHAT BRINGS YOU<br />TO PICKLEBALL APP?</h2>
          </div>
          <p className="text-sm text-muted-foreground max-w-sm">Partners, games, tournaments, courts and groups in one place. No more spreadsheets, no more &quot;DM for partner&quot; posts, no more missed spots.</p>
        </Reveal>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-5">
          {reasons.map((r, i) => (
            <Reveal key={r.title} delay={(i % 3) * 80}>
            <div className="h-full flex items-center gap-3 border border-border rounded-2xl p-4 bg-card">
              <div className="h-9 w-9 flex-shrink-0 rounded-full bg-primary/15 text-primary flex items-center justify-center">
                <r.icon size={18} weight="bold" />
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-sm">{r.title}</div>
                <p className="text-xs text-muted-foreground mt-0.5">{r.body}</p>
              </div>
            </div>
            </Reveal>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {features.map((f, i) => (
            <Reveal key={f.title} delay={i * 80}>
            <div data-testid={`feature-card-${i}`} className="h-full border border-border rounded-2xl p-7 bg-card hover:border-primary motion-safe:hover:-translate-y-1 transition-all duration-300 group">
              <div className="flex items-center justify-between mb-10">
                <div className="h-11 w-11 rounded-full bg-primary/15 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                  <f.icon size={22} weight="bold" />
                </div>
                <span className="font-mono text-[10px] tracking-[0.3em] text-muted-foreground">{f.tag}</span>
              </div>
              <h3 className="font-display text-2xl tracking-wide mb-2">{f.title}</h3>
              <p className="text-sm text-muted-foreground">{f.body}</p>
            </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* FEATURED TOURNAMENTS */}
      <section className="border-t border-border bg-card/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <Reveal className="flex items-end justify-between flex-wrap gap-4 mb-10">
            <div>
              <div className="font-mono text-[11px] tracking-[0.3em] text-primary mb-3">/ NOW OPEN</div>
              <h2 className="font-display text-4xl sm:text-5xl lg:text-6xl tracking-wide">FEATURED EVENTS</h2>
            </div>
            <Link href="/tournaments" className="font-display tracking-[0.2em] text-sm flex items-center gap-2 text-primary hover:gap-3 transition-all" data-testid="featured-viewall-link">
              VIEW ALL <ArrowRight size={16} weight="bold" />
            </Link>
          </Reveal>
          {featuredList.length === 0 ? (
            <div className="border border-dashed border-border rounded-2xl p-12 text-center text-muted-foreground">
              <Trophy size={32} weight="duotone" className="mx-auto mb-3 text-primary" />
              <div className="font-display text-xl tracking-wide mb-1">NO OPEN EVENTS RIGHT NOW</div>
              <p className="text-sm">New tournaments are added regularly — check back soon.</p>
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredList.map((t, i) => (
              <Reveal key={t.id} delay={i * 80}>
              <Link href={`/tournaments/${t.id}`} data-testid={`featured-tournament-${t.id}`} className="group block h-full border border-border rounded-2xl overflow-hidden bg-card hover:border-primary motion-safe:hover:-translate-y-1 transition-all duration-300">
                <div className="relative h-44 overflow-hidden">
                  {/* `t.img` traces back to tournaments.cover_img_url, a
                      free-text field a director can set to anything --
                      SafeImage, not Image directly. See lib/image-hosts.ts. */}
                  <SafeImage src={t.img} alt="" fill sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="object-cover group-hover:scale-105 transition-transform duration-500" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <div className="absolute top-3 left-3 flex gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-primary text-primary-foreground text-[10px] font-mono tracking-widest font-bold">{(t.status === "filling_fast" ? "Filling Fast" : t.status).toUpperCase()}</span>
                    {t.featured && <span className="px-2.5 py-1 rounded-full bg-amber-400 text-black text-[10px] font-mono tracking-widest font-bold flex items-center gap-1"><Trophy size={9} weight="fill" /> FEATURED</span>}
                  </div>
                  <div className="absolute bottom-3 left-3 right-3"><div className="font-display text-2xl text-white tracking-tight leading-[0.85]">{t.name}</div></div>
                </div>
                <div className="p-5 space-y-2">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin size={14} weight="bold" /><span>{t.location}</span></div>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground"><Calendar size={14} weight="bold" /><span>{t.date}</span></div>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground"><Users size={14} weight="bold" /><span>{t.filled} / {t.spots} players</span></div>
                  <div className="pt-3 mt-2 border-t border-border flex items-center justify-between">
                    <span className="font-mono text-xs text-muted-foreground">PRIZE</span>
                    <span className="font-display text-xl text-primary tracking-wide">{t.prize}</span>
                  </div>
                </div>
              </Link>
              </Reveal>
            ))}
          </div>
          )}
        </div>
      </section>

      {/* COMMUNITY PLAY */}
      <section className="border-t border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <Reveal>
          <div className="rounded-3xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-8 lg:p-12 relative overflow-hidden">
            <div className="absolute -left-16 -bottom-16 h-64 w-64 rounded-full bg-primary/15 blur-3xl pointer-events-none" />

            {/* ── DESKTOP: text left, horizontal stepper right ── */}
            <div className="relative hidden lg:grid lg:grid-cols-2 gap-12 items-center">
              <div>
                <div className="font-mono text-[11px] tracking-[0.3em] text-primary mb-3 flex items-center gap-2">
                  <Heart size={13} weight="fill" /> / COMMUNITY PLAY
                </div>
                <h2 className="font-display text-4xl sm:text-5xl tracking-wide leading-[0.95] mb-4">
                  CASUAL GAMES,<br />ZERO HASSLE
                </h2>
                <p className="text-muted-foreground text-base leading-relaxed max-w-md mb-6">
                  Host or join a recreational round robin in minutes. Players join without an account —
                  organizers get a shareable link, auto-generated matches, and live standings.
                </p>
                <div className="flex flex-row gap-3">
                  <Link href="/play">
                    <button className="rounded-full h-13 px-7 py-3.5 bg-primary text-primary-foreground hover:bg-primary/90 font-display tracking-[0.18em] text-sm transition-colors flex items-center justify-center gap-2">
                      EXPLORE EVENTS <ArrowRight size={16} weight="bold" />
                    </button>
                  </Link>
                  <Link href="/play/create">
                    <button className="rounded-full h-13 px-7 py-3.5 border border-border hover:bg-secondary font-display tracking-[0.18em] text-sm transition-colors flex items-center justify-center gap-2">
                      <Plus size={16} weight="bold" /> HOST AN EVENT
                    </button>
                  </Link>
                </div>
              </div>

              <div className="flex items-start justify-between gap-2">
                {COMMUNITY_STEPS.map((s, i) => (
                  <Fragment key={s.n}>
                    <div className="flex-1 flex flex-col items-center text-center px-1">
                      <div className="relative">
                        <span className="absolute -top-1.5 -right-1.5 z-10 h-6 w-6 rounded-full bg-primary text-primary-foreground font-mono text-xs font-bold flex items-center justify-center shadow-sm">
                          {s.n}
                        </span>
                        <div className="h-20 w-20 rounded-full bg-secondary/60 border border-border flex items-center justify-center">
                          <s.icon size={28} weight="fill" className="text-primary" />
                        </div>
                      </div>
                      <h3 className="mt-5 font-semibold text-foreground">{s.title}</h3>
                      <p className="mt-1.5 text-sm text-muted-foreground leading-snug">{s.desc}</p>
                    </div>
                    {i < COMMUNITY_STEPS.length - 1 && (
                      <ArrowRight size={20} weight="bold" className="text-muted-foreground/30 flex-shrink-0 mt-8" />
                    )}
                  </Fragment>
                ))}
              </div>
            </div>

            {/* ── MOBILE: centered text, vertical stepper ── */}
            <div className="relative lg:hidden flex flex-col items-center text-center">
              <div className="font-mono text-[11px] tracking-[0.3em] text-primary mb-3 flex items-center gap-2">
                <Heart size={13} weight="fill" /> / COMMUNITY PLAY
              </div>
              <h2 className="font-display text-3xl sm:text-4xl tracking-wide leading-[0.95] mb-4">
                CASUAL GAMES, ZERO HASSLE
              </h2>
              <p className="text-muted-foreground text-base leading-relaxed mb-6 max-w-md">
                Host or join a recreational round robin in minutes. Players join without an account —
                organizers get a shareable link, auto-generated matches, and live standings.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 mb-8 w-full sm:w-auto">
                <Link href="/play" className="w-full sm:w-auto">
                  <button className="rounded-full h-13 px-7 py-3.5 bg-primary text-primary-foreground hover:bg-primary/90 font-display tracking-[0.18em] text-sm transition-colors flex items-center justify-center gap-2 w-full">
                    EXPLORE EVENTS <ArrowRight size={16} weight="bold" />
                  </button>
                </Link>
                <Link href="/play/create" className="w-full sm:w-auto">
                  <button className="rounded-full h-13 px-7 py-3.5 border border-border hover:bg-secondary font-display tracking-[0.18em] text-sm transition-colors flex items-center justify-center gap-2 w-full">
                    <Plus size={16} weight="bold" /> HOST AN EVENT
                  </button>
                </Link>
              </div>

              <div className="w-full space-y-3">
                {COMMUNITY_STEPS.map((s) => (
                  <div key={s.n} className="rounded-2xl border border-border bg-background/40 p-4 flex items-center gap-4 text-left">
                    <div className="relative flex-shrink-0">
                      <span className="absolute -top-1 -right-1 z-10 h-5 w-5 rounded-full bg-primary text-primary-foreground font-mono text-[10px] font-bold flex items-center justify-center shadow-sm">
                        {s.n}
                      </span>
                      <div className="h-12 w-12 rounded-full bg-secondary/60 border border-border flex items-center justify-center">
                        <s.icon size={20} weight="fill" className="text-primary" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-foreground">{s.title}</h3>
                      <p className="text-sm text-muted-foreground leading-snug">{s.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          </Reveal>
        </div>
      </section>

      {/* CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <Reveal>
        <div className="border border-border rounded-3xl p-7 sm:p-10 lg:p-16 bg-card relative overflow-hidden">
          <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-primary/20 blur-3xl" />
          <div className="relative grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            <div>
              <div className="font-mono text-[11px] tracking-[0.3em] text-primary mb-3">/ WELCOME HOME</div>
              {/* Phones wrap naturally; the forced break only from sm up, where it
                  lands between the two halves instead of stranding "IS". */}
              <h2 className="font-display text-4xl sm:text-5xl lg:text-6xl tracking-wide leading-[0.95]">YOUR COMMUNITY IS<br className="hidden sm:block" /> READY TO PLAY.</h2>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 lg:justify-end">
              <Link href="/play" className="w-full sm:w-auto"><button className="w-full rounded-full h-14 px-8 bg-primary text-primary-foreground hover:bg-primary/90 font-display tracking-[0.2em] transition-colors" data-testid="cta-matchmaking-btn">FIND MY FIRST GAME</button></Link>
              <Link href="/auth?mode=signup" className="w-full sm:w-auto"><button className="w-full rounded-full h-14 px-8 border border-border hover:bg-secondary/60 font-display tracking-[0.2em] transition-colors" data-testid="cta-signup-btn">GET STARTED</button></Link>
            </div>
          </div>
        </div>
        </Reveal>
      </section>
    </PageShell>
  );
}

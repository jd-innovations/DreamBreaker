"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import {
  AVAILABILITY_BLOCKS,
  type AvailabilityDay,
  type AvailabilityBlock,
  normalizeSchedule,
  type AvailabilitySchedule,
} from "@shared/availability";
import { computeMatch } from "@shared/match";
import { distanceMilesOrNull, formatMiles, type LatLng } from "@shared/geo";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Heart, X, XCircle, Plug, MapPin, Star, ArrowRight, Trophy,
  SlidersHorizontal, ArrowLeft, ArrowUp, Users, Heartbeat,
  CheckCircle, ChatCircleDots, ArrowCounterClockwise,
} from "@phosphor-icons/react";
import { MessagingPanel } from "@/components/messaging/panel";
import type { UserProfile as MessagingUserProfile } from "@/components/messaging/panel";
import Link from "next/link";
import { toast } from "sonner";
import { PageShell } from "@/components/layout/page-shell";
import { createClient } from "@/lib/supabase/client";
import { playStyleLabel } from "@shared/play-profile";
import { getUserId } from "@/lib/dev-user";
import { PlayerProfileSheet } from "@/components/shared/player-profile-sheet";
import { PersonPhoto } from "@/components/shared/person-photo";

// ─── Types ───────────────────────────────────────────────────────────────────

interface Partner {
  id: string;
  name: string;
  handle: string | null;
  dupr: number | null;
  skill_level: string | null;
  location: string;
  /** Miles, or null when either side has no coordinates. Was a display
   *  STRING ("5 mi"), which is how it ended up being parseInt-ed in two
   *  places and compared against a 999 sentinel. */
  distance: number | null;
  availability: string | null;
  availability_schedule: unknown;
  play_style: string[] | null;
  badges: string[];
  img: string | null;
  bio: string | null;
  matchPct: number;
  matchReasons: string[];
  tournamentOverlap: string | null;
  mutuals: number;
  isTopRated: boolean;
}

interface TournamentContext {
  id: string;
  name: string;
  partners: Partner[];
}

interface Filters {
  format: string;
  minDupr: string;
  maxDupr: string;
  availability: string;
  maxDistance: string;
}

const DEFAULT_FILTERS: Filters = { format: "All", minDupr: "", maxDupr: "", availability: "All", maxDistance: "Any" };

const FORMATS = ["All", "Mixed Doubles", "Men's Doubles", "Women's Doubles", "Singles"];
// Filters are predicates over the schedule, not prose matched against a derived
// string. The old list ("Weekends + Tue evenings") was compared with `===`
// against `profiles.availability`, so it only ever matched someone who had
// picked the identical phrase from the identical dropdown — and matches nothing
// at all now that the text is derived from the grid.
const AVAIL_OPTIONS = ["All", "Mornings", "Afternoons", "Evenings", "Weekdays", "Weekends"] as const;

function matchesAvailabilityFilter(schedule: AvailabilitySchedule, filter: string): boolean {
  if (filter === "All") return true;
  const has = (days: AvailabilityDay[], blocks: AvailabilityBlock[]) =>
    days.some((d) => (schedule[d] ?? []).some((b) => blocks.includes(b)));
  const week: AvailabilityDay[] = ["mon", "tue", "wed", "thu", "fri"];
  const weekend: AvailabilityDay[] = ["sat", "sun"];
  const all: AvailabilityDay[] = [...week, ...weekend];
  switch (filter) {
    case "Mornings":   return has(all, ["morning"]);
    case "Afternoons": return has(all, ["afternoon"]);
    case "Evenings":   return has(all, ["evening"]);
    case "Weekdays":   return has(week, [...AVAILABILITY_BLOCKS]);
    case "Weekends":   return has(weekend, [...AVAILABILITY_BLOCKS]);
    default:           return true;
  }
}
const DISTANCES = ["Any", "5 mi", "10 mi", "25 mi", "50 mi"];

// ─── Compute match score ──────────────────────────────────────────────────────
//
// Now imported from @shared/match. This file used to carry its own copy, and
// the two disagreed: mobile still compared the derived availability summary
// with ===, the weights differed, and distance here was parsed out of a
// display string ("5 mi") that profileToPartner always passed as null — so it
// never scored at all. The same pair could get different percentages depending
// on which client you opened.

// ─── Adapters ────────────────────────────────────────────────────────────────

function profileToPartner(
  p: {
    id: string; full_name: string; handle: string | null;
    dupr: number | null; skill_level: string | null;
    location_city: string | null; location_state: string | null;
    location_lat?: number | null; location_lng?: number | null;
    avatar_url: string | null; bio: string | null; play_style: string[] | null;
    availability: string | null;
    availability_schedule: unknown;
  },
  myDupr: number | null,
  mySchedule: AvailabilitySchedule,
  myCoords: LatLng | null,
): Partner {
  // Real miles now. Null when either side has no coordinates, which
  // computeMatch scores as zero and says nothing about — unknown is not far.
  const distanceMi = distanceMilesOrNull(
    myCoords,
    { lat: p.location_lat, lng: p.location_lng },
  );

  const { pct, reasons } = computeMatch(
    { dupr: p.dupr, schedule: p.availability_schedule, distanceMi },
    { dupr: myDupr, schedule: mySchedule },
  );
  return {
    id: p.id,
    name: p.full_name,
    handle: p.handle,
    dupr: p.dupr,
    skill_level: p.skill_level,
    location: [p.location_city, p.location_state].filter(Boolean).join(", ") || "Unknown",
    distance: distanceMi,
    availability: p.availability,
    availability_schedule: p.availability_schedule,
    play_style: p.play_style,
    // One badge per style, rendered as labels. The column is a text[] of keys
    // since the play_style migration; the comma-splitting this used to do is
    // now the database's job, not the view's.
    badges: (p.play_style ?? []).map(playStyleLabel),
    // No photo -> initials (PersonPhoto), never a stranger's stock photo.
    img: p.avatar_url ?? null,
    bio: p.bio,
    matchPct: pct,
    matchReasons: reasons,
    tournamentOverlap: null,
    mutuals: 0,
    isTopRated: (p.dupr ?? 0) >= 4.5,
  };
}


// ─── Sub-components ───────────────────────────────────────────────────────────

function MatchRing({ pct }: { pct: number }) {
  const r = 18;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <div className="relative h-[52px] w-[52px] flex items-center justify-center">
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 44 44" fill="none">
        <circle cx="22" cy="22" r={r} stroke="rgba(255,255,255,0.2)" strokeWidth="3" />
        <circle cx="22" cy="22" r={r} stroke="hsl(var(--primary))" strokeWidth="3"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" />
      </svg>
      <div className="text-center z-10">
        <div className="font-display text-[13px] leading-none text-white">{pct}%</div>
        <div className="font-mono text-[7px] tracking-wide text-white/70 leading-none mt-0.5">MATCH</div>
      </div>
    </div>
  );
}

function InfoChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex-1 bg-card/60 border border-border/60 rounded-xl px-3 py-2.5">
      <div className="font-mono text-[9px] tracking-[0.2em] text-muted-foreground mb-0.5">{label}</div>
      <div className="text-sm font-semibold leading-tight">{value}</div>
    </div>
  );
}

function ReasonPill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-foreground/30 bg-foreground/10 text-xs font-mono text-foreground">
      <CheckCircle size={11} weight="fill" />{label}
    </span>
  );
}

// ─── Filter Drawer ────────────────────────────────────────────────────────────

function FilterDrawer({ filters, onChange, onClose }: { filters: Filters; onChange: (f: Filters) => void; onClose: () => void }) {
  const [local, setLocal] = useState(filters);
  const set = (k: keyof Filters, v: string) => setLocal((f) => ({ ...f, [k]: v }));

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full sm:max-w-sm bg-card border border-border rounded-t-3xl sm:rounded-3xl p-6 pb-[120px] sm:pb-6 space-y-5 max-h-[85dvh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-2xl tracking-wide">FILTERS</h3>
          <button onClick={onClose} className="h-9 w-9 rounded-full border border-border flex items-center justify-center hover:bg-secondary transition-colors"><X size={16} weight="bold" /></button>
        </div>

        <div>
          <p className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground mb-2">FORMAT</p>
          <div className="flex flex-wrap gap-2">
            {FORMATS.map((f) => (
              <button key={f} onClick={() => set("format", f)} className={`px-3 h-8 rounded-full text-xs font-mono border transition-colors ${local.format === f ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary/50"}`}>{f}</button>
            ))}
          </div>
        </div>

        <div>
          <p className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground mb-2">DUPR RANGE</p>
          <div className="flex items-center gap-3">
            <input value={local.minDupr} onChange={(e) => set("minDupr", e.target.value)} placeholder="3.0" className="flex-1 h-10 rounded-xl bg-secondary border border-border px-3 text-sm outline-none focus:ring-2 focus:ring-ring" />
            <span className="text-muted-foreground">–</span>
            <input value={local.maxDupr} onChange={(e) => set("maxDupr", e.target.value)} placeholder="5.0" className="flex-1 h-10 rounded-xl bg-secondary border border-border px-3 text-sm outline-none focus:ring-2 focus:ring-ring" />
          </div>
        </div>

        <div>
          <p className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground mb-2">AVAILABILITY</p>
          <div className="flex flex-wrap gap-2">
            {AVAIL_OPTIONS.map((a) => (
              <button key={a} onClick={() => set("availability", a)} className={`px-3 h-8 rounded-full text-xs font-mono border transition-colors ${local.availability === a ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary/50"}`}>{a}</button>
            ))}
          </div>
        </div>

        <div>
          <p className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground mb-2">MAX DISTANCE</p>
          <div className="flex gap-2">
            {DISTANCES.map((d) => (
              <button key={d} onClick={() => set("maxDistance", d)} className={`px-3 h-8 rounded-full text-xs font-mono border transition-colors ${local.maxDistance === d ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary/50"}`}>{d}</button>
            ))}
          </div>
        </div>

        <div className="flex gap-3 pt-2 border-t border-border">
          <button onClick={() => { onChange(local); onClose(); }} className="flex-1 h-11 rounded-full bg-primary text-primary-foreground font-display tracking-[0.2em] text-sm">APPLY</button>
          <button onClick={() => { setLocal(DEFAULT_FILTERS); onChange(DEFAULT_FILTERS); }} className="h-11 px-5 rounded-full border border-border text-sm hover:bg-secondary transition-colors">Reset</button>
        </div>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

function MatchmakingInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tournamentIdParam = searchParams.get("tournament_id");
  const [tournamentContext, setTournamentContext] = useState<TournamentContext | null>(null);
  const [deck, setDeck] = useState<Partner[]>([]);
  const [matches, setMatches] = useState<Partner[]>([]);
  const [swipeDir, setSwipeDir] = useState<"left" | "right" | "up" | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [myDupr, setMyDupr] = useState<number | null>(null);
  const [mySchedule, setMySchedule] = useState<AvailabilitySchedule>({});
  const [myLocation, setMyLocation] = useState<string | null>(null);
  const [myStyle, setMyStyle] = useState<string[]>([]);
  const [myBio, setMyBio] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [sheetPartner, setSheetPartner] = useState<Partner | null>(null);
  const [matchedPartner, setMatchedPartner] = useState<Partner | null>(null);
  const [messagingTarget, setMessagingTarget] = useState<Partner | null>(null);
  const [allUsers, setAllUsers] = useState<MessagingUserProfile[]>([]);
  const [activeTab, setActiveTab] = useState<"discover" | "requests">("discover");
  const [incoming, setIncoming] = useState<Partner[]>([]);
  const [lastPassed, setLastPassed] = useState<Partner | null>(null);
  // Swipe drag
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const supabase = createClient();
    async function load() {
      const userId = await getUserId();
      if (!userId) {
        router.replace("/auth?redirect=/matchmaking");
        return;
      }
      setMyId(userId);
      const user = { id: userId };

      // WEB_PERFORMANCE_AUDIT.md F3. This used to be up to eight sequential
      // `await`s. Two things made that safe to collapse, and both are worth
      // being explicit about because getting either wrong would silently
      // change matching results, not just timing:
      //
      //   1. None of the QUERIES below need another query's DATA to know
      //      what to ask for -- `me`, `alreadySwiped`, the candidate
      //      `profiles`, `incomingSwipes`, `mutual`, and `tData` are each
      //      filtered only on `user.id` / `tournamentIdParam`, which are
      //      both already known before any of them run.
      //   2. What DOES depend on this batch's results is the PROCESSING
      //      after it -- `meDupr`/`meSchedule` feed every
      //      `profileToPartner()` call, and `swipedIds` filters both the
      //      candidate deck and the incoming-likes list. That dependency is
      //      preserved exactly: all processing below happens only after
      //      every fetch in this Promise.all has resolved, in the same
      //      order the sequential version computed it.
      //
      // The messaging recipient list (previously fetched here too) is gone
      // from this batch entirely -- see the separate lazy effect below,
      // triggered only when the messaging overlay actually opens.
      const [meRes, alreadySwipedRes, profilesRes, incomingSwipesRes, mutualRes, tDataRes] = await Promise.all([
        supabase.from("profiles").select("dupr,availability,availability_schedule,location_city,location_state,location_lat,location_lng,play_style,bio").eq("id", user.id).single(),
        supabase.from("matchmaking_swipes").select("target_id").eq("requester_id", user.id),
        // `is_discoverable` is the user's own "show me in matchmaking"
        // switch, set from Match Settings on either platform. Mobile's
        // finder has always honoured it (useFinderCandidates); web did not,
        // so someone who opted out was hidden on one platform and still
        // listed on the other (alignment audit, workstream A2).
        supabase
          .from("profiles")
          .select("id,full_name,handle,dupr,skill_level,location_city,location_state,avatar_url,bio,play_style,availability,availability_schedule,location_lat,location_lng")
          .eq("role", "player")
          .eq("is_discoverable", true)
          // Only profiles with something to match on: a location AND any
          // rating source. Search and the directory still list everyone.
          // Two .or() calls are ANDed. Keep in step with mobile's
          // useFinderCandidates.ts.
          .or("location_lat.not.is.null,location_city.not.is.null")
          .or("dupr.not.is.null,self_rating.not.is.null,skill_level.not.is.null")
          .neq("id", user.id)
          .order("dupr", { ascending: false })
          .limit(20),
        // Incoming likes (people who liked me that I haven't responded to)
        supabase
          .from("matchmaking_swipes")
          .select("requester_id")
          .eq("target_id", user.id)
          .eq("direction", "like"),
        // Mutual matches
        supabase.from("v_mutual_matches").select("user_a,user_b").or(`user_a.eq.${user.id},user_b.eq.${user.id}`),
        // Tournament partner pool — if launched from a tournament CTA. Kept
        // in the same batch (rather than gated out entirely) since a
        // missing tournamentIdParam just means a harmless query for a row
        // that will never be asked for; simpler than a conditional shape in
        // a fixed-length Promise.all destructure.
        tournamentIdParam
          ? supabase.from("tournaments").select("id, name").eq("id", tournamentIdParam).single()
          : Promise.resolve({ data: null }),
      ]);

      const me = meRes.data;
      const meDupr = me?.dupr ?? null;
      setMyDupr(meDupr);
      const meSchedule = normalizeSchedule(me?.availability_schedule);
      // Null unless the viewer has set a location. Every candidate's
      // distance then resolves to null too, which the filter keeps and the
      // score ignores — the page degrades to how it behaved before.
      const meCoords: LatLng | null =
        me?.location_lat != null && me?.location_lng != null
          ? { lat: me.location_lat, lng: me.location_lng }
          : null;
      setMySchedule(meSchedule);
      setMyLocation([me?.location_city, me?.location_state].filter(Boolean).join(", ") || null);
      setMyStyle(me?.play_style ?? []);
      setMyBio(me?.bio ?? null);

      const alreadySwiped = alreadySwipedRes.data;
      const swipedIds = new Set((alreadySwiped ?? []).map((s) => s.target_id));

      const profiles = profilesRes.data;
      // An empty deck shows the "ALL CAUGHT UP" panel. It used to deal five
      // invented players instead — swipeable, likeable, and indistinguishable
      // from real people (item 6.1).
      const partners = (profiles ?? []).filter((p) => !swipedIds.has(p.id)).map((p) => profileToPartner(p, meDupr, meSchedule, meCoords));
      setDeck([...partners].reverse());

      const incomingSwipes = incomingSwipesRes.data;
      const incomingIds = incomingSwipes && incomingSwipes.length > 0
        ? incomingSwipes.map((s) => s.requester_id).filter((id) => !swipedIds.has(id))
        : [];

      const mutual = mutualRes.data;
      const mutualIds = mutual && mutual.length > 0
        ? (mutual.map((m) => m.user_a === user.id ? m.user_b : m.user_a).filter(Boolean) as string[])
        : [];

      const tData = tDataRes.data as { id: string; name: string } | null;

      // Second round: these three DO depend on the first batch's results
      // (the id lists just derived above), so they could not have joined
      // the Promise.all above -- but they do not depend on EACH OTHER, so
      // they still run concurrently rather than one after another.
      const [ipRes, mpRes, partnerRegsRes] = await Promise.all([
        incomingIds.length > 0
          ? supabase.from("profiles").select("id,full_name,handle,dupr,skill_level,location_city,location_state,avatar_url,bio,play_style,availability,availability_schedule,location_lat,location_lng").in("id", incomingIds)
          : Promise.resolve({ data: null }),
        mutualIds.length > 0
          ? supabase.from("profiles").select("id,full_name,handle,dupr,skill_level,location_city,location_state,avatar_url,bio,play_style,availability,availability_schedule,location_lat,location_lng").in("id", mutualIds)
          : Promise.resolve({ data: null }),
        tournamentIdParam && tData
          ? supabase
              .from("registrations")
              .select("player_id, profiles!player_id(id, full_name, handle, dupr, skill_level, location_city, location_state, avatar_url, bio, play_style, availability, availability_schedule, location_lat, location_lng)")
              .eq("tournament_id", tournamentIdParam)
              .eq("needs_partner", true)
              .in("status", ["held", "registered", "checked_in"])
              .neq("player_id", user.id)
          : Promise.resolve({ data: null }),
      ]);

      if (ipRes.data) setIncoming(ipRes.data.map((p) => profileToPartner(p, meDupr, meSchedule, meCoords)));
      if (mpRes.data) setMatches(mpRes.data.map((p) => profileToPartner(p, meDupr, meSchedule, meCoords)));

      if (tData && partnerRegsRes.data) {
        const tournamentPartners = partnerRegsRes.data
          .map((r) => r.profiles as { id: string; full_name: string; handle: string | null; dupr: number | null; skill_level: string | null; location_city: string | null; location_state: string | null; avatar_url: string | null; bio: string | null; play_style: string[] | null; availability: string | null; availability_schedule: unknown } | null)
          .filter(Boolean)
          .map((p) => ({
            ...profileToPartner(p!, meDupr, meSchedule, meCoords),
            tournamentOverlap: tData.name,
          }));

        if (tournamentPartners.length > 0) {
          setTournamentContext({ id: tData.id, name: tData.name, partners: tournamentPartners });
        }
      }

      setLoading(false);
    }
    load().catch((err) => {
      console.error("[matchmaking] failed to load candidates", err);
      setDeck([]);
      setLoading(false);
    });
  }, [tournamentIdParam]);

  // Deferred from the initial load (WEB_PERFORMANCE_AUDIT.md F3), same
  // reasoning as profile/page.tsx's identical case: the full messaging
  // recipient list is an unfiltered select of every row in `profiles`, and
  // it exists only for the "MESSAGE <name>" overlay below, which most
  // matchmaking sessions never open.
  useEffect(() => {
    if (!messagingTarget || allUsers.length > 0) return;
    const supabase = createClient();
    let cancelled = false;
    supabase.from("profiles").select("id,full_name,role,avatar_url").order("full_name")
      .then(({ data }) => {
        if (!cancelled) setAllUsers((data ?? []) as MessagingUserProfile[]);
      });
    return () => { cancelled = true; };
  }, [messagingTarget, allUsers.length]);

  const top = deck[deck.length - 1];

  const undo = useCallback(async () => {
    if (!lastPassed) return;
    if (myId) {
      const supabase = createClient();
      await supabase.from("matchmaking_swipes")
        .delete()
        .eq("requester_id", myId)
        .eq("target_id", lastPassed.id)
        .eq("direction", "pass");
    }
    setDeck((d) => [...d, lastPassed]);
    setLastPassed(null);
  }, [lastPassed, myId]);

  const connectWith = useCallback(async (partner: Partner) => {
    if (!myId) return;
    const supabase = createClient();
    await supabase.from("matchmaking_swipes").insert({
      requester_id: myId,
      target_id: partner.id,
      direction: "like" as "like" | "pass",
    });
    const { data: theirSwipe } = await supabase
      .from("matchmaking_swipes")
      .select("id")
      .eq("requester_id", partner.id)
      .eq("target_id", myId)
      .eq("direction", "like")
      .maybeSingle();
    if (theirSwipe) {
      setTimeout(() => setMatchedPartner(partner), 100);
    } else {
      toast.success("Connection request sent", { description: `Your request to ${partner.name} has been sent.` });
    }
    setMatches((m) => (m.find((x) => x.id === partner.id) ? m : [partner, ...m]));
    // remove from tournament context so they don't show twice
    setTournamentContext((ctx) =>
      ctx ? { ...ctx, partners: ctx.partners.filter((p) => p.id !== partner.id) } : ctx,
    );
  }, [myId]);

  const swipe = useCallback(async (dir: "left" | "right" | "up") => {
    if (!top) return;
    if (dir === "left") setLastPassed(top);
    setSwipeDir(dir);
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(dir === "up" ? [40, 20, 40] : dir === "right" ? 40 : 20);
    }

    if (myId) {
      const supabase = createClient();
      await supabase.from("matchmaking_swipes").insert({
        requester_id: myId,
        target_id: top.id,
        direction: (dir === "left" ? "pass" : "like") as "like" | "pass",
      });

      if (dir === "right" || dir === "up") {
        // Check if the other person already liked us back → mutual match
        const { data: theirSwipe } = await supabase
          .from("matchmaking_swipes")
          .select("id")
          .eq("requester_id", top.id)
          .eq("target_id", myId)
          .in("direction", ["like"] as ("like" | "pass")[])
          .maybeSingle();

        if (theirSwipe) {
          setTimeout(() => setMatchedPartner(top), 350);
        }
      }
    }

    setTimeout(() => {
      setDeck((d) => d.slice(0, -1));
      setSwipeDir(null);
      if (dir === "right") {
        setMatches((m) => [top, ...m]);
        if (!matchedPartner) toast.success("Connection request sent", { description: `Your request to ${top.name} has been sent.` });
      } else if (dir === "up") {
        setMatches((m) => [top, ...m]);
        if (!matchedPartner) toast.success("Super Connect sent", { description: `${top.name} will see you at the top of their queue.` });
      }
    }, 300);
  }, [top, myId]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!top || showFilters || sheetPartner) return;
      if (e.key === "ArrowLeft") swipe("left");
      if (e.key === "ArrowRight") swipe("right");
      if (e.key === "ArrowUp") swipe("up");
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [top, swipe, showFilters]);

  // Filter the deck
  const visibleDeck = deck.filter((p) => {
    if (filters.minDupr && (p.dupr ?? 0) < parseFloat(filters.minDupr)) return false;
    if (filters.maxDupr && (p.dupr ?? 99) > parseFloat(filters.maxDupr)) return false;
    if (!matchesAvailabilityFilter(normalizeSchedule(p.availability_schedule), filters.availability)) return false;
    if (filters.maxDistance !== "Any") {
      // An unknown distance is KEPT, matching mobile's finder. It used to be
      // read as 999 miles, so picking any radius emptied the deck entirely —
      // and since no coordinates were fetched at all, every candidate was
      // unknown. The page read as "nobody near you" when it meant "this
      // filter has no data".
      const maxMi = parseInt(filters.maxDistance);
      if (p.distance != null && p.distance > maxMi) return false;
    }
    return true;
  });

  const topCard = visibleDeck[visibleDeck.length - 1];

  const animClass = swipeDir === "right"
    ? "translate-x-[120%] rotate-[18deg]"
    : swipeDir === "left"
      ? "translate-x-[-120%] rotate-[-18deg]"
      : swipeDir === "up"
        ? "-translate-y-[120%] scale-95 opacity-0"
        : "";

  // ── Drag-to-swipe ──────────────────────────────────────────────────────────
  const SWIPE_TH = 110;
  const onCardPointerDown = (e: React.PointerEvent) => {
    if (swipeDir) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    dragRef.current = { x: 0, y: 0 };
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onCardPointerMove = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    const x = e.clientX - dragStartRef.current.x;
    const y = e.clientY - dragStartRef.current.y;
    dragRef.current = { x, y };
    setDrag({ x, y });
  };
  const onCardPointerUp = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setDragging(false);
    const { x, y } = dragRef.current;
    setDrag({ x: 0, y: 0 });
    if (y < -SWIPE_TH && Math.abs(y) > Math.abs(x)) swipe("up");
    else if (x > SWIPE_TH) swipe("right");
    else if (x < -SWIPE_TH) swipe("left");
  };

  // Direction shown in overlays — live while dragging, locked once flying off
  const liveDir: "left" | "right" | "up" | null = swipeDir ?? (dragging
    ? (drag.y < -60 && Math.abs(drag.y) > Math.abs(drag.x) ? "up"
      : drag.x > 60 ? "right"
      : drag.x < -60 ? "left" : null)
    : null);

  return (
    <PageShell>
      {/* Tab switcher + filter */}
      <div className="border-b border-border bg-card/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex gap-1">
            {(["discover", "requests"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`relative px-5 py-3 font-mono text-xs tracking-[0.2em] border-b-2 transition-colors ${activeTab === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              >
                {tab.toUpperCase()}
                {tab === "requests" && incoming.length > 0 && (
                  <span className="ml-2 h-4 min-w-4 px-1 rounded-full bg-primary text-primary-foreground font-mono text-[9px] inline-flex items-center justify-center">
                    {incoming.length}
                  </span>
                )}
              </button>
            ))}
          </div>
          <button
            onClick={() => setShowFilters(true)}
            className="relative h-9 w-9 rounded-full border border-border flex items-center justify-center hover:bg-secondary/60 transition-colors flex-shrink-0"
            data-testid="filter-btn"
            title="Filters"
          >
            <SlidersHorizontal size={16} weight="bold" />
            {(filters.format !== "All" || filters.minDupr || filters.maxDupr || filters.availability !== "All" || filters.maxDistance !== "Any") && (
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-primary" />
            )}
          </button>
        </div>
      </div>

      {activeTab === "requests" && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
          {/* Incoming likes */}
          <section>
            <div className="flex items-center gap-3 mb-5">
              <h2 className="font-display text-2xl tracking-wide">MATCH REQUESTS</h2>
              {incoming.length > 0 && (
                <span className="h-6 min-w-6 px-2 rounded-full bg-primary text-primary-foreground font-mono text-xs flex items-center justify-center">{incoming.length}</span>
              )}
            </div>
            {incoming.length === 0 ? (
              <div className="border border-dashed border-border rounded-2xl p-10 text-center text-muted-foreground">
                <Heart size={28} weight="duotone" className="mx-auto mb-2.5 text-primary" />
                <p className="text-sm">No pending requests. When players send you a connect request, they&apos;ll appear here.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {incoming.map((p) => (
                  <div key={p.id} className="border border-border rounded-2xl bg-card p-4 flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <PersonPhoto src={p.img} name={p.name} width={56} height={56} className="h-14 w-14 rounded-xl object-cover flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="font-display text-lg tracking-wide truncate">{p.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {p.dupr ? `DUPR ${p.dupr}` : p.skill_level?.replace("-", " – ")}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                          <MapPin size={10} weight="bold" className="text-primary flex-shrink-0" />{p.location}
                        </div>
                      </div>
                      <div className="font-mono text-xs text-primary flex-shrink-0">{p.matchPct}%</div>
                    </div>
                    {p.bio && <p className="text-xs text-muted-foreground line-clamp-2">{p.bio}</p>}
                    <div className="flex gap-2">
                      <button
                        onClick={async () => {
                          if (!myId) return;
                          const supabase = createClient();
                          await supabase.from("matchmaking_swipes").insert({ requester_id: myId, target_id: p.id, direction: "pass" as "like" | "pass" });
                          setIncoming((prev) => prev.filter((x) => x.id !== p.id));
                          toast("Declined", { description: p.name });
                        }}
                        className="flex-1 h-9 rounded-full border border-destructive text-destructive text-xs font-display tracking-[0.15em] hover:bg-destructive/10 transition-colors"
                      >DECLINE</button>
                      <button
                        onClick={async () => {
                          if (!myId) return;
                          const supabase = createClient();
                          await supabase.from("matchmaking_swipes").insert({ requester_id: myId, target_id: p.id, direction: "like" as "like" | "pass" });
                          setIncoming((prev) => prev.filter((x) => x.id !== p.id));
                          setMatches((prev) => [p, ...prev]);
                          setTimeout(() => setMatchedPartner(p), 100);
                        }}
                        className="flex-1 h-9 rounded-full bg-primary text-primary-foreground text-xs font-display tracking-[0.15em] hover:bg-primary/90 transition-colors flex items-center justify-center gap-1.5"
                      ><Heart size={13} weight="fill" /> ACCEPT</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Mutual matches */}
          <section>
            <div className="flex items-center gap-3 mb-5">
              <h2 className="font-display text-2xl tracking-wide">MY CONNECTIONS</h2>
              {matches.length > 0 && (
                <span className="h-6 min-w-6 px-2 rounded-full bg-primary text-primary-foreground font-mono text-xs flex items-center justify-center">{matches.length}</span>
              )}
            </div>
            {matches.length === 0 ? (
              <div className="border border-dashed border-border rounded-2xl p-10 text-center text-muted-foreground">
                <Heartbeat size={28} weight="duotone" className="mx-auto mb-2.5 text-primary" />
                <p className="text-sm">No connections yet. Accept a request or connect with players to see them here.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {matches.map((m) => (
                  <div key={m.id} className="border border-border rounded-2xl bg-card p-4 flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <PersonPhoto src={m.img} name={m.name} width={56} height={56} className="h-14 w-14 rounded-xl object-cover flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="font-display text-lg tracking-wide truncate">{m.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {m.dupr ? `DUPR ${m.dupr}` : m.skill_level?.replace("-", " – ")}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                          <MapPin size={10} weight="bold" className="text-primary flex-shrink-0" />{m.location}
                        </div>
                      </div>
                      <div className="font-mono text-xs text-primary flex-shrink-0">{m.matchPct}%</div>
                    </div>
                    <button
                      onClick={() => setMessagingTarget(m)}
                      className="w-full h-9 rounded-full border border-foreground/30 bg-foreground/10 text-foreground text-xs font-mono tracking-[0.15em] hover:bg-foreground/20 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <ChatCircleDots size={14} weight="fill" /> MESSAGE
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === "discover" && tournamentContext && tournamentContext.partners.length > 0 && (
        <div className="border-b border-border bg-primary/5">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center gap-2 mb-3">
              <Users size={13} weight="fill" className="text-primary" />
              <span className="font-mono text-[10px] tracking-[0.25em] text-primary font-bold">PARTNER NEEDED</span>
              <span className="font-mono text-[10px] tracking-[0.2em] text-muted-foreground">· {tournamentContext.name}</span>
              <span className="ml-auto text-[10px] font-mono text-muted-foreground">{tournamentContext.partners.length} looking</span>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
              {tournamentContext.partners.map((p) => (
                <div key={p.id} className="flex-shrink-0 w-52 border border-primary/30 bg-card rounded-2xl p-3 flex flex-col gap-2">
                  <div className="flex items-center gap-2.5">
                    <PersonPhoto src={p.img} name={p.name} width={40} height={40} className="h-10 w-10 rounded-xl object-cover flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-display text-sm tracking-wide truncate">{p.name}</div>
                      <div className="text-[10px] font-mono text-muted-foreground truncate">
                        {p.dupr ? `DUPR ${p.dupr}` : p.skill_level ?? "—"}
                      </div>
                    </div>
                    <div className="font-mono text-[10px] text-primary flex-shrink-0">{p.matchPct}%</div>
                  </div>
                  {p.location && (
                    <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <MapPin size={9} weight="bold" className="text-primary flex-shrink-0" />
                      <span className="truncate">{p.location}</span>
                    </div>
                  )}
                  <button
                    onClick={() => connectWith(p)}
                    className="w-full h-7 rounded-full bg-primary text-primary-foreground font-mono text-[10px] tracking-[0.2em] flex items-center justify-center gap-1.5 hover:bg-primary/90 transition-colors"
                  >
                    <Heart size={11} weight="fill" /> CONNECT
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "discover" && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 lg:py-10 grid grid-cols-1 lg:grid-cols-3 gap-10">
        {/* Card deck */}
        <div className="lg:col-span-2 flex flex-col items-center">
          <div className="relative w-full max-w-sm lg:max-w-none select-none" style={{ height: "min(600px, calc(100dvh - 200px))" }} data-testid="swipe-deck">
            {loading ? (
              <div className="flex items-center justify-center h-full">
                <div className="h-12 w-12 rounded-full border-4 border-primary border-t-transparent animate-spin" />
              </div>
            ) : visibleDeck.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full border border-dashed border-border rounded-3xl text-muted-foreground gap-3 px-8 text-center">
                <Trophy size={40} weight="duotone" className="text-primary" />
                <div className="font-display text-2xl tracking-wide">ALL CAUGHT UP</div>
                <p className="text-sm">No more players to review. Check back soon or adjust your filters.</p>
                <button onClick={() => setFilters(DEFAULT_FILTERS)} className="mt-2 h-10 px-6 rounded-full border border-border hover:bg-secondary/60 text-sm font-mono tracking-wider transition-colors">RESET FILTERS</button>
              </div>
            ) : (
              <>
                {/* Stacked cards behind */}
                {visibleDeck.slice(-3, -1).map((p, i, arr) => {
                  const depth = arr.length - 1 - i;
                  return (
                    <div
                      key={p.id}
                      className="absolute inset-x-0 inset-y-0 rounded-3xl border border-border bg-card overflow-hidden shadow-lg"
                      style={{ bottom: `${-depth * 10}px`, transform: `scale(${1 - depth * 0.03})`, transformOrigin: "bottom center", zIndex: i + 1 }}
                    />
                  );
                })}

                {/* Top card */}
                {topCard && (
                  <div
                    key={topCard.id}
                    className={`absolute inset-x-0 inset-y-0 rounded-3xl border border-border bg-card overflow-hidden shadow-2xl transition-transform duration-300 flex flex-col lg:flex-row ${animClass}`}
                    style={{
                      zIndex: 10,
                      ...(swipeDir ? {} : {
                        transform: `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 18}deg)`,
                        transition: dragging ? "none" : undefined,
                      }),
                    }}
                    data-testid="top-card"
                  >
                    {/* Photo — full height on desktop; drag surface for swiping */}
                    <div
                      className="relative h-72 lg:h-full lg:w-[55%] flex-shrink-0 overflow-hidden cursor-grab active:cursor-grabbing"
                      style={{ touchAction: "none" }}
                      onPointerDown={onCardPointerDown}
                      onPointerMove={onCardPointerMove}
                      onPointerUp={onCardPointerUp}
                      onPointerCancel={onCardPointerUp}
                    >
                      <PersonPhoto src={topCard.img} name={topCard.name} fill priority draggable={false} sizes="(min-width: 1024px) 55vw, 100vw" className="object-cover object-top pointer-events-none" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-transparent lg:to-card" />

                      {/* Match ring */}
                      <div className="absolute top-4 left-4">
                        <MatchRing pct={topCard.matchPct} />
                      </div>

                      {/* Badge */}
                      {topCard.isTopRated && (
                        <div className="absolute top-4 right-4 px-3 py-1.5 rounded-full bg-primary text-primary-foreground font-mono text-[10px] tracking-[0.2em] font-bold">
                          TOP RATED
                        </div>
                      )}

                      {/* Swipe overlays — react live to the drag */}
                      {liveDir === "right" && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="rotate-[-20deg] border-4 border-primary rounded-2xl px-6 py-3">
                            <span className="font-display text-4xl text-primary tracking-widest">CONNECT</span>
                          </div>
                        </div>
                      )}
                      {liveDir === "left" && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="rotate-[20deg] border-4 border-destructive rounded-2xl px-6 py-3">
                            <span className="font-display text-4xl text-destructive tracking-widest">PASS</span>
                          </div>
                        </div>
                      )}
                      {liveDir === "up" && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="border-4 border-sky-400 rounded-2xl px-6 py-3">
                            <span className="font-display text-4xl text-sky-400 tracking-widest">SUPER CONNECT</span>
                          </div>
                        </div>
                      )}

                      {/* Name overlay — mobile only (bottom of photo) */}
                      <div className="absolute bottom-4 left-5 right-5 lg:hidden">
                        <div className="flex items-center gap-2">
                          <h2 className="font-display text-3xl tracking-wide text-white leading-tight">{topCard.name}</h2>
                        </div>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          {topCard.dupr ? (
                            <span className="bg-white/15 text-white text-xs font-mono font-bold px-2.5 py-1 rounded-full border border-white/20">{topCard.dupr} DUPR</span>
                          ) : topCard.skill_level ? (
                            <span className="bg-white/10 text-white text-xs font-mono px-2.5 py-1 rounded-full border border-white/20 flex items-center gap-1"><Star size={11} weight="fill" className="text-white/70" />{topCard.skill_level.replace("-", " – ")}</span>
                          ) : null}
                          <span className="flex items-center gap-1 text-white/80 text-xs"><MapPin size={12} weight="bold" />{topCard.location}{formatMiles(topCard.distance) ? ` · ${formatMiles(topCard.distance)}` : ""}</span>
                        </div>
                      </div>
                    </div>

                    {/* Info panel — desktop right side / mobile below */}
                    <div className="flex flex-col justify-between flex-1 p-6 lg:p-8 overflow-y-auto">
                      {/* Name — desktop only */}
                      <div>
                        <div className="hidden lg:block mb-5">
                          <div className="flex items-center gap-2 mb-2">
                            <h2 className="font-display text-4xl tracking-wide leading-tight">{topCard.name}</h2>
                          </div>
                          <div className="flex items-center gap-3 flex-wrap">
                            {topCard.dupr ? (
                              <span className="bg-secondary text-foreground text-xs font-mono font-bold px-3 py-1.5 rounded-full border border-border">{topCard.dupr} DUPR</span>
                            ) : topCard.skill_level ? (
                              <span className="bg-secondary text-foreground text-xs font-mono px-3 py-1.5 rounded-full flex items-center gap-1"><Star size={11} weight="fill" className="text-primary" />{topCard.skill_level.replace("-", " – ")}</span>
                            ) : null}
                            {topCard.badges.slice(0, 2).map((b) => (
                              <span key={b} className="bg-secondary border border-border text-xs font-mono px-3 py-1.5 rounded-full">{b.toUpperCase()}</span>
                            ))}
                            <span className="flex items-center gap-1 text-muted-foreground text-xs"><MapPin size={12} weight="bold" className="text-primary" />{topCard.location}{formatMiles(topCard.distance) ? ` · ${formatMiles(topCard.distance)}` : ""}</span>
                          </div>
                        </div>

                        {/* Chips */}
                        <div className="flex gap-2 flex-wrap mb-4">
                          {topCard.availability && <InfoChip label="AVAILABILITY" value={topCard.availability} />}
                          {topCard.play_style?.length ? <InfoChip label="PLAY STYLE" value={topCard.play_style.map(playStyleLabel).join(", ")} /> : null}
                        </div>

                        {/* Why matched */}
                        {topCard.matchReasons.length > 0 && (
                          <div className="mb-4">
                            <p className="font-mono text-[9px] tracking-[0.25em] text-muted-foreground mb-2 flex items-center gap-1.5">
                              <Plug size={10} weight="fill" /> WHY WE MATCHED YOU
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {topCard.matchReasons.map((r) => <ReasonPill key={r} label={r} />)}
                            </div>
                          </div>
                        )}

                        {/* Bio */}
                        {topCard.bio && (
                          <p className="text-sm text-muted-foreground leading-relaxed lg:line-clamp-4 line-clamp-2">{topCard.bio}</p>
                        )}
                      </div>

                      {/* Footer */}
                      <div className="flex items-center justify-between pt-4 mt-4 border-t border-border/60">
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          {topCard.tournamentOverlap && (
                            <span className="flex items-center gap-1">
                              <Trophy size={12} weight="fill" className="text-primary" />
                              <span className="font-semibold text-foreground">{topCard.tournamentOverlap}</span> overlap
                            </span>
                          )}
                          {topCard.mutuals > 0 && (
                            <span className="flex items-center gap-1">
                              <Users size={12} weight="fill" className="text-primary" />
                              <span className="font-semibold text-foreground">{topCard.mutuals}</span> mutuals
                            </span>
                          )}
                        </div>
                        <button
                          onClick={() => setSheetPartner(topCard)}
                          className="flex items-center gap-1 text-xs font-display tracking-[0.15em] text-primary hover:underline"
                          data-testid="open-profile-sheet"
                        >
                          PROFILE <ArrowRight size={12} weight="bold" />
                        </button>
                      </div>

                      {/* Desktop action buttons inline in card */}
                      <div className="hidden lg:flex items-center justify-center gap-3 mt-5">
                        <button onClick={() => swipe("left")} className="flex-1 h-12 rounded-full h-12 w-12 border-2 border-red-500 text-red-400 flex items-center justify-center hover:bg-red-500/10 transition-all active:scale-95 flex-shrink-0">
                          <XCircle size={20} weight="fill" />
                        </button>
                        {lastPassed && (
                          <button onClick={undo} className="h-10 w-10 rounded-full border-2 border-yellow-400 text-yellow-400 flex items-center justify-center hover:bg-yellow-400/10 transition-all active:scale-95 flex-shrink-0" title="Undo last pass">
                            <ArrowCounterClockwise size={16} weight="bold" />
                          </button>
                        )}
                        <button onClick={() => swipe("up")} className="h-12 w-12 rounded-full border-2 border-violet-500 text-violet-400 flex items-center justify-center hover:bg-violet-500/10 transition-all hover:scale-105 active:scale-95 flex-shrink-0" title="Super Connect">
                          <Plug size={20} weight="fill" />
                        </button>
                        <button onClick={() => swipe("right")} className="flex-1 h-12 rounded-full h-12 w-12 border-2 border-primary text-primary flex items-center justify-center hover:bg-primary/10 transition-all active:scale-95 flex-shrink-0">
                          <Heart size={20} weight="fill" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Action buttons — fixed above bottom nav on mobile, inline on desktop */}
          {!loading && visibleDeck.length > 0 && (
            <>
              {/* Mobile — fixed above bottom nav */}
              <div className="fixed bottom-5 left-0 right-0 px-6 lg:hidden z-40">
                <div className="flex items-center justify-center gap-3 mx-auto bg-background/80 backdrop-blur-md border border-border rounded-full px-4 py-3 shadow-lg w-fit">
                  <button
                    onClick={() => swipe("left")}
                    data-testid="swipe-left-btn"
                    className="flex-1 h-12 rounded-full h-12 w-12 border-2 border-red-500 text-red-400 flex items-center justify-center hover:bg-red-500/10 transition-all active:scale-95 flex-shrink-0"
                  >
                    <XCircle size={20} weight="fill" />
                  </button>
                  {lastPassed && (
                    <button
                      onClick={undo}
                      className="h-10 w-10 rounded-full border-2 border-yellow-400 text-yellow-400 flex items-center justify-center hover:bg-yellow-400/10 transition-all active:scale-95 flex-shrink-0"
                      title="Undo last pass"
                    >
                      <ArrowCounterClockwise size={16} weight="bold" />
                    </button>
                  )}
                  <button
                    onClick={() => swipe("up")}
                    data-testid="swipe-up-btn"
                    className="h-12 w-12 rounded-full border-2 border-violet-500 text-violet-400 flex items-center justify-center hover:bg-violet-500/10 transition-all hover:scale-105 active:scale-95 flex-shrink-0"
                    title="Super Connect"
                  >
                    <Plug size={20} weight="fill" />
                  </button>
                  <button
                    onClick={() => swipe("right")}
                    data-testid="swipe-right-btn"
                    className="flex-1 h-12 rounded-full h-12 w-12 border-2 border-primary text-primary flex items-center justify-center hover:bg-primary/10 transition-all active:scale-95 flex-shrink-0"
                  >
                    <Heart size={20} weight="fill" />
                  </button>
                </div>
              </div>

            </>
          )}
        </div>

        {/* Matches sidebar */}
        <aside className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl tracking-wide">CONNECTIONS</h2>
            {matches.length > 0 && (
              <span className="h-6 min-w-6 px-2 rounded-full bg-primary text-primary-foreground font-mono text-xs flex items-center justify-center">{matches.length}</span>
            )}
          </div>

          {matches.length === 0 ? (
            <div className="border border-dashed border-border rounded-2xl p-8 text-center text-muted-foreground">
              <Heartbeat size={28} weight="duotone" className="mx-auto mb-2.5 text-primary" />
              <p className="text-sm leading-relaxed">Swipe left to pass, right to connect. Super Connect puts you at the top of their queue.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {matches.map((m) => (
                <div key={m.id} className="border border-border rounded-2xl bg-card p-4 flex items-center gap-3 hover:border-primary/50 transition-colors" data-testid={`match-card-${m.id}`}>
                  <PersonPhoto src={m.img} name={m.name} width={48} height={48} className="h-12 w-12 rounded-xl object-cover flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-display text-lg tracking-wide truncate">{m.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {m.dupr ? `DUPR ${m.dupr}` : m.skill_level?.replace("-", " – ")}
                      {(m.dupr || m.skill_level) ? " · " : ""}{m.location}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className="font-mono text-[10px] text-primary">{m.matchPct}%</span>
                    <button onClick={() => setSheetPartner(m)} className="h-8 w-8 rounded-full bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground flex items-center justify-center transition-all" data-testid={`msg-${m.id}-btn`}>
                      <ArrowRight size={14} weight="bold" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

        </aside>
      </div>
      )}

      {/* Filter drawer */}
      {showFilters && (
        <FilterDrawer filters={filters} onChange={setFilters} onClose={() => setShowFilters(false)} />
      )}

      {/* Player profile sheet */}
      {sheetPartner && (
        <PlayerProfileSheet
          partner={sheetPartner}
          onClose={() => setSheetPartner(null)}
          onPass={() => { swipe("left"); setSheetPartner(null); }}
          onLike={() => { swipe("right"); setSheetPartner(null); }}
          onSuperConnect={() => { swipe("up"); setSheetPartner(null); }}
        />
      )}

      {/* It's a Match! modal */}
      {matchedPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <div className="relative w-full max-w-sm bg-card border border-border rounded-3xl overflow-hidden shadow-2xl text-center">
            {/* Glow */}
            <div className="absolute -top-16 left-1/2 -translate-x-1/2 h-48 w-48 rounded-full bg-primary/25 blur-3xl pointer-events-none" />

            <div className="px-8 pt-10 pb-8 relative">
              {/* Avatars */}
              <div className="flex items-center justify-center gap-[-12px] mb-6">
                <PersonPhoto src={matchedPartner.img} name={matchedPartner.name} width={80} height={80} className="h-20 w-20 rounded-2xl object-cover border-4 border-background shadow-lg -mr-3 z-10" />
                <div className="h-10 w-10 rounded-full bg-primary flex items-center justify-center shadow-lg z-20 border-2 border-background">
                  <Heart size={18} weight="fill" className="text-primary-foreground" />
                </div>
                <div className="h-20 w-20 rounded-2xl bg-primary/10 border-4 border-background shadow-lg -ml-3 z-10 flex items-center justify-center">
                  <span className="font-display text-2xl text-primary">YOU</span>
                </div>
              </div>

              <div className="font-mono text-[10px] tracking-[0.35em] text-primary mb-1">YOU&apos;RE CONNECTED</div>
              <h2 className="font-display text-3xl tracking-wide mb-2">YOU & {matchedPartner.name.split(" ")[0].toUpperCase()}</h2>
              <p className="text-sm text-muted-foreground mb-8">
                You both liked each other. Start a conversation and set up a game!
              </p>

              <div className="space-y-3">
                <button
                  onClick={() => { setMessagingTarget(matchedPartner); setMatchedPartner(null); }}
                  className="w-full h-12 rounded-full border border-foreground/30 bg-foreground/10 text-foreground font-display tracking-[0.2em] text-sm flex items-center justify-center gap-2 hover:bg-foreground/20 transition-colors"
                >
                  <ChatCircleDots size={18} weight="fill" /> SEND A MESSAGE
                </button>
                <button
                  onClick={() => setMatchedPartner(null)}
                  className="w-full h-12 rounded-full border border-border text-sm font-display tracking-[0.15em] hover:bg-secondary transition-colors"
                >
                  KEEP SWIPING
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Messaging overlay */}
      {messagingTarget && myId && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-card border border-border rounded-2xl shadow-2xl overflow-hidden flex flex-col" style={{ height: "min(620px, 90vh)" }}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
              <span className="font-display tracking-wider text-sm">MESSAGE {messagingTarget.name.split(" ")[0].toUpperCase()}</span>
              <button onClick={() => setMessagingTarget(null)} className="h-7 w-7 rounded-full border border-border hover:bg-secondary flex items-center justify-center transition-colors">
                <X size={13} weight="bold" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              <MessagingPanel
                currentUserId={myId}
                allUsers={allUsers}
                initialRecipientId={messagingTarget.id}
                compact
              />
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}

export default function MatchmakingPage() {
  return (
    <Suspense fallback={
      <PageShell>
        <div className="flex items-center justify-center py-32">
          <div className="h-12 w-12 rounded-full border-4 border-primary border-t-transparent animate-spin" />
        </div>
      </PageShell>
    }>
      <MatchmakingInner />
    </Suspense>
  );
}

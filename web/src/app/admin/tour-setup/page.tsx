"use client";

/**
 * Admin setup for the Skinny Singles tour:
 *  - Tour directors: approved PickleballApp directors allowed to create tour
 *    events. Added/removed through tour_director_add/remove (admin only).
 *  - Tour events: which tournaments belong to the tour, with level and region.
 *    Tagged/untagged through tour_event_tag/untag; admins may change any event.
 * Tables are admin-readable through is_admin() RLS policies.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { getUserId } from "@/lib/dev-user";

const SERIES = "skinny-singles";
const LEVELS = ["Regional", "Sectional", "National"] as const;
const REGIONS = [
  "SoCal", "Pacific Northwest", "Great Lakes", "Plains",
  "Texas", "Florida", "New England", "Mid-Atlantic",
] as const;

interface Person { id: string; full_name: string | null; location_city: string | null; location_state: string | null }
interface DirectorRow extends Person { granted_at: string }
interface TournamentLite {
  id: string; name: string; event_date: string | null; city: string | null; state: string | null;
  status: string; approved_at: string | null; director_id: string;
}
interface EventRow extends TournamentLite { level: string; region: string }

const ERRORS: Record<string, string> = {
  not_approved_director: "Only approved PickleballApp directors can be tour directors.",
  not_allowed: "You don't have permission to do that.",
  not_found: "That tournament no longer exists.",
};
function errText(message: string) {
  const key = Object.keys(ERRORS).find((k) => message.includes(k));
  return (key && ERRORS[key]) || message;
}
function where(p: { city: string | null; state: string | null }) {
  return [p.city, p.state].filter(Boolean).join(", ");
}

export default function TourSetupPage() {
  const router = useRouter();
  // Tour tables/RPCs are newer than the generated types: use the untyped client.
  const [db] = useState(() => createClient() as unknown as SupabaseClient);

  const [ready, setReady] = useState(false);
  const [directors, setDirectors] = useState<DirectorRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [busy, setBusy] = useState(false);

  const [dirQuery, setDirQuery] = useState("");
  const [dirResults, setDirResults] = useState<Person[]>([]);
  const [evQuery, setEvQuery] = useState("");
  const [evResults, setEvResults] = useState<TournamentLite[]>([]);
  const [level, setLevel] = useState<string>("Regional");
  const [region, setRegion] = useState<string>("SoCal");

  const load = useCallback(async () => {
    const { data: dRows, error: dErr } = await db
      .from("tour_directors").select("user_id, granted_at").eq("series", SERIES);
    if (dErr) { toast.error(dErr.message); return; }
    const ids = (dRows ?? []).map((r) => r.user_id as string);
    const { data: people } = ids.length
      ? await db.from("profiles").select("id, full_name, location_city, location_state").in("id", ids)
      : { data: [] as Person[] };
    setDirectors((dRows ?? []).map((r) => ({
      ...((people ?? []).find((p) => p.id === r.user_id) ?? {
        id: r.user_id as string, full_name: null, location_city: null, location_state: null,
      }),
      granted_at: r.granted_at as string,
    })));

    const { data: eRows, error: eErr } = await db
      .from("tour_events").select("tournament_id, level, region").eq("series", SERIES);
    if (eErr) { toast.error(eErr.message); return; }
    const tIds = (eRows ?? []).map((r) => r.tournament_id as string);
    const { data: ts } = tIds.length
      ? await db.from("tournaments")
          .select("id, name, event_date, city, state, status, approved_at, director_id").in("id", tIds)
      : { data: [] as TournamentLite[] };
    setEvents((eRows ?? [])
      .map((r) => {
        const t = (ts ?? []).find((x) => x.id === r.tournament_id);
        return t ? { ...(t as TournamentLite), level: r.level as string, region: r.region as string } : null;
      })
      .filter((x): x is EventRow => x !== null)
      .sort((a, b) => (a.event_date ?? "").localeCompare(b.event_date ?? "")));
  }, [db]);

  useEffect(() => {
    (async () => {
      const userId = await getUserId();
      if (!userId) { router.push("/auth?next=/admin/tour-setup"); return; }
      const { data: profile } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
      if (!profile || profile.role !== "admin") { router.push("/dashboard"); return; }
      await load();
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function searchDirectors() {
    const q = dirQuery.trim();
    if (q.length < 2) { setDirResults([]); return; }
    const { data, error } = await db.from("profiles")
      .select("id, full_name, location_city, location_state")
      .eq("director_status", "approved")
      .ilike("full_name", `%${q.replace(/[%_]/g, "")}%`)
      .limit(15);
    if (error) { toast.error(error.message); return; }
    setDirResults((data ?? []) as Person[]);
  }

  async function searchTournaments() {
    const q = evQuery.trim();
    if (q.length < 2) { setEvResults([]); return; }
    const { data, error } = await db.from("tournaments")
      .select("id, name, event_date, city, state, status, approved_at, director_id")
      .ilike("name", `%${q.replace(/[%_]/g, "")}%`)
      .order("event_date", { ascending: false })
      .limit(15);
    if (error) { toast.error(error.message); return; }
    setEvResults((data ?? []) as TournamentLite[]);
  }

  async function run(fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(true);
    const { error } = await db.rpc(fn, args);
    setBusy(false);
    if (error) { toast.error(errText(error.message)); return false; }
    toast.success(ok);
    await load();
    return true;
  }

  if (!ready) {
    return <div className="mx-auto max-w-5xl px-4 py-10 text-sm text-muted-foreground sm:px-6">Loading…</div>;
  }

  const taggedIds = new Set(events.map((e) => e.id));
  const directorIds = new Set(directors.map((d) => d.id));

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl tracking-wide">Tour setup</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Skinny Singles Pickleball Tour. Tour directors can mark their own tournaments as tour
        events before you approve them. You can tag, change or untag any event here.
      </p>

      {/* ── Tour directors ─────────────────────────────────────────────── */}
      <section className="mt-8 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">Tour directors</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Only approved PickleballApp directors can be added.
        </p>

        <ul className="mt-4 divide-y divide-border">
          {directors.length === 0 && <li className="py-2 text-sm text-muted-foreground">No tour directors yet.</li>}
          {directors.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{d.full_name || "Unnamed"}</div>
                <div className="text-xs text-muted-foreground">
                  {[d.location_city, d.location_state].filter(Boolean).join(", ") || "No city"} · added{" "}
                  {new Date(d.granted_at).toLocaleDateString()}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!confirm(`Remove ${d.full_name || "this director"} as a tour director?`)) return;
                  void run("tour_director_remove", { p_user: d.id, p_series: SERIES }, "Tour director removed");
                }}
                className="shrink-0 rounded-full border border-border px-3 py-1 text-xs font-semibold disabled:opacity-40"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>

        <form
          className="mt-4 flex flex-wrap gap-2"
          onSubmit={(e) => { e.preventDefault(); void searchDirectors(); }}
        >
          <input
            value={dirQuery}
            onChange={(e) => setDirQuery(e.target.value)}
            placeholder="Search approved directors by name"
            className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm"
          />
          <button type="submit" className="rounded-full border border-border px-4 py-2 text-sm font-semibold">
            Search
          </button>
        </form>
        {dirResults.length > 0 && (
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
            {dirResults.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0 text-sm">
                  <span className="font-semibold">{p.full_name || "Unnamed"}</span>
                  <span className="text-muted-foreground">
                    {" "}· {[p.location_city, p.location_state].filter(Boolean).join(", ") || "No city"}
                  </span>
                </div>
                {directorIds.has(p.id) ? (
                  <span className="text-xs text-muted-foreground">Already added</span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (await run("tour_director_add", { p_user: p.id, p_series: SERIES }, "Tour director added")) {
                        setDirResults([]); setDirQuery("");
                      }
                    }}
                    className="shrink-0 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-40"
                  >
                    Add
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Tour events ────────────────────────────────────────────────── */}
      <section className="mt-6 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">Tour events</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Tagged tournaments appear on the tour site once they are public (not draft, pending or
          cancelled).
        </p>

        <ul className="mt-4 divide-y divide-border">
          {events.length === 0 && <li className="py-2 text-sm text-muted-foreground">No tour events yet.</li>}
          {events.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold">{e.name}</div>
                <div className="text-xs text-muted-foreground">
                  {e.event_date ?? "No date"} · {where(e) || "No city"} · {e.status.replace(/_/g, " ")}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Level for ${e.name}`}
                  value={e.level}
                  disabled={busy}
                  onChange={(ev) => void run("tour_event_tag",
                    { p_tournament: e.id, p_level: ev.target.value, p_region: e.region, p_series: SERIES },
                    "Level updated")}
                  className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold"
                >
                  {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
                <select
                  aria-label={`Region for ${e.name}`}
                  value={e.region}
                  disabled={busy}
                  onChange={(ev) => void run("tour_event_tag",
                    { p_tournament: e.id, p_level: e.level, p_region: ev.target.value, p_series: SERIES },
                    "Region updated")}
                  className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold"
                >
                  {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!confirm(`Remove "${e.name}" from the tour?`)) return;
                    void run("tour_event_untag", { p_tournament: e.id }, "Removed from the tour");
                  }}
                  className="rounded-full border border-border px-3 py-1 text-xs font-semibold disabled:opacity-40"
                >
                  Untag
                </button>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-5 rounded-xl border border-dashed border-border p-4">
          <div className="text-sm font-semibold">Add a tournament to the tour</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <select
              aria-label="Level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="rounded-full border border-border bg-background px-3 py-2 text-sm"
            >
              {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <select
              aria-label="Region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="rounded-full border border-border bg-background px-3 py-2 text-sm"
            >
              {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <form
            className="mt-2 flex flex-wrap gap-2"
            onSubmit={(e) => { e.preventDefault(); void searchTournaments(); }}
          >
            <input
              value={evQuery}
              onChange={(e) => setEvQuery(e.target.value)}
              placeholder="Search tournaments by name"
              className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm"
            />
            <button type="submit" className="rounded-full border border-border px-4 py-2 text-sm font-semibold">
              Search
            </button>
          </form>
          {evResults.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
              {evResults.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0 text-sm">
                    <div className="truncate font-semibold">{t.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {t.event_date ?? "No date"} · {where(t) || "No city"} · {t.status.replace(/_/g, " ")}
                    </div>
                  </div>
                  {taggedIds.has(t.id) ? (
                    <span className="text-xs text-muted-foreground">On the tour</span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (await run("tour_event_tag",
                          { p_tournament: t.id, p_level: level, p_region: region, p_series: SERIES },
                          `Added as a ${level} event in ${region}`)) {
                          setEvResults([]); setEvQuery("");
                        }
                      }}
                      className="shrink-0 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-40"
                    >
                      Add
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

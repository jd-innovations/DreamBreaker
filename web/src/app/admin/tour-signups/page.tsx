"use client";

/**
 * Admin list of Skinny Singles tour sign-ups (the Join form on
 * tour.pickleballapp.app). Rows come straight from tour_signups, which only
 * admins can read (is_admin() RLS policy). Email and notes are shown here and
 * nowhere public.
 */

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { getUserId } from "@/lib/dev-user";

interface Signup {
  id: string;
  name: string;
  email: string;
  city: string;
  state: string | null;
  roles: string[];
  notes: string;
  show_public: boolean;
  user_id: string | null;
  created_at: string;
  updated_at: string;
}

const ROLE_FILTERS = ["all", "player", "director", "facility"] as const;
const ROLE_LABEL: Record<string, string> = {
  player: "Player",
  director: "Director",
  facility: "Host facility",
};

function csvCell(v: string) {
  // Spreadsheet formula injection: neutralise cells that start with = + - @.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

export default function TourSignupsPage() {
  const router = useRouter();
  const supabase = createClient();

  const [rows, setRows] = useState<Signup[]>([]);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<(typeof ROLE_FILTERS)[number]>("all");
  const [stateFilter, setStateFilter] = useState("all");

  useEffect(() => {
    (async () => {
      const userId = await getUserId();
      if (!userId) { router.push("/auth?next=/admin/tour-signups"); return; }
      const { data: profile } = await supabase
        .from("profiles").select("role").eq("id", userId).maybeSingle();
      if (!profile || profile.role !== "admin") { router.push("/dashboard"); return; }
      // tour_signups is newer than the generated database types; drop to the
      // untyped client for this one table until types are regenerated.
      const { data, error } = await (supabase as unknown as SupabaseClient)
        .from("tour_signups")
        .select("id, name, email, city, state, roles, notes, show_public, user_id, created_at, updated_at")
        .eq("series", "skinny-singles")
        .order("created_at", { ascending: false })
        .limit(2000);
      setLoading(false);
      if (error) { toast.error(error.message); return; }
      setRows((data ?? []) as Signup[]);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const states = useMemo(
    () => Array.from(new Set(rows.map((r) => r.state).filter((s): s is string => !!s))).sort(),
    [rows],
  );
  const shown = rows.filter(
    (r) => (role === "all" || r.roles.includes(role)) && (stateFilter === "all" || r.state === stateFilter),
  );

  function exportCsv() {
    const header = ["Name", "Email", "City", "State", "Roles", "Public", "App account", "Notes", "Signed up"];
    const lines = shown.map((r) =>
      [r.name, r.email, r.city, r.state ?? "", r.roles.join(" "), r.show_public ? "yes" : "no",
        r.user_id ? "yes" : "no", r.notes, new Date(r.created_at).toISOString()]
        .map(csvCell).join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "skinny-singles-signups.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl tracking-wide">Tour sign-ups</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        People who joined the Skinny Singles tour from the Join page. Email and notes are
        private: only admins see them.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {ROLE_FILTERS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(r)}
            className={`rounded-full border px-4 py-1.5 text-xs font-semibold ${
              role === r ? "border-primary bg-primary text-primary-foreground" : "border-border"
            }`}
          >
            {r === "all" ? "All roles" : ROLE_LABEL[r]}
          </button>
        ))}
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-semibold"
          aria-label="State"
        >
          <option value="all">All states</option>
          {states.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <span className="ml-2 text-xs text-muted-foreground">
          {loading ? "Loading…" : `${shown.length} sign-up${shown.length === 1 ? "" : "s"}`}
        </span>
        <button
          type="button"
          onClick={exportCsv}
          disabled={shown.length === 0}
          className="ml-auto rounded-full border border-border px-4 py-1.5 text-xs font-semibold disabled:opacity-40"
        >
          Export CSV
        </button>
      </div>

      <div className="mt-6 space-y-3">
        {!loading && shown.length === 0 && (
          <p className="text-sm text-muted-foreground">No sign-ups yet.</p>
        )}
        {shown.map((r) => (
          <div key={r.id} className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold">{r.name}</div>
                <a href={`mailto:${r.email}`} className="text-xs text-muted-foreground underline break-all">
                  {r.email}
                </a>
                <div className="mt-1 text-xs text-muted-foreground">
                  {r.city}{r.state ? `, ${r.state}` : ""}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {r.roles.map((x) => (
                  <span key={x} className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold">
                    {ROLE_LABEL[x] ?? x}
                  </span>
                ))}
                {r.show_public && (
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px]">Public</span>
                )}
                {r.user_id && (
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px]">App account</span>
                )}
              </div>
            </div>
            {r.notes && <p className="mt-3 whitespace-pre-wrap text-sm">{r.notes}</p>}
            <div className="mt-2 text-[11px] text-muted-foreground">
              Signed up {new Date(r.created_at).toLocaleString()}
              {r.updated_at !== r.created_at && ` · updated ${new Date(r.updated_at).toLocaleString()}`}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

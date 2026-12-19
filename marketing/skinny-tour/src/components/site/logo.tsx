import { cn } from "@/lib/utils";

/** Tour mark: a skinny singles court, the half in play shaded red. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 62 100" className={cn("h-10 w-auto", className)} aria-hidden="true">
      <rect x="6.5" y="2" width="49" height="96" fill="#ffffff" />
      <rect x="6.5" y="2" width="24.5" height="29" fill="#e5432b" />
      <rect x="6.5" y="69" width="24.5" height="29" fill="#e5432b" />
      <g fill="none" stroke="#000000" strokeWidth="2.5">
        <rect x="6.5" y="2" width="49" height="96" strokeWidth="3.5" />
        <path d="M6.5 31h49M6.5 69h49M31 2v29M31 69v29" />
        <path d="M1 50h60" strokeWidth="3.5" />
      </g>
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <LogoMark className="shrink-0" />
      <span className="min-w-0 leading-none">
        <span className="block truncate font-display text-[1.875rem] uppercase leading-none tracking-wide">
          Skinny Singles
        </span>
        <span className="block truncate text-[0.78125rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Pickleball Tour
        </span>
      </span>
    </span>
  );
}

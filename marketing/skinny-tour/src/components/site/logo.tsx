import { cn } from "@/lib/utils";

/** Tour mark: half a pickleball beside a court centerline — one half, one player. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="var(--hero)" />
      <path d="M15 5a11 11 0 0 0 0 22Z" fill="var(--brand)" />
      <circle cx="10" cy="11.5" r="1.4" fill="var(--hero)" />
      <circle cx="8.5" cy="17" r="1.4" fill="var(--hero)" />
      <circle cx="12" cy="21.5" r="1.4" fill="var(--hero)" />
      <circle cx="12.5" cy="15.5" r="1.1" fill="var(--hero)" />
      <rect x="17" y="5" width="2" height="22" rx="1" fill="var(--hero-foreground)" />
      <path
        d="M21 5a11 11 0 0 1 0 22"
        fill="none"
        stroke="var(--hero-muted)"
        strokeWidth="1.5"
        strokeDasharray="2 3"
      />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <LogoMark className="shrink-0" />
      <span className="min-w-0 leading-none">
        <span className="block truncate font-display text-2xl uppercase leading-none tracking-wide">
          Skinny Singles
        </span>
        <span className="block truncate text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Pickleball Tour
        </span>
      </span>
    </span>
  );
}

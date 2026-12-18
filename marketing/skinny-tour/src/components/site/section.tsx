import type { ReactNode } from "react";

export function Section({
  id,
  eyebrow,
  title,
  children,
  aside,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mx-auto max-w-6xl px-4 py-10 md:py-14">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-5xl md:text-6xl">
            {title}
          </h2>
          <div className="mt-3 flex items-center gap-3">
            <span className="retro-stripes h-3 w-14 shrink-0 rounded-full" aria-hidden="true" />
            <p className="text-sm font-semibold text-muted-foreground">{eyebrow}</p>
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function LevelBadge({ level }: { level: string }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-ink bg-gold px-2 py-0.5 text-[0.6875rem] font-bold uppercase tracking-wider text-brand-foreground">
      {level}
    </span>
  );
}

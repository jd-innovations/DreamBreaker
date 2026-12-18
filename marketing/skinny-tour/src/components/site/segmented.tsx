import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type Option<T extends string> = { value: T; label: string; icon?: ReactNode };

/** Single-choice pill group used for theme, text size and leaderboard filters. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
  scroll = false,
}: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  /** Scroll sideways instead of sharing the width equally. */
  scroll?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "flex gap-1 rounded-2xl border-2 border-ink bg-card p-1",
        scroll && "no-scrollbar overflow-x-auto",
        className,
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              scroll ? "shrink-0 whitespace-nowrap" : "min-w-0 flex-1 flex-col text-center sm:flex-row",
              selected
                ? scroll
                  ? "bg-primary text-primary-foreground"
                  : "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.icon}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

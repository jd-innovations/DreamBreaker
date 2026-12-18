import { Monitor, Moon, Settings2, Sun } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePreferences } from "@/hooks/use-preferences";

import { Segmented } from "./segmented";

const THEME_OPTIONS = [
  { value: "system", label: "System", icon: <Monitor className="size-4" aria-hidden="true" /> },
  { value: "light", label: "Light", icon: <Sun className="size-4" aria-hidden="true" /> },
  { value: "dark", label: "Dark", icon: <Moon className="size-4" aria-hidden="true" /> },
] as const;

const SIZE_OPTIONS = [
  { value: "md", label: "Regular", icon: <span aria-hidden="true" className="text-sm font-bold">A</span> },
  { value: "lg", label: "Large", icon: <span aria-hidden="true" className="text-base font-bold">A</span> },
  { value: "xl", label: "Extra large", icon: <span aria-hidden="true" className="text-lg font-bold">A</span> },
] as const;

export function DisplaySettings() {
  const { theme, fontSize, setTheme, setFontSize } = usePreferences();

  return (
    <Popover>
      <PopoverTrigger
        aria-label="Display settings"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-ink text-foreground transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Settings2 className="size-5" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(21rem,calc(100vw-1.5rem))] space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Theme</p>
          <Segmented label="Theme" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Text size
          </p>
          <Segmented
            label="Text size"
            options={SIZE_OPTIONS}
            value={fontSize}
            onChange={setFontSize}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

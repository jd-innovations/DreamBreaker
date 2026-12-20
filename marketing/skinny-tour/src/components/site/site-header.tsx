import { Link } from "@tanstack/react-router";

import { FACEBOOK_GROUP_URL } from "@/lib/tour-data";

import { DisplaySettings } from "./display-settings";
import { Logo } from "./logo";
import { NAV_ITEMS } from "./nav";
import { FacebookIcon } from "./signup-confirm";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b-2 border-ink bg-background">
      <div className="mx-auto grid h-16 max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 md:flex md:justify-between">
        <Link
          to="/"
          hash="top"
          aria-label="Skinny Singles Pickleball Tour home"
          className="min-w-0"
        >
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV_ITEMS.slice(1).map((item) => (
            <Link
              key={item.label}
              to={item.to}
              {...(item.hash ? { hash: item.hash } : {})}
              className="rounded-md px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/"
            hash="events"
            className="hidden h-10 items-center rounded-full border-2 border-ink bg-brand px-4 text-sm font-bold text-brand-foreground transition-opacity hover:opacity-90 md:inline-flex"
          >
            Register
          </Link>
          <DisplaySettings />
        </div>
      </div>
    </header>
  );
}

export function BottomNav() {
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-ink bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-6">
        {NAV_ITEMS.map((item) => (
          <li key={item.label} className="min-w-0">
            <Link
              to={item.to}
              {...(item.hash ? { hash: item.hash } : {})}
              className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[0.6875rem] font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              <item.icon className="size-5 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SiteFooter() {
  return (
    <footer>
      <div className="retro-stripes h-4" aria-hidden="true" />
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <Logo className="text-foreground" />
        <div className="flex flex-col gap-3 sm:items-end">
          <a
            href={FACEBOOK_GROUP_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-foreground underline-offset-4 hover:underline"
          >
            <FacebookIcon />
            Join the Facebook group
          </a>
          <p>Half the court. All the pressure.</p>
        </div>
      </div>
    </footer>
  );
}

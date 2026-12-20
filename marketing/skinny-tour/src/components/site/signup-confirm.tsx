import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Globe, X } from "lucide-react";

import { APP_STORE_URL, FACEBOOK_GROUP_URL, REGISTRATION_URL } from "@/lib/tour-data";

import { LogoMark } from "./logo";

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden="true">
      <path d="M16.4 12.6c0-2.4 2-3.5 2.1-3.6-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.1 1-4 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.6-1-2.6-4zM14 5.4c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4z" />
    </svg>
  );
}

export function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden="true">
      <path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z" />
    </svg>
  );
}

/**
 * Shown after a Join form entry is saved. The form is an interest list, not
 * event registration, so the copy says so and points to PickleballApp, where
 * tour events are registered. A bottom sheet on phones, centred from sm up.
 */
export function SignupConfirm({
  firstName,
  open,
  onOpenChange,
}: {
  firstName: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/70 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-3xl border-2 border-ink bg-card px-5 pb-6 pt-3 text-card-foreground shadow-hard duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[min(36rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:px-8 sm:pb-5 sm:pt-9 sm:data-[state=closed]:slide-out-to-bottom-0 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95">
          <div
            aria-hidden="true"
            className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-muted-foreground/30 sm:hidden"
          />
          <DialogPrimitive.Close className="absolute right-3 top-3 hidden size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:flex">
            <X className="size-5" aria-hidden="true" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>

          <div className="flex flex-col items-center gap-2 text-center">
            <LogoMark className="h-16" />
            <DialogPrimitive.Title className="mt-2 text-5xl sm:text-6xl">
              {firstName ? `Thanks, ${firstName}!` : "Thanks!"}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="max-w-sm text-base text-muted-foreground">
              You're on the Skinny Singles interest list. We'll email you when tour events open near
              you.
            </DialogPrimitive.Description>
          </div>

          <div className="mt-5 flex flex-col items-center gap-4 rounded-2xl border-2 border-ink bg-hero p-5 text-center text-hero-foreground">
            <img
              src="/images/pickleballapp-logo-dark.png"
              alt="Pickleball App"
              width={780}
              height={134}
              className="h-8 w-auto"
            />
            <p className="text-sm text-hero-muted">
              Registration for tour events happens in PickleballApp. Get it now so you're ready.
            </p>
            <div className="grid w-full gap-2.5 sm:grid-cols-2">
              <a
                href={APP_STORE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-14 flex-1 items-center justify-center gap-2.5 rounded-xl bg-hero-foreground px-4 text-hero transition-opacity hover:opacity-90"
              >
                <AppleIcon />
                <span className="flex flex-col text-left leading-tight">
                  <span className="text-[0.625rem]">Download on the</span>
                  <span className="text-base font-bold">App Store</span>
                </span>
              </a>
              <a
                href={REGISTRATION_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-14 flex-1 items-center justify-center gap-2.5 rounded-xl border-2 border-hero-foreground/50 px-4 transition-colors hover:bg-hero-foreground/10"
              >
                <Globe className="size-5 shrink-0" aria-hidden="true" />
                <span className="flex flex-col text-left leading-tight">
                  <span className="text-[0.625rem]">Use it on the</span>
                  <span className="text-base font-bold">Web</span>
                </span>
              </a>
              <a
                href={FACEBOOK_GROUP_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-14 flex-1 sm:col-span-2 items-center justify-center gap-2.5 rounded-xl border-2 border-hero-foreground/50 px-4 transition-colors hover:bg-hero-foreground/10"
              >
                <FacebookIcon />
                <span className="flex flex-col text-left leading-tight">
                  <span className="text-[0.625rem]">Join the tour</span>
                  <span className="text-base font-bold">Facebook group</span>
                </span>
              </a>
            </div>
          </div>

          <DialogPrimitive.Close className="mx-auto mt-3 flex min-h-11 items-center px-4 text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground">
            Close
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

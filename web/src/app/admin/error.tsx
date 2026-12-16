"use client";

import { RouteError } from "@/components/shared/route-error";

export default function AdminError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <RouteError error={error} onRetry={retry} title="Couldn't load the admin console" />;
}

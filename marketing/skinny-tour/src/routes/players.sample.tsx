import { createFileRoute } from "@tanstack/react-router";

import { PlayerProfile } from "@/components/site/player-profile";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/players/sample")({
  head: () =>
    pageHead({
      title: "Sample player profile — Skinny Singles Pickleball Tour",
      description: "Sample tour player profile with dummy data.",
      path: "/players/sample",
      noindex: true,
    }),
  component: PlayerProfile,
});

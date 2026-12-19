import { createFileRoute } from "@tanstack/react-router";

import { PlayerProfile } from "@/components/site/player-profile";

export const Route = createFileRoute("/players/sample")({
  head: () => ({
    meta: [
      { title: "Sample player profile — Skinny Singles Pickleball Tour" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PlayerProfile,
});

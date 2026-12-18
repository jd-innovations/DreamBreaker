import { createFileRoute } from "@tanstack/react-router";

import { Events } from "@/components/site/events";
import { Feed } from "@/components/site/feed";
import { Hero } from "@/components/site/hero";
import { Leaderboard } from "@/components/site/leaderboard";
import { GetInvolvedCta } from "@/components/site/get-involved-cta";
import { Results } from "@/components/site/results";

const TITLE = "Skinny Singles Pickleball Tour — Results, Rankings & Events";
const DESCRIPTION =
  "Tournament results, regional, sectional and national leaderboards, the player feed, event sign-ups and how to get involved as a player, director or host facility.";

// No og:image here: the hero is a bundled asset with a relative URL, so hosting supplies the preview.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <>
      <Hero />
      <GetInvolvedCta />
      <Results />
      <Leaderboard />
      <Feed />
      <Events />
    </>
  );
}

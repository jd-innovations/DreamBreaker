import { createFileRoute } from "@tanstack/react-router";

import { Events } from "@/components/site/events";
import { Feed } from "@/components/site/feed";
import { Hero } from "@/components/site/hero";
import { Leaderboard } from "@/components/site/leaderboard";
import { GetInvolvedCta } from "@/components/site/get-involved-cta";
import { Results } from "@/components/site/results";
import { ORGANIZATION_JSON_LD, pageHead } from "@/lib/seo";

const TITLE = "Skinny Singles Pickleball Tour — Results, Rankings & Events";
const DESCRIPTION =
  "Tournament results, regional, sectional and national leaderboards, the player feed, event sign-ups and how to get involved as a player, director or host facility.";

export const Route = createFileRoute("/")({
  head: () => {
    const h = pageHead({ title: TITLE, description: DESCRIPTION, path: "/" });
    return { ...h, scripts: [{ type: "application/ld+json", children: ORGANIZATION_JSON_LD }] };
  },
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

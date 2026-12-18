import { createFileRoute } from "@tanstack/react-router";

import { Recruitment } from "@/components/site/recruitment";

const TITLE = "Get Involved — Skinny Singles Pickleball Tour";
const DESCRIPTION =
  "Play it, run it or host it. Sign up as a player, tournament director or host facility and see how many have joined the Skinny Singles Pickleball Tour in each region.";

// No og:image here: the photo is a bundled asset with a relative URL, so hosting supplies the preview.
export const Route = createFileRoute("/get-involved")({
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
  component: Recruitment,
});

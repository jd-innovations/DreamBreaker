import { createFileRoute } from "@tanstack/react-router";

import { Recruitment } from "@/components/site/recruitment";
import { pageHead } from "@/lib/seo";

const TITLE = "Get Involved — Skinny Singles Pickleball Tour";
const DESCRIPTION =
  "Play it, run it or host it. Join the interest list as a player, tournament director or host facility and see how many have joined the Skinny Singles Pickleball Tour in each region.";

export const Route = createFileRoute("/get-involved")({
  head: () => pageHead({ title: TITLE, description: DESCRIPTION, path: "/get-involved" }),
  component: Recruitment,
});

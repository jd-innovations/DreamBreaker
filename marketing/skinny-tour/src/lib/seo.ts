// Page tags for the tour site: title, description, canonical URL and link previews.
export const SITE_URL = "https://tour.pickleballapp.app";
export const SITE_NAME = "Skinny Singles Pickleball Tour";
const DEFAULT_IMAGE = `${SITE_URL}/images/og-tour.jpg`;

type PageSeo = {
  title: string;
  description: string;
  /** Path on the site, starting with "/". */
  path: string;
  image?: string;
  noindex?: boolean;
};

export function pageHead({ title, description, path, image = DEFAULT_IMAGE, noindex }: PageSeo) {
  const url = `${SITE_URL}${path}`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      ...(noindex ? [{ name: "robots", content: "noindex, nofollow" }] : []),
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: image },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: `${SITE_NAME} logo over a skinny singles match` },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: image },
    ],
    links: noindex ? [] : [{ rel: "canonical", href: url }],
  };
}

/** Structured data for search engines: the tour as a sports organization. */
export const ORGANIZATION_JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "SportsOrganization",
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}/icon-512.png`,
  sport: "Pickleball",
  parentOrganization: {
    "@type": "Organization",
    name: "Pickleball App",
    url: "https://pickleballapp.app",
  },
});

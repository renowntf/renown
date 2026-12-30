import type { MetadataRoute } from "next";

import { docsUrl, siteUrl } from "@/lib/site";

// Crawlers may read every public page. Private screens (account, admin,
// receipts, the match room, private servers) and the sign-in plumbing are kept
// out; their pages also say noindex, so a link from elsewhere does not list
// them.
// Personal screens with a share card (Stats, Items, Locker, Loadout) and the
// call-up links under /join stay crawlable on purpose: they say noindex, and a
// blocked page could neither show that nor give a link preview its card.

export default function robots(): MetadataRoute.Robots {
	return {
		rules: [
			{
				allow: "/",
				disallow: [
					"/account",
					"/admin",
					"/ai",
					"/api/",
					"/login",
					"/match",
					"/private",
					"/success",
				],
				userAgent: "*",
			},
		],
		// The field manual lives on its own host with its own sitemap.
		sitemap: [siteUrl("/sitemap.xml"), docsUrl("/sitemap.xml")],
	};
}

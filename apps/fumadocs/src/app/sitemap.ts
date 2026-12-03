import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/shared";
import { isWrittenPage, source } from "@/lib/source";

export const revalidate = false;

export default function sitemap(): MetadataRoute.Sitemap {
	return [
		{ changeFrequency: "weekly", priority: 1, url: `${siteUrl}/` },
		...source.getPages().map((page): MetadataRoute.Sitemap[number] => ({
			changeFrequency: "weekly",
			lastModified: isWrittenPage(page) ? page.data.lastModified : undefined,
			priority: page.slugs.length === 0 ? 0.9 : 0.8,
			url: `${siteUrl}${page.url}`,
		})),
	];
}

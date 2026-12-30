import {
	DocsBody,
	DocsDescription,
	DocsPage,
	DocsTitle,
	MarkdownCopyButton,
	ViewOptionsPopover,
} from "fumadocs-ui/layouts/docs/page";
import { createRelativeLink } from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment } from "react";

import { APIPage } from "@/components/api-page";
import { BlockFeedback } from "@/components/feedback/block-feedback";
import { isFeedbackEnabled } from "@/components/feedback/config";
import { PageFeedback } from "@/components/feedback/page-feedback";
import { JsonLd } from "@/components/json-ld";
import { getMDXComponents } from "@/components/mdx";
import { PageTop } from "@/components/page-top";
import { SiteLink } from "@/components/site-link";
import {
	appDescription,
	appName,
	docsRoute,
	githubSourceUrl,
	siteUrl,
} from "@/lib/shared";
import {
	apiPageData,
	getPageAbsoluteUrl,
	getPageImageUrl,
	getPageMarkdownUrl,
	isWrittenPage,
	source,
	type WrittenPage,
} from "@/lib/source";

/** "30 December 2026": 12/13/2026 and 03/04/2026 read differently by country. */
const updatedOn = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "long",
	timeZone: "UTC",
	year: "numeric",
});

function pageJsonLd(page: WrittenPage) {
	const url = getPageAbsoluteUrl(page);
	const publisher = { "@type": "Organization", name: appName, url: siteUrl };

	return {
		"@context": "https://schema.org",
		"@graph": [
			{
				"@id": `${url}#article`,
				"@type": "TechArticle",
				author: publisher,
				dateModified: page.data.lastModified?.toISOString(),
				description: page.data.description ?? appDescription,
				headline: page.data.title,
				image: `${siteUrl}${getPageImageUrl(page).url}`,
				inLanguage: "en",
				mainEntityOfPage: url,
				publisher,
				url,
			},
			{
				"@type": "BreadcrumbList",
				itemListElement: [
					{
						"@type": "ListItem",
						item: `${siteUrl}/`,
						name: "Home",
						position: 1,
					},
					{
						"@type": "ListItem",
						item: `${siteUrl}${docsRoute}`,
						name: "Docs",
						position: 2,
					},
					...(page.slugs.length > 0
						? [
								{
									"@type": "ListItem",
									item: url,
									name: page.data.title,
									position: 3,
								},
							]
						: []),
				],
			},
		],
	};
}

export default async function Page(props: PageProps<"/docs/[[...slug]]">) {
	const params = await props.params;
	const page = source.getPage(params.slug);
	if (!page) {
		notFound();
	}

	if (!isWrittenPage(page)) {
		// A generated API reference page: no Markdown copy or page feedback,
		// since there is no written source behind it.
		const api = apiPageData(page);
		return (
			<>
				<PageTop />
				<DocsPage
					full
					tableOfContent={{ style: "clerk" }}
					tableOfContentPopover={{ style: "clerk" }}
					toc={api.toc}
				>
					<DocsTitle>{api.title}</DocsTitle>
					<DocsDescription className="mb-0">{api.description}</DocsDescription>
					<DocsBody>
						<APIPage {...api.getOpenAPIPageProps()} />
					</DocsBody>
				</DocsPage>
			</>
		);
	}

	const MDX = page.data.body;
	const markdownUrl = getPageMarkdownUrl(page).url;
	const feedback = isFeedbackEnabled();
	// With feedback on, the body is wrapped so a selected block can be named.
	const Body = feedback ? BlockFeedback : Fragment;

	return (
		<>
			<PageTop />
			<DocsPage
				full={page.data.full}
				tableOfContent={{ style: "clerk" }}
				tableOfContentPopover={{ style: "clerk" }}
				toc={page.data.toc}
			>
				<JsonLd data={pageJsonLd(page)} />
				<DocsTitle>{page.data.title}</DocsTitle>
				<DocsDescription className="mb-0">
					{page.data.description}
				</DocsDescription>
				<div className="flex flex-row items-center gap-2 border-b pb-6">
					<MarkdownCopyButton markdownUrl={markdownUrl} />
					<ViewOptionsPopover
						githubUrl={githubSourceUrl(page.path)}
						markdownUrl={markdownUrl}
					/>
				</div>
				<DocsBody>
					<Body>
						<MDX
							components={getMDXComponents({
								// Links to other pages by their file path work, and
								// renown.tf stays in this tab (components/site-link.tsx).
								a: createRelativeLink(source, page, SiteLink),
							})}
						/>
					</Body>
				</DocsBody>
				{feedback ? <PageFeedback /> : null}
				{page.data.lastModified ? (
					<p className="text-fd-muted-foreground text-sm">
						Last updated on {updatedOn.format(page.data.lastModified)}
					</p>
				) : null}
			</DocsPage>
		</>
	);
}

export async function generateStaticParams() {
	return source.generateParams();
}

export async function generateMetadata(
	props: PageProps<"/docs/[[...slug]]">
): Promise<Metadata> {
	const params = await props.params;
	const page = source.getPage(params.slug);
	if (!page) {
		notFound();
	}

	const description = page.data.description ?? appDescription;
	// The overview's own title is "Renown", which would read "Renown | Renown
	// field manual" in a tab or a search result.
	const title = page.slugs.length === 0 ? "Overview" : page.data.title;
	const image = {
		alt: `${title} | ${appName}`,
		height: 630,
		url: getPageImageUrl(page).url,
		width: 1200,
	};

	return {
		alternates: {
			canonical: page.url,
			// Only a written page has a Markdown copy; an API reference page has none.
			types: isWrittenPage(page)
				? { "text/markdown": getPageMarkdownUrl(page).url }
				: undefined,
		},
		description,
		metadataBase: new URL(siteUrl),
		openGraph: {
			description,
			images: [image],
			modifiedTime: isWrittenPage(page)
				? page.data.lastModified?.toISOString()
				: undefined,
			siteName: appName,
			title,
			type: "article",
			url: page.url,
		},
		title,
		twitter: {
			card: "summary_large_image",
			description,
			images: [image],
			title,
		},
	};
}

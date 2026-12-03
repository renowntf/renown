import { notFound } from "next/navigation";

import {
	getLLMText,
	getPageAbsoluteUrl,
	getPageMarkdownUrl,
	getWrittenPages,
	isWrittenPage,
	source,
} from "@/lib/source";

export const revalidate = false;

export async function GET(
	_req: Request,
	{ params }: RouteContext<"/llms.mdx/docs/[[...slug]]">
) {
	const { slug } = await params;
	const page = source.getPage(slug?.slice(0, -1));
	// API reference pages have no written Markdown source.
	if (!(page && isWrittenPage(page))) {
		notFound();
	}

	return new Response(await getLLMText(page), {
		headers: {
			"Content-Type": "text/markdown; charset=utf-8",
			// Search engines credit the HTML page, not this Markdown copy.
			Link: `<${getPageAbsoluteUrl(page)}>; rel="canonical"`,
		},
	});
}

export function generateStaticParams() {
	return getWrittenPages().map((page) => ({
		lang: page.locale,
		slug: getPageMarkdownUrl(page).segments,
	}));
}

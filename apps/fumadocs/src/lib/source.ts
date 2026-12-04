import {
	type InferPageType,
	loader,
	multiple,
	type PageData,
} from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import type { OpenAPIPageData } from "fumadocs-openapi/server";

import { pageLastModified } from "./content-dates";
import { hasOpenAPISpec, openapi } from "./openapi";
import { docsContentRoute, docsImageRoute, docsRoute, siteUrl } from "./shared";

// MDX plugins (Mermaid, block IDs, image sizing) are global: see source.config.ts.
const docs = defineDocs({
	dir: "content/docs",
	docs: {
		// The date of the last commit that touched each page: from Git, or from
		// content-timestamps.json where the build has no history (lib/content-dates.ts).
		lastModified: pageLastModified,
		postprocess: {
			includeProcessedMarkdown: true,
		},
		schema: pageSchema,
	},
	meta: {
		schema: metaSchema,
	},
});

// The written pages, plus the API reference under /docs/api when the API side
// has handed over its OpenAPI file (see lib/openapi.ts).
const apiReference = hasOpenAPISpec
	? await openapi.staticSource({
			baseDir: "api",
			groupBy: "tag",
			meta: { folderStyle: "folder" },
			per: "operation",
		})
	: { files: [] };

// See https://fumadocs.dev/docs/headless/source-api for more info. page.type is
// the key of the source a page comes from: "docs" or "api".
export const source = loader(
	multiple({
		api: apiReference,
		docs: docs.toFumadocsSource(),
	}),
	{
		baseUrl: docsRoute,
		plugins: [lucideIconsPlugin(), openapi.loaderPlugin()],
	}
);

export type DocsPage = InferPageType<typeof source>;

/** A written page, as opposed to a generated API reference page. */
export type WrittenPage = Extract<DocsPage, { type: "docs" }>;

export function isWrittenPage(page: DocsPage): page is WrittenPage {
	return page.type === "docs";
}

function isOpenAPIPageData(data: PageData): data is OpenAPIPageData {
	return "getOpenAPIPageProps" in data;
}

/**
 * An API reference page's data. The loader types every page of a merged source
 * (multiple()) as plain PageData; the OpenAPI source fills in its toc and page
 * props, and this checks they are there.
 */
export function apiPageData(
	page: Exclude<DocsPage, WrittenPage>
): OpenAPIPageData {
	if (!isOpenAPIPageData(page.data)) {
		throw new Error(`${page.url} is not an API reference page`);
	}
	return page.data;
}

/** Written pages only: for the llms files and the AI search index. */
export function getWrittenPages(): WrittenPage[] {
	return source.getPages().filter(isWrittenPage);
}

export function getPageImageUrl(page: DocsPage) {
	const segments = [...page.slugs, "image.png"];

	return {
		segments,
		url:
			"/" +
			[page.locale, ...docsImageRoute.split("/"), ...segments]
				.filter(Boolean)
				.join("/"),
	};
}

export function getPageMarkdownUrl(page: DocsPage) {
	const segments = [...page.slugs, "content.md"];

	return {
		segments,
		url:
			"/" +
			[page.locale, ...docsContentRoute.split("/"), ...segments]
				.filter(Boolean)
				.join("/"),
	};
}

/** Absolute URL of a docs page. */
export function getPageAbsoluteUrl(page: DocsPage) {
	return `${siteUrl}${page.url}`;
}

export async function getLLMText(page: WrittenPage) {
	const processed = await page.data.getText("processed");
	const header = [
		`Source: ${getPageAbsoluteUrl(page)}`,
		page.data.description ? `Description: ${page.data.description}` : "",
		page.data.lastModified
			? `Last updated: ${page.data.lastModified.toISOString().slice(0, 10)}`
			: "",
	].filter(Boolean);

	return `# ${page.data.title}

${header.join("\n")}

${processed}`;
}

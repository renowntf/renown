import type { SortedResult } from "fumadocs-core/search";
import { createFromSource } from "fumadocs-core/search/server";

import { orderHits } from "@/lib/search-order";
import { source } from "@/lib/source";

const server = createFromSource(source);

export async function GET(request: Request): Promise<Response> {
	const query = new URL(request.url).searchParams.get("query") ?? "";
	const answer = await server.GET(request);
	if (!(query && answer.ok)) {
		return answer;
	}
	const hits: SortedResult[] = await answer.json();
	return Response.json(
		orderHits(query, hits, (slug) => {
			const page = source.getPage([slug]);
			return page
				? {
						description: page.data.description,
						title: page.data.title ?? slug,
						url: page.url,
					}
				: undefined;
		})
	);
}

// Answers of the API that come late, get lost or are a failure, for the
// signed-in checks of what a page does then. The page's own fetch is wrapped:
// Playwright's route.fetch() would go around this run's API.

import type { Page } from "playwright-core";

/** What happens to the answers of one address of the API. */
export type Fault = "fail" | "lose" | "slow";

/** Runs in the page: spoils the answers named in session storage. The
 * request itself still reaches the API, except for "fail". */
export function spoiler(slowMs: number) {
	const { fetch: ask } = window;
	window.fetch = async (input, init) => {
		const url = String(input instanceof Request ? input.url : input);
		const [path, fault] = (sessionStorage.getItem("fault") ?? "").split(" ");
		if (!(path && new URL(url, location.href).pathname.endsWith(path))) {
			return ask(input, init);
		}
		if (fault === "fail") {
			return new Response("{}", { status: 503 });
		}
		const answer = await ask(input, init);
		if (fault === "lose") {
			throw new TypeError("The answer got lost");
		}
		await new Promise((done) => setTimeout(done, slowMs));
		return answer;
	};
}

export async function spoil(page: Page, path: string, fault: Fault | null) {
	await page.evaluate(
		(value) => sessionStorage.setItem("fault", value),
		fault ? `${path} ${fault}` : ""
	);
}

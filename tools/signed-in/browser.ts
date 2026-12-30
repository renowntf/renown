// The browser of the signed-in checks: Google Chrome through playwright-core,
// in which api.renown.tf is the API of this run (signed-in/stack.ts). Every
// other address is the real one, so the pages are the live site's.

import type { Browser, BrowserContext, Page } from "playwright-core";

import {
	API,
	apiFlags,
	type Merc,
	READY_FORM,
	SITE,
	type Stack,
} from "./stack";

const { chromium } = (await import(
	process.env.CHROMIUM ?? "playwright-core"
)) as typeof import("playwright-core");

const WAIT_MS = 45_000;

export interface Screen {
	height: number;
	width: number;
}
export const DESKTOP: Screen = { height: 900, width: 1440 };
export const TABLET: Screen = { height: 1180, width: 820 };
export const PHONE: Screen = { height: 844, width: 390 };

export async function openBrowser(stack: Stack): Promise<Browser> {
	return await chromium.launch({
		args: [
			...apiFlags(stack),
			// A public page may ask this machine: here that is the API.
			"--disable-features=LocalNetworkAccessChecks",
			"--use-angle=swiftshader",
			"--enable-unsafe-swiftshader",
			"--ignore-gpu-blocklist",
		],
		channel: "chrome",
	});
}

/** Runs in the page: the live site gets no change, the API still does. */
function readsOnly(site: string) {
	const isChange = (url: string | URL, method = "GET") =>
		new URL(url, location.href).origin === site &&
		!["GET", "HEAD"].includes(method.toUpperCase());
	const { fetch: ask } = window;
	window.fetch = (input, init) => {
		const request = input instanceof Request ? input : null;
		return isChange(
			request?.url ?? String(input),
			init?.method ?? request?.method
		)
			? Promise.reject(new TypeError("Reads only"))
			: ask(input, init);
	};
	const beacon = navigator.sendBeacon.bind(navigator);
	navigator.sendBeacon = (url, data) =>
		!isChange(url, "POST") && beacon(url, data);
}

/**
 * One merc's own browser window, before any sign-in. `leaving` is for a check
 * of what a page sends while it goes away: Playwright's own filter holds
 * every request for a moment, and one of a page that is gone is then lost,
 * which no merc's browser does. The filter is in the page there.
 */
export async function openScreen(
	browser: Browser,
	size: Screen,
	theme: "dark" | "light" = "dark",
	{ leaving = false }: { leaving?: boolean } = {}
): Promise<BrowserContext> {
	const touch = size.width < 1000;
	const context = await browser.newContext({
		colorScheme: theme,
		deviceScaleFactor: size.width < 600 ? 2 : 1,
		hasTouch: touch,
		isMobile: touch,
		viewport: size,
	});
	await context.addInitScript((chosen) => {
		try {
			localStorage.setItem("theme", chosen);
			localStorage.setItem("renown:low-perf", "off");
		} catch {
			// A frame without storage.
		}
	}, theme);
	// Changes go to this run's API; the live site itself only gets reads.
	if (leaving) {
		await context.addInitScript(readsOnly, SITE);
		return context;
	}
	await context.route(`${SITE}/**`, async (route) => {
		const reads = ["GET", "HEAD"].includes(route.request().method());
		await (reads ? route.continue() : route.abort());
	});
	return context;
}

/** Signs in through the site's own form. onCode gives the code of the merc's
 * authenticator app, for an account that has one. */
export async function signIn(
	context: BrowserContext,
	merc: Merc,
	onCode?: (page: Page) => Promise<string>
) {
	const page = await context.newPage();
	await page.goto(`${SITE}/login`, { timeout: WAIT_MS });
	// Typed before the page runs, the words would be lost.
	await page.waitForFunction(READY_FORM, undefined, { timeout: WAIT_MS });
	await page.fill("#email", merc.email);
	await page.fill("#password", merc.password);
	await page.click("form:has(#password) button[type='submit']");
	if (onCode) {
		const step = page.locator('[data-testid="sign-in-code"]');
		await step.waitFor({ timeout: WAIT_MS });
		await step.locator('[data-testid="step-code"]').fill(await onCode(page));
		await step.locator("button[type='submit']").click();
	}
	await page.waitForURL((url) => url.pathname !== "/login", {
		timeout: WAIT_MS,
	});
	return page;
}

/** Asks the API from the merc's page, as the site's own buttons do. */
export async function ask<T>(
	page: Page,
	path: string,
	body?: unknown
): Promise<T> {
	const { answer, status } = await page.evaluate(
		async ({ body: sent, url }) => {
			const response = await fetch(url, {
				credentials: "include",
				...(sent === undefined
					? {}
					: {
							body: JSON.stringify(sent),
							headers: { "Content-Type": "application/json" },
							method: "POST",
						}),
			});
			return { answer: await response.json(), status: response.status };
		},
		{ body, url: `${API}${path}` }
	);
	if (status >= 400) {
		throw new Error(`${path}: ${status} ${JSON.stringify(answer)}`);
	}
	return answer as T;
}

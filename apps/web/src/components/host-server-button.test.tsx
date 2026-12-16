import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { HostServerButton as HostServerButtonType } from "./host-server-button";

let HostServerButton: typeof HostServerButtonType;

beforeAll(async () => {
	// The web env needs an API address to load. The hosting variables are
	// removed so the button reads the same defaults a fresh deployment has.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	delete process.env.NEXT_PUBLIC_ALCHEMY_HOSTING;
	delete process.env.NEXT_PUBLIC_ALCHEMY_URL;
	({ HostServerButton } = await import("./host-server-button"));
});

function hrefOf(markup: string): string | null {
	const match = markup.match(/<a [^>]*href="([^"]*)"/);
	return match?.[1] ? match[1].replaceAll("&amp;", "&") : null;
}

describe("Host a Renown server button", () => {
	test("is not rendered with the default environment", () => {
		expect(renderToStaticMarkup(<HostServerButton />)).toBe("");
	});

	test("links to the Alchemy deploy page for a Renown TF2 server when on", () => {
		const markup = renderToStaticMarkup(
			<HostServerButton
				config={{ baseUrl: "https://alchemy.example", hosting: "1" }}
			/>
		);
		expect(markup).toContain(">Host a Renown server</a>");
		expect(hrefOf(markup)).toBe(
			"https://alchemy.example/deploy?game=tf2&mode=renown&ref=renown"
		);
	});

	test("Alchemy is ours, so the button stays in the tab", () => {
		const markup = renderToStaticMarkup(
			<HostServerButton
				config={{ baseUrl: "https://alchemy.titan.tf", hosting: "1" }}
			/>
		);
		expect(markup).toContain(">Host a Renown server</a>");
		expect(markup).not.toContain("_blank");
	});

	test("keeps a path on the base address and drops a trailing slash", () => {
		expect(
			hrefOf(
				renderToStaticMarkup(
					<HostServerButton config={{ baseUrl: "https://alchemy.example/", hosting: "1" }} />
				)
			)
		).toBe("https://alchemy.example/deploy?game=tf2&mode=renown&ref=renown");
		expect(
			hrefOf(
				renderToStaticMarkup(
					<HostServerButton
						config={{ baseUrl: "https://example.com/alchemy/", hosting: "1" }}
					/>
				)
			)
		).toBe("https://example.com/alchemy/deploy?game=tf2&mode=renown&ref=renown");
	});

	test("is not rendered when the flag is off, even with an address", () => {
		for (const hosting of [undefined, "0", "true", "yes"]) {
			expect(
				renderToStaticMarkup(
					<HostServerButton config={{ baseUrl: "https://alchemy.example", hosting }} />
				)
			).toBe("");
		}
	});

	test("is not rendered when the flag is on but no usable address is set", () => {
		for (const baseUrl of [undefined, "", "not a url", "javascript:alert(1)", "ftp://alchemy.example"]) {
			expect(
				renderToStaticMarkup(<HostServerButton config={{ baseUrl, hosting: "1" }} />)
			).toBe("");
		}
	});
});

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import {
	createServer,
	type IncomingMessage,
	Server,
	type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveStatic } from "next/dist/server/serve-static";

import {
	readEtags,
	tagArt,
	tagArtFirst,
	writeEtags,
} from "../../scripts/art-etags.mjs";

// The public files' ETags come from their content (scripts/art-etags.mjs), so
// a release that changes no picture sends none again. Next's own file sender
// answers here, the one that serves public/ in the image.

const MODEL = "0123456789".repeat(300);
const OLD = new Date("2026-12-01T10:00:00Z");
const NEW = new Date("2026-12-30T10:00:00Z");

let dir = "";
let site = "";
let server: Server;
let tags: ReturnType<typeof readEtags>;

const publicDir = () => join(dir, "public");
const at = (name: string) => join(publicDir(), "assets", name);

/** What the image build does: every file has the build's time. */
function release(time: Date) {
	for (const name of ["hat.glb", "a b.webp", "late.webp"]) {
		utimesSync(at(name), time, time);
	}
	writeEtags(publicDir(), join(dir, "tags.json"));
	tags = readEtags(join(dir, "tags.json"));
	// Not on the list, as a file nobody listed would be.
	tags.delete("/assets/late.webp");
}

beforeAll(async () => {
	dir = mkdtempSync(join(tmpdir(), "art-etags-"));
	mkdirSync(join(publicDir(), "assets"), { recursive: true });
	writeFileSync(at("hat.glb"), MODEL);
	writeFileSync(at("a b.webp"), "picture");
	writeFileSync(at("late.webp"), "late");
	release(OLD);
	server = createServer((req, res) => {
		tagArt(req, res, tags);
		serveStatic(req, res, req.url ?? "", { root: publicDir() }).catch(() => {
			res.statusCode = 500;
			res.end();
		});
	});
	await new Promise<void>((resolve) => {
		server.listen(0, "127.0.0.1", () => resolve());
	});
	site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
	server.close();
	rmSync(dir, { force: true, recursive: true });
});

const ask = (
	path: string,
	headers: Record<string, string> = {},
	method = "GET"
) => fetch(site + path, { headers, method });

/** What a browser that has the file sends with its check. */
async function known(path: string) {
	const { headers } = await ask(path, {}, "HEAD");
	return {
		"Cache-Control": "max-age=0",
		"If-Modified-Since": headers.get("last-modified") ?? "",
		"If-None-Match": headers.get("etag") ?? "",
	};
}

describe("a public file's ETag", () => {
	test("stays the same over a release that does not change the file", async () => {
		release(OLD);
		const has = await known("/assets/hat.glb");
		expect(has["If-None-Match"]).toStartWith('W/"');
		release(NEW);
		const again = await ask("/assets/hat.glb", has);
		expect(again.status).toBe(304);
		expect(await again.text()).toBe("");
		expect((await ask("/assets/hat.glb", has, "HEAD")).status).toBe(304);
	});

	test("changes with the content, also at the same size and time", async () => {
		release(OLD);
		const has = await known("/assets/hat.glb");
		const changed = MODEL.replace("0", "x");
		writeFileSync(at("hat.glb"), changed);
		release(OLD);
		const again = await ask("/assets/hat.glb", has);
		expect(again.status).toBe(200);
		expect(await again.text()).toBe(changed);
		writeFileSync(at("hat.glb"), MODEL);
		release(OLD);
	});

	test("a part of a file is still a part, of this content only", async () => {
		release(OLD);
		const tag = (await known("/assets/hat.glb"))["If-None-Match"];
		const range = { Range: "bytes=10-19" };
		const part = await ask("/assets/hat.glb", { ...range, "If-Range": tag });
		expect(part.status).toBe(206);
		expect(part.headers.get("content-range")).toBe("bytes 10-19/3000");
		expect(await part.text()).toBe("0123456789");
		const other = await ask("/assets/hat.glb", {
			...range,
			"If-Range": 'W/"another"',
		});
		expect(other.status).toBe(200);
		expect(await other.text()).toBe(MODEL);
	});

	test("an encoded address and one with a query find their file", () => {
		const tagged = (url: string, method = "GET") => {
			const sent: Record<string, string> = {};
			tagArt(
				{ headers: {}, method, url } as unknown as IncomingMessage,
				{
					setHeader: (name: string, value: string) => {
						sent[name] = value;
					},
				} as unknown as ServerResponse,
				tags
			);
			return sent.ETag;
		};
		const tag = tags.get("/assets/a b.webp");
		expect(tag).toBeDefined();
		expect(tagged("/assets/a%20b.webp?v=1")).toBe(tag);
		expect(tagged("/assets/a%20b.webp", "POST")).toBeUndefined();
		expect(tagged("/assets/%")).toBeUndefined();
		expect(tagged("/play")).toBeUndefined();
	});

	test("a file that is not on the list keeps Next's own", async () => {
		release(OLD);
		const has = await known("/assets/late.webp");
		expect(has["If-None-Match"]).toStartWith('W/"4-');
		expect((await ask("/assets/late.webp", has)).status).toBe(304);
		release(NEW);
		expect((await ask("/assets/late.webp", has)).status).toBe(200);
	});
});

test("every server of the process tags the files before it answers", () => {
	const stop = tagArtFirst(tags);
	const seen: unknown[] = [];
	const sent = new Map<string, string>();
	const one = new Server();
	one.on("request", () => seen.push(sent.get("ETag")));
	const request = () =>
		one.emit(
			"request",
			{ headers: {}, method: "GET", url: "/assets/hat.glb" },
			{ setHeader: (name: string, value: string) => sent.set(name, value) }
		);
	try {
		request();
	} finally {
		stop();
	}
	expect(seen).toEqual([tags.get("/assets/hat.glb")]);
	sent.clear();
	request();
	expect(seen).toHaveLength(2);
	expect(seen[1]).toBeUndefined();
});

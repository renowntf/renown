import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { brotliDecompressSync } from "node:zlib";

import {
	brotliFiles,
	compressStatic,
	EVERY_ADDRESS,
	sendBrotli,
} from "../../scripts/static-br.mjs";
import { FRAME_HEADERS } from "./frame-headers";

// The built scripts and styles go out as Brotli files made by the image build
// (scripts/static-br.mjs); whatever has none is left to Next.

const SCRIPT = "export const words = 'gg';\n".repeat(200);
let dir = "";
let files: ReturnType<typeof brotliFiles>;

beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), "static-br-"));
	mkdirSync(join(dir, "chunks", "app", "[id]"), { recursive: true });
	writeFileSync(join(dir, "chunks", "a.js"), SCRIPT);
	writeFileSync(join(dir, "chunks", "app", "[id]", "page.js"), SCRIPT);
	writeFileSync(join(dir, "chunks", "a.js.map"), SCRIPT);
	writeFileSync(join(dir, "chunks", "tiny.js"), "1;");
	expect(compressStatic(dir).files).toBe(2);
	files = brotliFiles(dir);
});

afterAll(() => rmSync(dir, { force: true, recursive: true }));

function ask(url: string, headers: Record<string, string>, method = "GET") {
	const sent: Buffer[] = [];
	const out = { head: {} as Record<string, string>, status: 0 };
	const res = Object.assign(
		new Writable({
			write(chunk, _encoding, done) {
				sent.push(Buffer.from(chunk));
				done();
			},
		}),
		{
			writeHead(status: number, head: Record<string, string>) {
				out.status = status;
				out.head = head;
			},
		}
	);
	const done = new Promise<void>((resolve) => {
		res.on("finish", () => resolve());
	});
	const taken = sendBrotli(
		{ headers, method, url } as unknown as IncomingMessage,
		res as unknown as ServerResponse,
		files
	);
	return { done, out, sent, taken };
}

const BR = { "accept-encoding": "gzip, deflate, br, zstd" };

test("a browser that takes Brotli gets the file made by the build", async () => {
	const { done, out, sent, taken } = ask("/_next/static/chunks/a.js?v=1", BR);
	expect(taken).toBe(true);
	await done;
	expect(out.status).toBe(200);
	expect(out.head["Content-Encoding"]).toBe("br");
	expect(out.head["Content-Type"]).toStartWith("application/javascript");
	expect(out.head["Cache-Control"]).toContain("immutable");
	expect(out.head.Vary).toBe("Accept-Encoding");
	expect(brotliDecompressSync(Buffer.concat(sent)).toString()).toBe(SCRIPT);
});

test("an encoded address finds its file, and HEAD sends no body", async () => {
	const { done, sent, taken } = ask(
		"/_next/static/chunks/app/%5Bid%5D/page.js",
		BR,
		"HEAD"
	);
	expect(taken).toBe(true);
	await done;
	expect(sent).toHaveLength(0);
});

test("everything else is Next's", () => {
	const url = "/_next/static/chunks/a.js";
	expect(ask(url, {}).taken).toBe(false);
	expect(ask(url, { "accept-encoding": "gzip" }).taken).toBe(false);
	expect(ask(url, { "accept-encoding": "gzip, br;q=0" }).taken).toBe(false);
	expect(ask(url, { ...BR, range: "bytes=0-9" }).taken).toBe(false);
	expect(ask(url, BR, "POST").taken).toBe(false);
	expect(ask("/_next/static/chunks/tiny.js", BR).taken).toBe(false);
	expect(ask("/_next/static/chunks/a.js.map", BR).taken).toBe(false);
	expect(ask("/_next/static/../../server.js", BR).taken).toBe(false);
	expect(ask("/_next/static/%", BR).taken).toBe(false);
	expect(ask("/play", BR).taken).toBe(false);
});

test("the files carry the headers of every other address", () => {
	expect(EVERY_ADDRESS).toEqual(
		Object.fromEntries(
			FRAME_HEADERS.map(({ key, value }) => [key, value])
		) as typeof EVERY_ADDRESS
	);
});

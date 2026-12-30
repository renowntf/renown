// The ETag of the files in public/ (art, icons, models, sounds). Next makes it
// from a file's size and time, and every image build gives every file a new
// time: after each release a browser's check ("has this changed?") was
// answered with the whole file again, changed or not (#782). So the image
// build writes a list of tags made from the files' content
// (art-etags-build.mjs), and the server puts the tag on the answer before Next
// sends the file (static-br-serve.mjs). Next keeps a tag that is already
// there, and still answers 304, HEAD, ranges and compression by itself. A file
// that is not on the list keeps Next's own tag.
// Only infra/dokploy/Dockerfile.web uses this.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { Server } from "node:http";
import { sep } from "node:path";

import { filesIn, pathOf } from "./static-br.mjs";

/**
 * Weak ("W/"), as Next's own: the same tag goes out with the file as it is and
 * with its compressed copy.
 * @param {Buffer} content
 */
const tagOf = (content) =>
	`W/"${createHash("sha256").update(content).digest("hex").slice(0, 20)}"`;

/**
 * Writes the list, address to tag, of every file in `dir`.
 * @param {string} dir The build's public folder.
 * @param {string} list Where the list goes.
 */
export function writeEtags(dir, list) {
	/** @type {Record<string, string>} */
	const tags = {};
	for (const path of filesIn(dir).sort()) {
		const name = path.slice(dir.length).split(sep).join("/");
		tags[name] = tagOf(readFileSync(path));
	}
	writeFileSync(list, JSON.stringify(tags));
}

/**
 * The list, read once at the start.
 * @param {string} list
 * @returns {Map<string, string>}
 */
export function readEtags(list) {
	return new Map(Object.entries(JSON.parse(readFileSync(list, "utf8"))));
}

/**
 * Puts the tag on the answer when the request is for a listed file.
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 * @param {ReturnType<typeof readEtags>} tags
 */
export function tagArt(req, res, tags) {
	if (req.method !== "GET" && req.method !== "HEAD") {
		return;
	}
	const tag = tags.get(pathOf(req.url ?? ""));
	if (!tag) {
		return;
	}
	res.setHeader("ETag", tag);
	// A browser sends the time it knows along with the tag. The tag alone
	// decides (RFC 9110, 13.1.3), but Next's file sender asks for both to
	// match, and the time is another one after every release.
	if (req.headers["if-none-match"]) {
		Reflect.deleteProperty(req.headers, "if-modified-since");
	}
}

/**
 * Tags the files on every HTTP server this process starts.
 * @param {ReturnType<typeof readEtags>} tags
 */
export function tagArtFirst(tags) {
	const emit = Server.prototype.emit;
	/** @this {Server} @param {string | symbol} event @param {any[]} args */
	Server.prototype.emit = function tagFirst(event, ...args) {
		if (event === "request") {
			tagArt(args[0], args[1], tags);
		}
		return emit.call(this, event, ...args);
	};
	return () => {
		Server.prototype.emit = emit;
	};
}

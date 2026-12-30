// The built scripts and styles, sent as Brotli. Next compresses them with gzip
// on every request; Brotli at its best setting is about 15 % smaller, but far
// too slow to do per request. So the image build writes a .br file beside each
// one (static-br-build.mjs), and the server sends that file to a browser that
// takes it (static-br-serve.mjs). Everything else goes on to Next as before.
// Only infra/dokploy/Dockerfile.web uses this.

import {
	createReadStream,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { Server } from "node:http";
import { join, sep } from "node:path";
import { pipeline } from "node:stream";
import { brotliCompressSync, constants } from "node:zlib";

const URL_ROOT = "/_next/static/";
const TYPES = {
	".css": "text/css; charset=UTF-8",
	".js": "application/javascript; charset=UTF-8",
};
/** Under this a compressed file saves nothing worth a second copy. */
const SMALL = 1024;
const TAKES_BR =
	/(?:^|,)\s*br\s*(?:;\s*q=(?!0(?:\.0*)?\s*(?:,|$))[\d.]+\s*)?(?:,|$)/i;

/** What next.config.ts sends on every address (src/lib/frame-headers.ts). */
export const EVERY_ADDRESS = {
	"Content-Security-Policy": "frame-ancestors 'self'",
	"X-Frame-Options": "SAMEORIGIN",
};

/** @param {string} name */
function typeOf(name) {
	if (name.endsWith(".js")) {
		return TYPES[".js"];
	}
	return name.endsWith(".css") ? TYPES[".css"] : null;
}

/** Every file in `dir` and its folders. @param {string} dir @returns {string[]} */
export const filesIn = (dir) =>
	readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name));

/**
 * Writes the .br file beside every script and style in `dir`.
 * @param {string} dir The build's .next/static.
 */
export function compressStatic(dir) {
	let files = 0;
	let before = 0;
	let after = 0;
	for (const path of filesIn(dir)) {
		if (!typeOf(path)) {
			continue;
		}
		const raw = readFileSync(path);
		if (raw.length < SMALL) {
			continue;
		}
		const small = brotliCompressSync(raw, {
			params: {
				[constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
				[constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
				[constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
			},
		});
		writeFileSync(`${path}.br`, small);
		files += 1;
		before += raw.length;
		after += small.length;
	}
	return { after, before, files };
}

/**
 * The addresses that have a .br file, read once at the start, so a request
 * can only ever name one of these files.
 * @param {string} dir The server's .next/static.
 * @returns {Map<string, { path: string, type: string }>}
 */
export function brotliFiles(dir) {
	const found = new Map();
	for (const path of filesIn(dir)) {
		const type = path.endsWith(".br") ? typeOf(path.slice(0, -3)) : null;
		if (type) {
			const name = path
				.slice(dir.length + 1, -3)
				.split(sep)
				.join("/");
			found.set(URL_ROOT + name, { path, type });
		}
	}
	return found;
}

/** The path a request asks for, decoded; "" when it cannot be. @param {string} url */
export function pathOf(url) {
	try {
		return decodeURIComponent(url.split("?", 1)[0] ?? "");
	} catch {
		return "";
	}
}

/**
 * Answers the request when it is for one of these files and the browser takes
 * Brotli. False: not answered, so it is Next's.
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 * @param {ReturnType<typeof brotliFiles>} files
 */
export function sendBrotli(req, res, files) {
	const url = req.url ?? "";
	if (
		!(
			url.startsWith(URL_ROOT) &&
			(req.method === "GET" || req.method === "HEAD")
		) ||
		req.headers.range ||
		!TAKES_BR.test(String(req.headers["accept-encoding"] ?? ""))
	) {
		return false;
	}
	const file = files.get(pathOf(url));
	if (!file) {
		return false;
	}
	res.writeHead(200, {
		...EVERY_ADDRESS,
		"Cache-Control": "public, max-age=31536000, immutable",
		"Content-Encoding": "br",
		"Content-Type": file.type,
		Vary: "Accept-Encoding",
	});
	if (req.method === "HEAD") {
		res.end();
		return true;
	}
	// A read that fails, or a browser that leaves, ends this response only.
	pipeline(createReadStream(file.path), res, () => undefined);
	return true;
}

/**
 * Puts the files in front of every HTTP server this process starts.
 * @param {ReturnType<typeof brotliFiles>} files
 */
export function serveBrotliFirst(files) {
	const emit = Server.prototype.emit;
	/** @this {Server} @param {string | symbol} event @param {any[]} args */
	Server.prototype.emit = function brotliFirst(event, ...args) {
		if (event === "request" && sendBrotli(args[0], args[1], files)) {
			return true;
		}
		return emit.call(this, event, ...args);
	};
	return () => {
		Server.prototype.emit = emit;
	};
}

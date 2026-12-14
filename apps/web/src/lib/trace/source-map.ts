// Readable stacks for staff (components/admin/admin-trace-rows.tsx): a
// browser stack points into the built, minified files; the build ships a
// source map beside each (next.config.ts, productionBrowserSourceMaps), and
// this reads it to name the source file, line and function of each frame.
// Only the build that is live has its maps on the site, so a frame of an
// older build stays as it was.

/** One frame of a stack: where it ran in the built file. */
export interface StackFrame {
	column: number;
	fn: string | null;
	line: number;
	url: string;
}

/** Where a frame's code was written. */
export interface SourcePlace {
	column: number;
	line: number;
	name: string | null;
	source: string;
}

const CHROME_FRAME = /^\s*at (?:(.+?) \()?(\S+?):(\d+):(\d+)\)?\s*$/;
const GECKO_FRAME = /^\s*(.*?)@(\S+?):(\d+):(\d+)\s*$/;

/** The frames of a Chrome, Firefox or Safari stack. */
export function parseStack(stack: string): StackFrame[] {
	const frames: StackFrame[] = [];
	for (const text of stack.split("\n")) {
		const match = CHROME_FRAME.exec(text) ?? GECKO_FRAME.exec(text);
		if (!match) {
			continue;
		}
		const [, fn, url, line, column] = match;
		frames.push({
			column: Number(column),
			fn: fn?.trim() || null,
			line: Number(line),
			url: url ?? "",
		});
	}
	return frames;
}

const BASE64 =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const DIGIT = new Map([...BASE64].map((char, index) => [char, index]));

/** The numbers of one segment of a source map's mappings (VLQ). */
export function decodeVlq(segment: string): number[] {
	const values: number[] = [];
	let value = 0;
	let shift = 0;
	for (const char of segment) {
		const digit = DIGIT.get(char);
		if (digit === undefined) {
			return values;
		}
		value += (digit & 31) << shift;
		if (digit & 32) {
			shift += 5;
			continue;
		}
		const negative = value & 1;
		value >>>= 1;
		values.push(negative ? -value : value);
		value = 0;
		shift = 0;
	}
	return values;
}

/** A version 3 source map, as webpack writes it. */
export interface SourceMap {
	mappings: string;
	names?: string[];
	sourceRoot?: string;
	sources: string[];
}

/**
 * The source place of a 1-based line and column of the built file, or null
 * where the map says nothing of it.
 */
export function lookUp(
	map: SourceMap,
	line: number,
	column: number
): SourcePlace | null {
	const lines = map.mappings.split(";");
	if (line < 1 || line > lines.length) {
		return null;
	}
	// The source fields run on from line to line, so every earlier line is
	// read for them; the generated column starts again on each line.
	let source = 0;
	let sourceLine = 0;
	let sourceColumn = 0;
	let name = 0;
	let found: SourcePlace | null = null;
	for (let index = 0; index < line; index += 1) {
		let generated = 0;
		for (const segment of (lines[index] ?? "").split(",")) {
			if (!segment) {
				continue;
			}
			const values = decodeVlq(segment);
			generated += values[0] ?? 0;
			if (values.length < 4) {
				continue;
			}
			source += values[1] ?? 0;
			sourceLine += values[2] ?? 0;
			sourceColumn += values[3] ?? 0;
			const hasName = values.length >= 5;
			if (hasName) {
				name += values[4] ?? 0;
			}
			if (index === line - 1 && generated <= column - 1) {
				found = {
					column: sourceColumn + 1,
					line: sourceLine + 1,
					name: hasName ? (map.names?.[name] ?? null) : null,
					source: cleanSource(map.sources[source] ?? "?"),
				};
			}
		}
	}
	return found;
}

/** "webpack://_N_E/./src/app/page.tsx?1a2b" reads "src/app/page.tsx". */
export function cleanSource(source: string): string {
	return source
		.replace(/^webpack:\/\/[^/]*\//, "")
		.replace(/^\.\//, "")
		.replace(/\?[^/]*$/, "");
}

/** A frame the site's own maps can read: a built file of this origin. */
export function mappable(frame: StackFrame, origin: string): boolean {
	return (
		frame.url.startsWith(`${origin}/_next/static/`) && frame.url.endsWith(".js")
	);
}

/** Reads each frame through its map; a frame without one stays as it is. */
export async function readableStack(
	stack: string,
	origin: string,
	load: (url: string) => Promise<SourceMap | null>
): Promise<string> {
	const maps = new Map<string, Promise<SourceMap | null>>();
	const lines: string[] = [];
	for (const frame of parseStack(stack)) {
		const raw = `at ${frame.fn ?? "?"} (${frame.url}:${frame.line}:${frame.column})`;
		if (!mappable(frame, origin)) {
			lines.push(raw);
			continue;
		}
		let map = maps.get(frame.url);
		if (!map) {
			map = load(`${frame.url}.map`).catch(() => null);
			maps.set(frame.url, map);
		}
		const loaded = await map;
		const place = loaded ? lookUp(loaded, frame.line, frame.column) : null;
		lines.push(
			place
				? `at ${place.name ?? frame.fn ?? "?"} (${place.source}:${place.line}:${place.column})`
				: `${raw} [no map]`
		);
	}
	return lines.join("\n");
}

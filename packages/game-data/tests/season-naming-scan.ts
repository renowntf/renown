// The text a player can be shown, out of TypeScript or SourcePawn source:
// the code and its strings with every comment blanked out. Strings, template
// literals (with their ${} parts) and regex literals are read whole, so a
// "//" in a URL or a quote in a regex is not taken for something else. Blanks
// keep each line where it was, for line numbers.

export interface ScanSyntax {
	/** Regex literals, as in TypeScript. */
	regex: boolean;
	/** Template literals in backticks, as in TypeScript. */
	templates: boolean;
}

export const TYPESCRIPT: ScanSyntax = { regex: true, templates: true };
export const SOURCEPAWN: ScanSyntax = { regex: false, templates: false };

/** Words after which a "/" starts a regex, not a division. */
const REGEX_AFTER_WORDS = new Set([
	"await",
	"case",
	"delete",
	"do",
	"else",
	"in",
	"of",
	"return",
	"throw",
	"typeof",
	"void",
	"yield",
]);
const REGEX_AFTER_CHARS = "(,=:[!&|?{};+-*%<>~^";
const NOT_NEWLINE = /[^\n]/g;
const SPACE = /\s/;
const WORD_CHAR = /[\w$]/;
const FLAG = /[a-z]/i;

function blankOf(text: string): string {
	return text.replace(NOT_NEWLINE, " ");
}

/** The index just past a quoted string that opens at `start`. */
function stringEnd(source: string, start: number): number {
	const quote = source[start];
	let at = start + 1;
	while (at < source.length) {
		const char = source[at];
		if (char === "\\") {
			at += 2;
		} else if (char === quote || char === "\n") {
			return at + 1;
		} else {
			at += 1;
		}
	}
	return at;
}

/** The index just past a regex literal that opens at `start`, flags too,
 * or null when the line ends first (then it was a division). */
function regexEnd(source: string, start: number): number | null {
	let inClass = false;
	let at = start + 1;
	while (at < source.length && source[at] !== "\n") {
		const char = source[at];
		if (char === "\\") {
			at += 2;
			continue;
		}
		if (char === "/" && !inClass) {
			let end = at + 1;
			while (FLAG.test(source[end] ?? "")) {
				end += 1;
			}
			return end;
		}
		if (char === "[" || char === "]") {
			inClass = char === "[";
		}
		at += 1;
	}
	return null;
}

/** Whether a "/" after the code so far opens a regex. */
function regexMayStart(before: string): boolean {
	let end = before.length;
	while (end > 0 && SPACE.test(before[end - 1] ?? "")) {
		end -= 1;
	}
	const last = before[end - 1];
	if (last === undefined || REGEX_AFTER_CHARS.includes(last)) {
		return true;
	}
	let start = end;
	while (start > 0 && WORD_CHAR.test(before[start - 1] ?? "")) {
		start -= 1;
	}
	return REGEX_AFTER_WORDS.has(before.slice(start, end));
}

/** The end of a comment opening at `at`, or null when none opens there. */
function commentEnd(source: string, at: number): number | null {
	if (source[at] !== "/") {
		return null;
	}
	if (source[at + 1] === "/") {
		const end = source.indexOf("\n", at);
		return end === -1 ? source.length : end;
	}
	if (source[at + 1] === "*") {
		const end = source.indexOf("*/", at + 2);
		return end === -1 ? source.length : end + 2;
	}
	return null;
}

/** Reads source from left to right, blanking comments out. */
class Reader {
	out = "";
	at = 0;
	/** "template" inside a template literal's text, not its ${} parts. */
	mode: "code" | "template" = "code";
	/** Brace depth in code. */
	depth = 0;
	/** The depth to go back to when each open template ${} part closes. */
	readonly templateDepths: number[] = [];
	readonly source: string;
	readonly syntax: ScanSyntax;

	constructor(source: string, syntax: ScanSyntax) {
		this.source = source;
		this.syntax = syntax;
	}

	/** Copies the source up to `end` as it is. */
	keep(end: number): void {
		this.out += this.source.slice(this.at, end);
		this.at = end;
	}

	/** One step inside a template literal. */
	templateStep(): void {
		const char = this.source[this.at];
		const next = this.source[this.at + 1];
		if (char === "\\") {
			this.keep(this.at + 2);
		} else if (char === "`") {
			this.keep(this.at + 1);
			this.mode = "code";
		} else if (char === "$" && next === "{") {
			this.keep(this.at + 2);
			this.templateDepths.push(this.depth);
			this.depth = 0;
			this.mode = "code";
		} else {
			this.keep(this.at + 1);
		}
	}

	/** One brace, which may close a template's ${} part. */
	brace(char: string): void {
		if (char === "{") {
			this.depth += 1;
		} else if (this.depth === 0 && this.templateDepths.length > 0) {
			this.depth = this.templateDepths.pop() ?? 0;
			this.mode = "template";
		} else {
			this.depth -= 1;
		}
		this.keep(this.at + 1);
	}

	/** One step in code. */
	codeStep(): void {
		const char = this.source[this.at] ?? "";
		const comment = commentEnd(this.source, this.at);
		if (comment !== null) {
			this.out += blankOf(this.source.slice(this.at, comment));
			this.at = comment;
			return;
		}
		if (char === '"' || char === "'") {
			this.keep(stringEnd(this.source, this.at));
			return;
		}
		if (char === "`" && this.syntax.templates) {
			this.keep(this.at + 1);
			this.mode = "template";
			return;
		}
		const regex =
			char === "/" && this.syntax.regex && regexMayStart(this.out)
				? regexEnd(this.source, this.at)
				: null;
		if (regex !== null) {
			this.keep(regex);
		} else if (char === "{" || char === "}") {
			this.brace(char);
		} else {
			this.keep(this.at + 1);
		}
	}

	read(): string {
		while (this.at < this.source.length) {
			if (this.mode === "template") {
				this.templateStep();
			} else {
				this.codeStep();
			}
		}
		return this.out;
	}
}

/** `source` with its comments blanked out. */
export function withoutComments(source: string, syntax: ScanSyntax): string {
	return new Reader(source, syntax).read();
}

export interface SeasonNumberHit {
	/** The source line, trimmed. */
	line: string;
	lineNumber: number;
	/** The words found: "Season 0", "SEASON 0". */
	match: string;
}

/** A season with a number written after it, in any case. */
const SEASON_NUMBER = /\bseason\s+\d+/gi;

/** Every "Season <number>" in the code and strings of `source`. */
export function seasonNumberHits(
	source: string,
	syntax: ScanSyntax
): SeasonNumberHit[] {
	const code = withoutComments(source, syntax);
	const lines = source.split("\n");
	return [...code.matchAll(SEASON_NUMBER)].map((found) => {
		const lineNumber = code.slice(0, found.index).split("\n").length;
		return {
			line: (lines[lineNumber - 1] ?? "").trim(),
			lineNumber,
			match: found[0],
		};
	});
}

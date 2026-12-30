// A page of the player guide (apps/fumadocs/content/docs) as plain words, for
// the support chat's answers (guide-search.ts). A page is cut into sections
// at its headings, and a section into lines: a paragraph, a point of a list,
// a row of a table, a step or a fact. An answer quotes these lines as they
// are, so nothing here changes a word.

export interface GuideSection {
	heading: string | null;
	lines: string[];
	page: string;
	/** Where it stands on the docs site, "/docs/contracts#rules". */
	path: string;
}

/** A list in a component's attribute: facts, steps, items. */
const PAIRS = /\[((?:"(?:[^"\\]|\\.)*"(?:,\s*)?)+)\]/g;
const QUOTED = /"((?:[^"\\]|\\.)*)"/g;
const PICTURE = /^\/assets\//;

/** The words of a line, without the marks around them. */
export function plain(text: string): string {
	return text
		.replace(/!\[[^\]]*\]\([^)]*\)/g, "")
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
		.replace(/<\/?[A-Za-z][^>]*>/g, "")
		.replace(/\*\*([^*]+)\*\*/g, "$1")
		.replace(/(^|[^\w*])\*([^*\s][^*]*)\*/g, "$1$2")
		.replace(/`([^`]+)`/g, "$1")
		.replace(/\\([\\|*_`{}<>])/g, "$1")
		.replace(/\s+/g, " ")
		.trim();
}

/** A heading's anchor, as the docs site makes it (github-slugger). */
export function anchorOf(heading: string): string {
	return heading
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s_-]/gu, "")
		.replace(/\s/g, "-");
}

function frontmatter(source: string, key: string): string {
	const found = new RegExp(`^${key}:\\s*(.+)$`, "m").exec(source)?.[1] ?? "";
	return found.trim().replace(/^(["'])(.*)\1$/, "$2");
}

const cellsOf = (row: string) =>
	row
		.trim()
		.replace(/^\||\|$/g, "")
		.split(/(?<!\\)\|/)
		.map(plain);

/** A row as one line: "Robot kill: 0.325", or each cell with its column. */
function rowLine(head: readonly string[], cells: readonly string[]): string {
	const [first = "", ...rest] = cells;
	const said = rest
		.map((cell, at) =>
			cell && rest.length > 1 ? `${head[at + 1] ?? ""}: ${cell}` : cell
		)
		.filter(Boolean)
		.map((cell) => cell.replace(/\.$/, ""));
	return said.length > 0 ? `${first}: ${said.join(". ")}.` : first;
}

/** What a component's attributes say: "Weekly 2x bank: 100,000 XP". */
function componentLines(tag: string): string[] {
	return [...tag.matchAll(PAIRS)].flatMap((pair) => {
		const words = [...(pair[1] ?? "").matchAll(QUOTED)]
			.map((word) => plain(word[1] ?? ""))
			.filter((word) => word && !PICTURE.test(word));
		return words.length > 1
			? [`${words[0]}: ${words.slice(1).join(", ")}`]
			: [];
	});
}

/** The components whose words are for the eye: pictures and their names. */
const SILENT = /^<(PageHero|Faces|PicCards?|HudMap|ModePlans?)\b/;
const LIST = /^(?:[-*]|\d+\.)\s+/;

class SectionReader {
	readonly sections: GuideSection[] = [];
	private readonly anchors = new Map<string, number>();
	private open: GuideSection;
	private paragraph: string[] = [];
	private head: string[] | null = null;

	constructor(
		private readonly title: string,
		private readonly path: string
	) {
		this.open = this.start(null, "");
	}

	start(heading: string | null, anchor: string): GuideSection {
		this.flush();
		const path = anchor ? `${this.path}#${anchor}` : this.path;
		this.open = { heading, lines: [], page: this.title, path };
		this.sections.push(this.open);
		return this.open;
	}

	/** A heading: its own anchor, numbered when the page has it twice. */
	heading(text: string): void {
		const anchor = anchorOf(text);
		const seen = this.anchors.get(anchor) ?? 0;
		this.anchors.set(anchor, seen + 1);
		this.start(text, seen ? `${anchor}-${seen}` : anchor);
	}

	/** An accordion has no anchor of its own: it leads to the one above. */
	accordion(title: string): void {
		const [, anchor = ""] = this.open.path.split("#");
		this.start(title, anchor);
	}

	flush(): void {
		const text = plain(this.paragraph.join(" "));
		this.paragraph = [];
		if (text) {
			this.open.lines.push(text);
		}
	}

	add(lines: readonly string[]): void {
		this.flush();
		this.open.lines.push(...lines.filter(Boolean));
	}

	text(line: string): void {
		if (line.startsWith("|")) {
			this.row(line);
			return;
		}
		this.head = null;
		if (LIST.test(line)) {
			this.flush();
		}
		if (line) {
			this.paragraph.push(line.replace(LIST, ""));
		} else {
			this.flush();
		}
	}

	private row(line: string): void {
		const cells = cellsOf(line);
		if (!this.head) {
			this.flush();
			this.head = cells;
		} else if (!cells.every((cell) => /^:?-+:?$/.test(cell))) {
			this.add([rowLine(this.head, cells)]);
		}
	}
}

/** One page's sections, in order. `words` fills tokens such as %season%. */
export function readGuidePage(
	slug: string,
	source: string,
	words: Readonly<Record<string, string>> = {}
): GuideSection[] {
	let filled = source.replace(/\r\n?/g, "\n");
	for (const [token, value] of Object.entries(words)) {
		filled = filled.replaceAll(token, value);
	}
	const [, front = "", text = filled] =
		/^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(filled) ?? [];
	const reader = new SectionReader(
		frontmatter(front, "title") || slug,
		slug === "index" ? "/docs" : `/docs/${slug}`
	);
	reader.add([frontmatter(front, "description")]);

	let tag: string | null = null;
	/** Inside a picture card, up to the tag that closes it. */
	let silent: string | null = null;
	let isCode = false;
	for (const raw of text.split("\n")) {
		const line = raw.trim();
		if (line.startsWith("```")) {
			isCode = !isCode;
			continue;
		}
		if (isCode || /^(import|export)\s/.test(line) || line.startsWith("{/*")) {
			continue;
		}
		if (silent !== null) {
			silent = line.includes(`</${silent}>`) ? null : silent;
			continue;
		}
		// A component can run over several lines, up to the ">" that ends its tag.
		if (tag !== null || /^<[A-Z]/.test(line)) {
			tag = tag === null ? line : `${tag} ${line}`;
			if (!/>$/.test(line)) {
				continue;
			}
			const title = /^<Accordion\s[^>]*title="([^"]+)"/.exec(tag)?.[1];
			if (title) {
				reader.accordion(plain(title));
			} else {
				const picture = SILENT.exec(tag)?.[1];
				if (!picture) {
					reader.add(componentLines(tag));
				} else if (!(tag.endsWith("/>") || tag.includes(`</${picture}>`))) {
					silent = picture;
				}
			}
			tag = null;
			continue;
		}
		if (/^<\/[A-Z]/.test(line)) {
			reader.flush();
			continue;
		}
		const heading = /^#{2,6}\s+(.+)$/.exec(line)?.[1];
		if (heading) {
			reader.heading(plain(heading));
		} else {
			reader.text(line);
		}
	}
	reader.flush();
	return reader.sections.filter((section) => section.lines.length > 0);
}

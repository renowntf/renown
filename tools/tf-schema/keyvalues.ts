// Valve KeyValues, as TF2's item schema (items_game.txt) and its language
// files (tf_english.txt) are written. Keys are lower-cased, since the game
// reads them without case; a block named twice merges into one, and a later
// value wins. (tools/popfile-kv.ts reads popfiles, where repeated keys count.)

export type Node = { [key: string]: string | Node };

function isSpace(c: number): boolean {
	return c === 32 || c === 9 || c === 10 || c === 13;
}

/** With `escapes`, \n and \t in quotes become a newline and a tab, and a
 * backslash keeps the next character as it is (language files). Without,
 * a quoted value runs to the next quote (the item schema). */
export function parseKeyValues(text: string, escapes: boolean): Node {
	const root: Node = {};
	const stack: Node[] = [root];
	let key: string | null = null;
	let i = 0;
	const length = text.length;
	const put = (name: string, value: string | Node) => {
		const top = stack.at(-1) as Node;
		const id = name.toLowerCase();
		const before = top[id];
		if (
			typeof value === "object" &&
			before !== undefined &&
			typeof before === "object"
		) {
			return before;
		}
		top[id] = value;
		return value;
	};
	while (i < length) {
		const c = text.charCodeAt(i);
		// Whitespace and a byte order mark.
		if (isSpace(c) || c === 0xfe_ff) {
			i += 1;
			continue;
		}
		// A comment to the end of the line.
		if (c === 47 && text.charCodeAt(i + 1) === 47) {
			while (i < length && text.charCodeAt(i) !== 10) {
				i += 1;
			}
			continue;
		}
		if (c === 123) {
			// {
			const child = put(key ?? "", {}) as Node;
			stack.push(child);
			key = null;
			i += 1;
			continue;
		}
		if (c === 125) {
			// }
			stack.pop();
			key = null;
			i += 1;
			continue;
		}
		let token: string;
		if (c === 34) {
			let j = i + 1;
			if (escapes) {
				let out = "";
				while (j < length && text.charCodeAt(j) !== 34) {
					if (text.charCodeAt(j) === 92 && j + 1 < length) {
						const next = text[j + 1] as string;
						out += next === "n" ? "\n" : next === "t" ? "\t" : next;
						j += 2;
					} else {
						out += text[j];
						j += 1;
					}
				}
				token = out;
			} else {
				while (j < length && text.charCodeAt(j) !== 34) {
					j += 1;
				}
				token = text.slice(i + 1, j);
			}
			i = j + 1;
		} else if (c === 91) {
			// A platform condition such as [$X360]: ignored.
			while (i < length && text.charCodeAt(i) !== 93) {
				i += 1;
			}
			i += 1;
			continue;
		} else {
			let j = i;
			while (j < length) {
				const d = text.charCodeAt(j);
				if (isSpace(d) || d === 123 || d === 125 || d === 34) {
					break;
				}
				j += 1;
			}
			token = text.slice(i, j);
			i = j;
		}
		if (key === null) {
			key = token;
		} else {
			put(key, token);
			key = null;
		}
	}
	return root;
}

/** The block under a key, if it is one. */
export function child(node: Node | undefined, key: string): Node | undefined {
	const value = node?.[key];
	return typeof value === "object" ? value : undefined;
}

/** The value under a key, if it is one. */
export function text(node: Node | undefined, key: string): string | undefined {
	const value = node?.[key];
	return typeof value === "string" ? value : undefined;
}

/** `over` laid on `base`: blocks merge, values of `over` win. */
export function merge(base: Node, over: Node): Node {
	const out: Node = { ...base };
	for (const [key, value] of Object.entries(over)) {
		const before = out[key];
		out[key] =
			typeof value === "object" && typeof before === "object"
				? merge(before, value)
				: value;
	}
	return out;
}

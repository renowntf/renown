// The rule of the search boxes over missions and items: every word typed is
// somewhere in the names, in any order. Spaces, marks and accents do not
// count, so "coaltown", "mvm_coaltown" and "coal town" find Coal Town.

const ACCENTS = /\p{M}/gu;
const MARKS = /[^\p{L}\p{N}]/gu;
const SPACES = /\s+/;

const plain = (text: string) =>
	text.normalize("NFD").replace(ACCENTS, "").replace(MARKS, "").toLowerCase();

/** Whether the names hold every word typed; nothing typed fits them all. */
export function findsWords(typed: string, names: readonly string[]): boolean {
	const text = names.map(plain).join(" ");
	return typed.split(SPACES).every((word) => text.includes(plain(word)));
}

/**
 * The rule of the search boxes over players: as above, and as typed. Players
 * have names made of marks alone, which the rule above does not look at.
 */
export function findsPlayer(typed: string, name: string): boolean {
	const asTyped = typed.trim().toLowerCase();
	return (
		name.toLowerCase().includes(asTyped) ||
		(plain(typed) !== "" && findsWords(typed, [name]))
	);
}

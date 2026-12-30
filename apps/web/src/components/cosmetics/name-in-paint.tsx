// A name in a two-colour paint, such as Smissmas Spirit: the first half in the
// paint's first colour, the second half in its second. The element around it
// has the first colour, as for every paint. A one-colour paint, Team Spirit
// and a name with no paint are the plain name. The game server cuts the name
// the same way (cosmetics.inc, RenownNameHalf).

import { type CardLook, secondPaintOf } from "./types";

/** The characters of a name as they are read: an accent or a joined emoji
 * stays with its letter. */
function charactersOf(name: string): string[] {
	return typeof Intl.Segmenter === "function"
		? Array.from(new Intl.Segmenter().segment(name), (part) => part.segment)
		: Array.from(name);
}

/** A name in two halves of whole characters, the odd one on the left. */
export function nameHalves(name: string): [first: string, second: string] {
	const characters = charactersOf(name);
	const half = Math.ceil(characters.length / 2);
	return [characters.slice(0, half).join(""), characters.slice(half).join("")];
}

export function NameInPaint({
	look,
	name,
}: {
	look: CardLook | undefined;
	name: string;
}) {
	const color = look && secondPaintOf(look);
	if (!color) {
		return name;
	}
	const [first, second] = nameHalves(name);
	return (
		<>
			{first}
			{second ? <span style={{ color }}>{second}</span> : null}
		</>
	);
}

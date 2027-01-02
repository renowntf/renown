// A finished map of a few bytes, for the tests of the files that read one.

/** A finished map with only the parts a test gives it, by their row. */
export function mapWith(
	parts: Record<number, Buffer>,
	unpacked: Record<number, number> = {}
): Buffer {
	const header = Buffer.alloc(8 + 64 * 16 + 4);
	header.write("VBSP", "latin1");
	header.writeInt32LE(20, 4);
	const bodies: Buffer[] = [];
	let at = header.length;
	for (const [row, body] of Object.entries(parts)) {
		const from = 8 + Number(row) * 16;
		header.writeInt32LE(at, from);
		header.writeInt32LE(body.length, from + 4);
		header.writeInt32LE(1, from + 8);
		header.writeInt32LE(unpacked[Number(row)] ?? 0, from + 12);
		bodies.push(body);
		at += body.length;
	}
	return Buffer.concat([header, ...bodies]);
}

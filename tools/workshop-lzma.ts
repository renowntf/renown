// A small LZMA decoder. TF2 maps from the Workshop are packed with LZMA, so
// the missions inside them cannot be read with zlib. It follows the reference
// decoder of the LZMA specification and reads one stream of a known size.

const PROB_INIT = 1024;
const TOP = 0x1_00_00_00;
const STATES = 12;
const POS_STATES_MAX = 16;
const END_POS_MODEL = 14;
const MATCH_MIN_LENGTH = 2;
const END_MARKER = 0xff_ff_ff_ff;

function probs(count: number): Uint16Array {
	return new Uint16Array(count).fill(PROB_INIT);
}

class RangeDecoder {
	private code = 0;
	private position: number;
	private range = 0xff_ff_ff_ff;
	private readonly input: Uint8Array;

	constructor(input: Uint8Array) {
		this.input = input;
		this.position = 1;
		for (let index = 0; index < 4; index++) {
			this.code = ((this.code << 8) | this.next()) >>> 0;
		}
		if (input[0] !== 0 || this.code === this.range) {
			throw new Error("damaged LZMA stream");
		}
	}

	private next(): number {
		if (this.position >= this.input.length) {
			throw new Error("LZMA stream ends early");
		}
		return this.input[this.position++] ?? 0;
	}

	private normalize(): void {
		if (this.range < TOP) {
			this.range = (this.range << 8) >>> 0;
			this.code = ((this.code << 8) | this.next()) >>> 0;
		}
	}

	bit(table: Uint16Array, index: number): number {
		const value = table[index] ?? PROB_INIT;
		const bound = (this.range >>> 11) * value;
		let symbol = 0;
		if (this.code < bound) {
			table[index] = value + ((2048 - value) >> 5);
			this.range = bound;
		} else {
			table[index] = value - (value >> 5);
			this.code -= bound;
			this.range -= bound;
			symbol = 1;
		}
		this.normalize();
		return symbol;
	}

	direct(count: number): number {
		let result = 0;
		for (let left = count; left > 0; left--) {
			this.range >>>= 1;
			this.code = (this.code - this.range) >>> 0;
			const borrow = 0 - (this.code >>> 31);
			this.code = (this.code + (this.range & borrow)) >>> 0;
			this.normalize();
			result = ((result << 1) + borrow + 1) >>> 0;
		}
		return result;
	}

	tree(table: Uint16Array, offset: number, bits: number): number {
		let node = 1;
		for (let index = 0; index < bits; index++) {
			node = (node << 1) + this.bit(table, offset + node);
		}
		return node - (1 << bits);
	}

	reverseTree(table: Uint16Array, offset: number, bits: number): number {
		let node = 1;
		let symbol = 0;
		for (let index = 0; index < bits; index++) {
			const bit = this.bit(table, offset + node);
			node = (node << 1) + bit;
			symbol |= bit << index;
		}
		return symbol;
	}
}

class LengthDecoder {
	private readonly choice = probs(2);
	private readonly high = probs(256);
	private readonly low = probs(POS_STATES_MAX << 3);
	private readonly mid = probs(POS_STATES_MAX << 3);

	decode(range: RangeDecoder, posState: number): number {
		if (range.bit(this.choice, 0) === 0) {
			return range.tree(this.low, posState << 3, 3);
		}
		if (range.bit(this.choice, 1) === 0) {
			return 8 + range.tree(this.mid, posState << 3, 3);
		}
		return 16 + range.tree(this.high, 0, 8);
	}
}

/**
 * Decodes one LZMA stream. `properties` are the five property bytes that
 * precede it and `size` is the exact size of the output.
 */
export function lzmaDecode(
	input: Uint8Array,
	properties: Uint8Array,
	size: number
): Buffer {
	let packed = properties[0] ?? 0;
	if (properties.length < 5 || packed >= 9 * 5 * 5) {
		throw new Error("bad LZMA properties");
	}
	const lc = packed % 9;
	packed = Math.floor(packed / 9);
	const lp = packed % 5;
	const pb = Math.floor(packed / 5);

	const out = Buffer.alloc(size);
	if (size === 0) {
		return out;
	}
	const range = new RangeDecoder(input);
	const literals = probs(0x3_00 << (lc + lp));
	const isMatch = probs(STATES << 4);
	const isRep = probs(STATES);
	const isRepG0 = probs(STATES);
	const isRepG1 = probs(STATES);
	const isRepG2 = probs(STATES);
	const isRep0Long = probs(STATES << 4);
	const posSlots = probs(4 << 6);
	const posDecoders = probs(1 + 128 - END_POS_MODEL);
	const align = probs(16);
	const lengths = new LengthDecoder();
	const repLengths = new LengthDecoder();

	let state = 0;
	let rep0 = 0;
	let rep1 = 0;
	let rep2 = 0;
	let rep3 = 0;
	let at = 0;

	while (at < size) {
		const posState = at & ((1 << pb) - 1);
		if (range.bit(isMatch, (state << 4) + posState) === 0) {
			const previous = at > 0 ? (out[at - 1] ?? 0) : 0;
			const base =
				0x3_00 * (((at & ((1 << lp) - 1)) << lc) + (previous >> (8 - lc)));
			let symbol = 1;
			if (state >= 7) {
				let matchByte = out[at - rep0 - 1] ?? 0;
				while (symbol < 0x1_00) {
					const matchBit = (matchByte >> 7) & 1;
					matchByte <<= 1;
					const bit = range.bit(
						literals,
						base + ((1 + matchBit) << 8) + symbol
					);
					symbol = (symbol << 1) | bit;
					if (matchBit !== bit) {
						break;
					}
				}
			}
			while (symbol < 0x1_00) {
				symbol = (symbol << 1) | range.bit(literals, base + symbol);
			}
			out[at++] = symbol & 0xff;
			if (state < 4) {
				state = 0;
			} else {
				state -= state < 10 ? 3 : 6;
			}
			continue;
		}

		let length: number;
		if (range.bit(isRep, state) === 0) {
			rep3 = rep2;
			rep2 = rep1;
			rep1 = rep0;
			length = lengths.decode(range, posState);
			state = state < 7 ? 7 : 10;
			const slot = range.tree(posSlots, Math.min(length, 3) << 6, 6);
			if (slot < 4) {
				rep0 = slot;
			} else {
				const directBits = (slot >> 1) - 1;
				let distance = ((2 | (slot & 1)) << directBits) >>> 0;
				if (slot < END_POS_MODEL) {
					distance += range.reverseTree(
						posDecoders,
						distance - slot,
						directBits
					);
				} else {
					distance += (range.direct(directBits - 4) << 4) >>> 0;
					distance += range.reverseTree(align, 0, 4);
				}
				rep0 = distance >>> 0;
			}
			if (rep0 === END_MARKER) {
				break;
			}
		} else {
			if (at === 0) {
				throw new Error("damaged LZMA stream");
			}
			if (range.bit(isRepG0, state) === 0) {
				if (range.bit(isRep0Long, (state << 4) + posState) === 0) {
					state = state < 7 ? 9 : 11;
					out[at] = out[at - rep0 - 1] ?? 0;
					at++;
					continue;
				}
			} else {
				let distance: number;
				if (range.bit(isRepG1, state) === 0) {
					distance = rep1;
				} else {
					if (range.bit(isRepG2, state) === 0) {
						distance = rep2;
					} else {
						distance = rep3;
						rep3 = rep2;
					}
					rep2 = rep1;
				}
				rep1 = rep0;
				rep0 = distance;
			}
			length = repLengths.decode(range, posState);
			state = state < 7 ? 8 : 11;
		}

		length += MATCH_MIN_LENGTH;
		if (rep0 >= at || at + length > size) {
			throw new Error("damaged LZMA stream");
		}
		for (let index = 0; index < length; index++) {
			out[at] = out[at - rep0 - 1] ?? 0;
			at++;
		}
	}
	if (at !== size) {
		throw new Error("LZMA stream is shorter than its stated size");
	}
	return out;
}

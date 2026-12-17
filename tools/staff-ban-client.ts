// A player's knock on a TF2 server's door, for tools/staff-ban-check.ts: the
// Source engine's connection handshake over UDP (challenge, connect, then the
// first net channel message), as far as the server asking its plugins whether
// this player may join. It loads nothing
// and plays nothing. For a test server with sv_lan 1 only: it has no Steam
// account, and no other server takes it.

import { createSocket, type Socket } from "node:dgram";

const PROTOCOL_VERSION = 24;
const PROTOCOL_STEAM = 3;
const HEADER = Buffer.from([0xff, 0xff, 0xff, 0xff]);

function int32(value: number): Buffer {
	const data = Buffer.alloc(4);
	data.writeInt32LE((Math.trunc(value) % 2 ** 32) | 0);
	return data;
}

const text = (value: string) => Buffer.from(`${value}\0`, "utf8");

// The net channel's message ids are 6 bits wide; net_SignonState is 6, and
// signon state 2 says "connected". The server asks its plugins only then.
const MESSAGE_BITS = 6;
const SIGNON_STATE = 6;
const SIGNON_CONNECTED = 2;
const PAYLOAD_BYTES = 16;

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
	let value = index;
	for (let bit = 0; bit < 8; bit++) {
		value = value & 1 ? 0xed_b8_83_20 ^ (value >>> 1) : value >>> 1;
	}
	return value >>> 0;
});

function crc32(data: Buffer): number {
	let crc = 0xff_ff_ff_ff;
	for (const byte of data) {
		crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
	}
	return (crc ^ 0xff_ff_ff_ff) >>> 0;
}

/** Bits written low bit first, as the engine's bit buffers do. */
function bits(fields: [value: number, width: number][], bytes: number): Buffer {
	const data = Buffer.alloc(bytes);
	let at = 0;
	for (const [value, width] of fields) {
		for (let bit = 0; bit < width; bit++, at++) {
			if ((value >>> bit) & 1) {
				data[at >> 3] = (data[at >> 3] ?? 0) | (1 << (at & 7));
			}
		}
	}
	return data;
}

/**
 * A net channel packet saying the player is connected: sequence, ack, no
 * flags, the checksum, the reliable state, then the message. The zero bytes
 * after it read as empty messages.
 */
export function signonPacket(sequence: number): Buffer {
	const body = Buffer.concat([
		Buffer.from([0]),
		bits(
			[
				[SIGNON_STATE, MESSAGE_BITS],
				[SIGNON_CONNECTED, 8],
				[-1, 32],
			],
			PAYLOAD_BYTES
		),
	]);
	const crc = crc32(body);
	const checksum = Buffer.alloc(2);
	checksum.writeUInt16LE((crc & 0xff_ff) ^ (crc >>> 16));
	return Buffer.concat([
		int32(sequence),
		int32(0),
		Buffer.from([0]),
		checksum,
		body,
	]);
}

export interface Knock {
	/** Closes the socket; the server times the player out. */
	close(): void;
	/** Every answer the server sent, newest last. */
	packets: Buffer[];
	/** The server's words when it refused in the handshake. */
	refused: string | null;
	/** The server took the connection. */
	taken: boolean;
}

/** Asks to join from `address`, and resolves once the server answered. */
export function knock(
	address: string,
	port: number,
	version: string,
	timeoutMs = 8000
): Promise<Knock> {
	const socket: Socket = createSocket("udp4");
	const mine = Math.floor(Math.random() * 0x7f_ff_ff_ff);
	const result: Knock = {
		close: () => socket.close(),
		packets: [],
		refused: null,
		taken: false,
	};
	return new Promise((done, fail) => {
		const ask = () =>
			socket.send(
				Buffer.concat([
					HEADER,
					Buffer.from("q"),
					int32(mine),
					text("0000000000"),
				]),
				port,
				address
			);
		const again = setInterval(ask, 2000);
		const finish = () => {
			clearInterval(again);
			clearTimeout(timer);
			done(result);
		};
		const timer = setTimeout(finish, timeoutMs);
		socket.on("error", fail);
		socket.on("message", (data) => {
			result.packets.push(data);
			if (data.readInt32LE(0) !== -1) {
				return;
			}
			const kind = String.fromCharCode(data[4] ?? 0);
			if (kind === "A") {
				clearInterval(again);
				// Magic version, the server's challenge, ours, the way to sign in.
				const challenge = data.readInt32LE(9);
				const auth = data.readInt32LE(17);
				const ticket = Buffer.alloc(32, 1);
				socket.send(
					Buffer.concat([
						HEADER,
						Buffer.from("k"),
						int32(PROTOCOL_VERSION),
						int32(auth),
						int32(challenge),
						int32(mine),
						text("Example player"),
						text(""),
						text(version),
						auth === PROTOCOL_STEAM
							? Buffer.concat([Buffer.from([ticket.length, 0]), ticket])
							: text("0123456789abcdef0123456789abcdef"),
					]),
					port,
					address
				);
			} else if (kind === "B" && !result.taken) {
				result.taken = true;
				// Once: a second would connect the player again. Then the server has
				// time to ask.
				socket.send(signonPacket(1), port, address);
				setTimeout(finish, 500);
			} else if (kind === "9") {
				result.refused = data.toString("utf8", 9, data.length - 1);
				finish();
			}
		});
		socket.bind(0, address, ask);
	});
}

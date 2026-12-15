import { randomUUID } from "node:crypto";

import { Binary, type Db } from "mongodb";

import type { TicketFileRef } from "./ticket-model";

// A ticket's attachments: screenshots and text logs only, kept in MongoDB
// beside the ticket. The type is read from the file's own bytes, never from
// the name or the type the sender claims, and only staff and the ticket's
// player may download one (routes/tickets.ts).

export const TICKET_FILES = "renown_ticket_files";

export const FILE_LIMITS = {
	/** Files on one message. */
	count: 3,
	imageBytes: 4 * 1024 * 1024,
	logBytes: 1024 * 1024,
} as const;

/** What the site's file picker offers. */
export const FILE_ACCEPT =
	"image/png,image/jpeg,image/webp,image/gif,.txt,.log,text/plain";

export interface StoredTicketFile {
	_id: string;
	at: Date;
	data: Binary | Uint8Array;
	name: string;
	size: number;
	ticket: number;
	type: string;
}

/** One file as it arrived, before it is checked. */
export interface IncomingFile {
	bytes: Uint8Array;
	name: string;
}

export type FileCheck =
	| { ok: true; name: string; type: string }
	| { ok: false; error: string };

function startsWith(bytes: Uint8Array, signature: readonly number[], at = 0) {
	return signature.every((byte, index) => bytes[at + index] === byte);
}

/** The image type the bytes are, or null. */
export function imageTypeOf(bytes: Uint8Array): string | null {
	if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
		return "image/png";
	}
	if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
		return "image/jpeg";
	}
	if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) {
		return "image/gif";
	}
	if (
		startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
		startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
	) {
		return "image/webp";
	}
	return null;
}

/** True for UTF-8 text with no NUL bytes: a log, not a renamed binary. */
export function isText(bytes: Uint8Array): boolean {
	if (bytes.includes(0)) {
		return false;
	}
	try {
		new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		return true;
	} catch {
		return false;
	}
}

const EXTENSIONS: Record<string, string> = {
	"image/gif": "gif",
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/webp": "webp",
	"text/plain": "txt",
};

/** A safe file name: letters, digits, dot, dash, underscore, its real type's extension. */
export function safeName(name: string, type: string): string {
	const base =
		name
			.replace(/\.[^.]*$/, "")
			.replace(/[^A-Za-z0-9._-]+/g, "-")
			.replace(/^[-.]+|[-.]+$/g, "")
			.slice(0, 60) || "file";
	const logLike = type === "text/plain" && /\.log$/i.test(name);
	return `${base}.${logLike ? "log" : (EXTENSIONS[type] ?? "bin")}`;
}

/** Checks one file against the type and size rules. */
export function checkFile(file: IncomingFile): FileCheck {
	if (file.bytes.length === 0) {
		return { error: `${file.name || "A file"} is empty.`, ok: false };
	}
	const image = imageTypeOf(file.bytes);
	if (image) {
		return file.bytes.length > FILE_LIMITS.imageBytes
			? { error: "A screenshot can be at most 4 MB.", ok: false }
			: { name: safeName(file.name, image), ok: true, type: image };
	}
	if (/\.(txt|log)$/i.test(file.name) && isText(file.bytes)) {
		return file.bytes.length > FILE_LIMITS.logBytes
			? { error: "A log can be at most 1 MB.", ok: false }
			: { name: safeName(file.name, "text/plain"), ok: true, type: "text/plain" };
	}
	return {
		error: "Attach screenshots (PNG, JPG, WebP, GIF) or text logs (.txt, .log) only.",
		ok: false,
	};
}

/** Checks a message's files: all pass, or the first problem. */
export function checkFiles(
	files: readonly IncomingFile[]
): { ok: true; files: (IncomingFile & { type: string })[] } | { ok: false; error: string } {
	if (files.length > FILE_LIMITS.count) {
		return { error: `Attach at most ${FILE_LIMITS.count} files.`, ok: false };
	}
	const checked: (IncomingFile & { type: string })[] = [];
	for (const file of files) {
		const result = checkFile(file);
		if (!result.ok) {
			return result;
		}
		checked.push({ bytes: file.bytes, name: result.name, type: result.type });
	}
	return { files: checked, ok: true };
}

/** Stores checked files for a ticket and answers their references. */
export async function saveTicketFiles(
	db: Db,
	ticket: number,
	files: readonly (IncomingFile & { type: string })[],
	now: Date
): Promise<TicketFileRef[]> {
	const refs: TicketFileRef[] = [];
	for (const file of files) {
		const id = randomUUID();
		await db.collection<StoredTicketFile>(TICKET_FILES).insertOne({
			_id: id,
			at: now,
			data: new Binary(file.bytes),
			name: file.name,
			size: file.bytes.length,
			ticket,
			type: file.type,
		});
		refs.push({ id, name: file.name, size: file.bytes.length, type: file.type });
	}
	return refs;
}

export async function readTicketFile(
	db: Db,
	ticket: number,
	fileId: string
): Promise<{ bytes: Uint8Array; name: string; type: string } | null> {
	const file = await db
		.collection<StoredTicketFile>(TICKET_FILES)
		.findOne({ _id: fileId, ticket });
	if (!file) {
		return null;
	}
	const bytes =
		file.data instanceof Binary ? file.data.buffer : new Uint8Array(file.data);
	return { bytes, name: file.name, type: file.type };
}

/** Files posted in a multipart form under `field`, as bytes. */
export async function filesOfForm(
	// Structural: Bun's and undici's FormData types differ but both fit.
	form: { getAll(name: string): unknown[] },
	field = "files"
): Promise<IncomingFile[]> {
	const out: IncomingFile[] = [];
	for (const entry of form.getAll(field) as (string | File)[]) {
		if (typeof entry !== "string" && entry.size > 0) {
			out.push({
				bytes: new Uint8Array(await entry.arrayBuffer()),
				name: entry.name,
			});
		}
	}
	return out;
}

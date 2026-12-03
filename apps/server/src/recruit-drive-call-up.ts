import type { Db } from "mongodb";
import type { StoredEnlistment } from "./enlistment";
import { isDuplicateKey } from "./lib/mongo-once";
import { ENLISTMENTS } from "./recruit-drive-model";

/** A call-up code: letters and digits, the shape the site accepts. */
export const CALL_UP_CODE = /^[A-Za-z0-9-]{3,32}$/;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Tries at an unused code before giving up for this request. */
const CODE_TRIES = 6;
/** The longest name part of a call-up handle, before any "-2". */
const HANDLE_BASE_MAX = 24;
/** Handles nobody gets, so a link cannot pass for Renown's own. */
const RESERVED_HANDLES = new Set([
	"admin",
	"administrator",
	"help",
	"mann-co",
	"mannco",
	"mod",
	"moderator",
	"official",
	"renown",
	"staff",
	"support",
	"team",
	"valve",
]);

function randomCode(): string {
	const bytes = new Uint8Array(8);
	crypto.getRandomValues(bytes);
	let code = "";
	for (const byte of bytes) {
		code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
	}
	return code;
}

/**
 * The name part of a call-up handle: the merc's name in plain lower-case
 * letters and digits, other characters as one dash ("Jia Wei" -> "jia-wei",
 * "Über Medic!" -> "uber-medic"). Null when too little of the name is left.
 */
export function callUpHandleBase(name: string): string | null {
	const base = name
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, HANDLE_BASE_MAX)
		.replace(/-+$/g, "");
	return base.length >= 3 && !RESERVED_HANDLES.has(base) ? base : null;
}

/** Handles to try for a name: the name, then name-2 to name-9, then two
 *  with random digits. */
function handleCandidates(base: string): string[] {
	const tries = [base];
	for (let number = 2; number <= 9; number++) {
		tries.push(`${base}-${number}`);
	}
	for (let attempt = 0; attempt < 2; attempt++) {
		const digits = new Uint16Array(1);
		crypto.getRandomValues(digits);
		tries.push(`${base}-${1000 + ((digits[0] ?? 0) % 9000)}`);
	}
	return tries;
}

/** Whether a handle or code is free: no merc has it as either. */
async function callUpNameFree(db: Db, name: string): Promise<boolean> {
	const enlistments = db.collection<StoredEnlistment>(ENLISTMENTS);
	const [byHandle, byCode] = await Promise.all([
		enlistments.findOne({ callUpHandle: name.toLowerCase() }),
		enlistments.findOne({ callUpCode: name.toUpperCase() }),
	]);
	return !(byHandle || byCode);
}

/**
 * The merc's named call-up handle, made from their name the first time it is
 * needed and kept after that. Null when the name gives none; the random code
 * is the link then.
 */
export async function ensureCallUpHandle(
	db: Db,
	enlistment: StoredEnlistment
): Promise<string | null> {
	if (enlistment.callUpHandle) {
		return enlistment.callUpHandle;
	}
	const base = callUpHandleBase(enlistment.name);
	if (!base) {
		return null;
	}
	const enlistments = db.collection<StoredEnlistment>(ENLISTMENTS);
	for (const handle of handleCandidates(base)) {
		if (!(await callUpNameFree(db, handle))) {
			continue;
		}
		try {
			// Only set when still missing: two requests at once keep one handle.
			await enlistments.updateOne(
				{ _id: enlistment._id, callUpHandle: { $in: [null] } },
				{ $set: { callUpHandle: handle } }
			);
		} catch (error) {
			if (isDuplicateKey(error)) {
				continue;
			}
			throw error;
		}
		const stored = await enlistments.findOne({ _id: enlistment._id });
		if (stored?.callUpHandle) {
			return stored.callUpHandle;
		}
	}
	return null;
}

/** What goes in the merc's call-up link: their handle, else their code. */
export async function callUpLinkName(
	db: Db,
	enlistment: StoredEnlistment
): Promise<string> {
	return (
		(await ensureCallUpHandle(db, enlistment)) ??
		(await ensureCallUpCode(db, enlistment))
	);
}

/**
 * The merc's call-up code, made the first time it is needed. Codes are random,
 * so a recruit number cannot be guessed into a code. Links made before named
 * handles keep working through it.
 */
export async function ensureCallUpCode(
	db: Db,
	enlistment: StoredEnlistment
): Promise<string> {
	if (enlistment.callUpCode) {
		return enlistment.callUpCode;
	}
	const enlistments = db.collection<StoredEnlistment>(ENLISTMENTS);
	for (let attempt = 0; attempt < CODE_TRIES; attempt++) {
		const code = randomCode();
		if (!(await callUpNameFree(db, code))) {
			continue;
		}
		try {
			// Only set when still missing: two requests at once keep one code.
			await enlistments.updateOne(
				{ _id: enlistment._id, callUpCode: { $in: [null] } },
				{ $set: { callUpCode: code } }
			);
		} catch (error) {
			if (isDuplicateKey(error)) {
				continue;
			}
			throw error;
		}
		const stored = await enlistments.findOne({ _id: enlistment._id });
		if (stored?.callUpCode) {
			return stored.callUpCode;
		}
	}
	throw new Error("Could not make a call-up code");
}

/** The account a call-up handle or code belongs to, or null. Handles are
 * read in any case, as people retype links. */
export async function findCallUpOwner(
	db: Db,
	code: string
): Promise<string | null> {
	if (!CALL_UP_CODE.test(code)) {
		return null;
	}
	const enlistments = db.collection<StoredEnlistment>(ENLISTMENTS);
	const owner =
		(await enlistments.findOne({ callUpHandle: code.toLowerCase() })) ??
		(await enlistments.findOne({ callUpCode: code.toUpperCase() }));
	return owner?._id ?? null;
}

/** Who a call-up link is from, for its public link preview: the name they
 *  enlisted under and their recruit number. Never the email, region or
 *  account. Null for a name or code nobody has. */
export async function readCallUpSender(
	db: Db,
	code: string
): Promise<{ name: string; number: number } | null> {
	const owner = await findCallUpOwner(db, code);
	if (!owner) {
		return null;
	}
	const enlistment = await db
		.collection<StoredEnlistment>(ENLISTMENTS)
		.findOne({ _id: owner });
	if (!enlistment) {
		return null;
	}
	return {
		name: enlistment.name.trim().slice(0, 64),
		number: enlistment.number,
	};
}

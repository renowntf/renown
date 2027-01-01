import { randomBytes } from "node:crypto";

import type { DiscordData, ReportFile } from "discord/data";
import type { Db } from "mongodb";

import {
	checkFiles,
	FILE_LIMITS,
	type IncomingFile,
} from "../tickets/ticket-files";
import { line } from "../tickets/ticket-model";
import {
	attachToReport,
	createTicket,
	TICKET_DRAFTS,
} from "../tickets/ticket-store";
import { createLimiter } from "../trace/trace-limits";

// /report's side of the bot's data port. The command keeps the caller's
// files (Discord's signed CDN addresses, not the bytes) until they send the
// form; the sent form opens a ticket at once, so the answer goes out inside
// Discord's 3 seconds, and the files are fetched from Discord's CDN after,
// checked like the site's uploads, and put on the ticket's first message. A
// file that cannot be kept is named there, so staff know to ask for it.

/** As long as a form may stay open: an interaction's 15 minutes. */
export const DRAFT_MS = 15 * 60_000;
const FETCH_MS = 10_000;
const CDN_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
const TOO_MANY = "You have sent a lot of reports. Try again in a few minutes.";

interface StoredDraft {
	_id: string;
	expiresAt: Date;
	files: ReportFile[];
	owner: string;
}

export interface ReportPortSource {
	now: () => number;
	run: <A>(query: (db: Db) => Promise<A>) => Promise<A>;
	/** Fetches a file; tests pass a fake. */
	fetchFile?: typeof fetch;
}

const reportLimiter = createLimiter(5, 10 * 60_000);

export function clearReportLimiter(): void {
	reportLimiter.clear();
}

/** One file from Discord's CDN, at most its size limit; null on any failure. */
export async function fetchReportFile(
	file: ReportFile,
	fetchFile: typeof fetch = fetch
): Promise<IncomingFile | null> {
	let url: URL;
	try {
		url = new URL(file.url);
	} catch {
		return null;
	}
	if (url.protocol !== "https:" || !CDN_HOSTS.has(url.hostname)) {
		return null;
	}
	const max = file.contentType.startsWith("image/")
		? FILE_LIMITS.imageBytes
		: FILE_LIMITS.logBytes;
	try {
		const response = await fetchFile(url, {
			redirect: "error",
			signal: AbortSignal.timeout(FETCH_MS),
		});
		const length = Number(response.headers.get("content-length") ?? 0);
		if (!response.ok || length > max) {
			return null;
		}
		const bytes = new Uint8Array(await response.arrayBuffer());
		return bytes.byteLength > 0 && bytes.byteLength <= max
			? { bytes, name: file.name }
			: null;
	} catch {
		return null;
	}
}

/**
 * Fetches a report's files and puts the ones that pass on the ticket. The
 * others are named on it, with the reason.
 */
export async function attachReportFiles(
	source: ReportPortSource,
	number: number,
	files: readonly ReportFile[]
): Promise<number> {
	const fetched = await Promise.all(
		files.map((file) => fetchReportFile(file, source.fetchFile))
	);
	const missing: string[] = [];
	const passed = fetched.flatMap((file, index) => {
		const checked = file ? checkFiles([file]) : null;
		if (checked?.ok) {
			return checked.files;
		}
		const name = line(files[index]?.name) ?? "a file";
		const reason = checked?.error ?? "It could not be read from Discord.";
		missing.push(`Not attached: ${name}. ${reason}`);
		return [];
	});
	await source.run((db) =>
		attachToReport(db, number, passed, source.now(), missing)
	);
	return passed.length;
}

export function reportPort(
	source: ReportPortSource,
	/** Waits on the file fetch; tests pass one to see it finish. */
	onFiles: (done: Promise<number>) => void = () => undefined
): Pick<DiscordData, "openTicket" | "saveReportDraft" | "takeReportDraft"> {
	const drafts = (db: Db) => db.collection<StoredDraft>(TICKET_DRAFTS);
	return {
		async openTicket(input) {
			const now = source.now();
			if (!reportLimiter.allow(input.discordUserId, now)) {
				return { error: TOO_MANY, ok: false };
			}
			const ticket = await source.run((db) =>
				createTicket(
					db,
					{
						discordUserId: input.discordUserId,
						map: input.map,
						reporterName: input.reporterName,
						server: input.server,
						source: "discord",
						steamId: input.steamId,
						text: input.text,
						when: input.when,
					},
					[],
					now
				)
			);
			if (input.files.length > 0) {
				const files = input.files.slice(0, FILE_LIMITS.count);
				onFiles(attachReportFiles(source, ticket._id, files).catch(() => 0));
			}
			return {
				map: ticket.map,
				number: ticket._id,
				ok: true,
				placeFrom: ticket.placeFrom,
				server: ticket.server,
			};
		},
		async saveReportDraft(discordUserId, files) {
			const key = randomBytes(18).toString("base64url");
			await source.run((db) =>
				drafts(db).insertOne({
					_id: key,
					expiresAt: new Date(source.now() + DRAFT_MS),
					files: files.slice(0, FILE_LIMITS.count),
					owner: discordUserId,
				})
			);
			return key;
		},
		takeReportDraft(discordUserId, key) {
			return source.run(async (db) => {
				const draft = await drafts(db).findOne({ _id: key });
				if (
					!draft ||
					draft.owner !== discordUserId ||
					draft.expiresAt.getTime() <= source.now()
				) {
					return null;
				}
				const { deletedCount } = await drafts(db).deleteOne({
					_id: key,
					owner: discordUserId,
				});
				return deletedCount === 1 ? draft.files : null;
			});
		},
	};
}

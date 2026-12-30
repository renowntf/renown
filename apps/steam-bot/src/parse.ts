// What a player's Steam message asks for, and the short guided report: a
// player who sends "report" alone is asked what happened, then where, and
// the ticket opens. Pure functions: bot.ts does the talking.

export const TEXT_MIN = 3;
export const TEXT_MAX = 2000;
export const SHORT_MAX = 80;
/** A guided report waits this long for the next answer. */
export const DRAFT_MS = 10 * 60_000;
/** A report that did not arrive is kept this long for the next try. */
export const KEPT_MS = 60 * 60_000;

const MAP_NAME = /^(mvm|cp|koth|pl|plr|ctf|pd|arena|tr|sd|rd|pass|tc|vsh|zi)_[\w-]+$/i;
const TICKET = /^#?(\d{4,9})$/;

export type Command =
	| { kind: "help" }
	| { kind: "report"; text: string | null }
	| { kind: "tickets" }
	| { kind: "reply"; number: number; text: string }
	| { kind: "replyUsage" }
	| { kind: "cancel" };

/** Collapses spaces and drops control characters. */
export function clean(input: string): string {
	return [...input]
		.filter((char) => {
			const code = char.charCodeAt(0);
			return code === 10 || code >= 32;
		})
		.join("")
		.replace(/[ \t]+/g, " ")
		.trim();
}

export function parseCommand(input: string): Command {
	const text = clean(input);
	const [first = "", ...rest] = text.split(/\s+/);
	const word = first.toLowerCase().replace(/^[!/]/, "");
	const after = text.slice(first.length).trim();
	switch (word) {
		case "report":
		case "bug":
			return { kind: "report", text: after || null };
		case "tickets":
		case "status":
			return { kind: "tickets" };
		case "cancel":
		case "stop":
			return { kind: "cancel" };
		case "reply": {
			const match = TICKET.exec(rest[0] ?? "");
			const body = text.slice(first.length).trim().slice((rest[0] ?? "").length).trim();
			return match && body.length >= 1
				? { kind: "reply", number: Number(match[1]), text: body }
				: { kind: "replyUsage" };
		}
		default:
			return { kind: "help" };
	}
}

export interface Place {
	map: string | null;
	server: string | null;
}

/** "Singapore Missions, mvm_decoy" or "skip": the server and map a player named. */
export function parsePlace(input: string): Place {
	const text = clean(input);
	if (!text || /^(skip|no|none|-)$/i.test(text)) {
		return { map: null, server: null };
	}
	let map: string | null = null;
	const others: string[] = [];
	for (const part of text.split(/,|\s+on\s+/i)) {
		const piece = part.trim();
		const word = piece.split(/\s+/).find((token) => MAP_NAME.test(token));
		if (!map && word) {
			map = word.toLowerCase();
			const left = piece.replace(word, "").trim();
			if (left) {
				others.push(left);
			}
		} else if (piece) {
			others.push(piece);
		}
	}
	const server = others.join(", ").slice(0, SHORT_MAX) || null;
	return { map: map?.slice(0, SHORT_MAX) ?? null, server };
}

export type Draft =
	| { at: number; step: "text" }
	| { at: number; step: "place"; text: string }
	/** Complete, but Renown did not say that it has it. */
	| { at: number; place: Place; step: "send"; text: string };

export type Outcome =
	| { kind: "say"; text: string; draft: Draft | null }
	| { kind: "open"; text: string; place: Place }
	| { kind: "tickets" }
	| { kind: "reply"; number: number; text: string };

export const HELP = [
	"This is the Renown support bot. You can send:",
	"report <what happened>  opens a ticket (or just \"report\" and I will ask)",
	"tickets  your tickets and their status",
	"reply <number> <text>  adds to one of your tickets",
	"Staff answers come back here in this chat.",
].join("\n");

export const ASK_TEXT =
	"What happened? Tell staff what you did, what you expected and what you saw. (\"cancel\" stops.)";
export const ASK_PLACE =
	"Which server and map? Such as \"Singapore Missions, mvm_decoy\". Send \"skip\" to use your last match.";
export const TOO_SHORT = "Write a few words about what went wrong.";
export const CANCELLED = "OK, no report sent.";
export const DROPPED = "OK, I will not send that report again.";
export const KEPT =
	"I kept your report. Send \"report\" to send it again, or \"cancel\" to drop it.";
export const REPLY_USAGE = "Send it like this: reply 1042 your message";

/** The next step of a chat: the player's message, given the report in progress. */
export function converse(
	draft: Draft | null,
	input: string,
	now: number
): Outcome {
	const keep = draft?.step === "send" ? KEPT_MS : DRAFT_MS;
	const live = draft && now - draft.at < keep ? draft : null;
	const command = parseCommand(input);
	if (live?.step === "send") {
		if (command.kind === "cancel") {
			return { draft: null, kind: "say", text: DROPPED };
		}
		if (command.kind === "report" && !command.text) {
			return { kind: "open", place: live.place, text: live.text };
		}
		if (command.kind === "help") {
			return { draft: live, kind: "say", text: `${KEPT}\n\n${HELP}` };
		}
	}
	if (command.kind === "cancel") {
		return { draft: null, kind: "say", text: live ? CANCELLED : HELP };
	}
	if (live && live.step !== "send" && command.kind === "help") {
		// In a guided report, a message that is not a command is the answer.
		const text = clean(input).slice(0, TEXT_MAX);
		if (live.step === "text") {
			return text.length < TEXT_MIN
				? { draft: live, kind: "say", text: TOO_SHORT }
				: { draft: { at: now, step: "place", text }, kind: "say", text: ASK_PLACE };
		}
		return { kind: "open", place: parsePlace(input), text: live.text };
	}
	switch (command.kind) {
		case "report": {
			if (!command.text) {
				return { draft: { at: now, step: "text" }, kind: "say", text: ASK_TEXT };
			}
			const text = command.text.slice(0, TEXT_MAX);
			return text.length < TEXT_MIN
				? { draft: null, kind: "say", text: TOO_SHORT }
				: { kind: "open", place: { map: null, server: null }, text };
		}
		case "tickets":
			return { kind: "tickets" };
		case "reply":
			return {
				kind: "reply",
				number: command.number,
				text: command.text.slice(0, TEXT_MAX),
			};
		case "replyUsage":
			return { draft: live, kind: "say", text: REPLY_USAGE };
		default:
			return { draft: null, kind: "say", text: HELP };
	}
}

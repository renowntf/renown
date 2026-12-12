// Renown's chat copy rules (include/renown_chat.inc, docs/internal/chat-style.md),
// checked on every chat line the plugins Renown builds from source print.
//
//   bun tools/check-chat-lines.ts          lists the lines that break a rule,
//                                          exits 1 when there is one
//   bun tools/check-chat-lines.ts --all    lists every chat line it read
//
// A line fails when, with names and numbers filled in, it is wider than TF2's
// default chat box (about 56 characters, the Renown tag included), ends in a
// period, prints a raw link or UTM tag, has an em dash, brings its own
// "[Tag]" prefix, or shows a command in the highlight colour.
//
// Plugins Renown ships prebuilt (Defender TFBots, bwree, the AOT release) are
// not read: renown/chat_filter.inc restyles or silences their lines in game.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SCRIPTING = "game/tf/addons/sourcemod/scripting";
const WIDTH = 56;
const TAG = "Renown ".length;

// The sources tools/plugin-linux.sh compiles, Renown's own and third-party.
const ROOTS = [
	"renown.sp",
	"renown",
	"third_party/allclassrevivemarker",
	"third_party/chat-annotations",
	"third_party/dropweapon",
	"third_party/ghostmode",
	"third_party/stamina",
	"third_party/team-radar",
	"third_party/trails-chroma",
];

const CALLS = [
	"RenownChatAll",
	"RenownChatTeam",
	"RenownChat",
	"RenownReply",
	"RenownSay",
	"PrintToChatAll",
	"PrintToChat",
	"CPrintToChatAll",
	"CPrintToChat",
	"ReplyToCommand",
	"ShowActivity2",
];
const CALL = new RegExp(
	`\\b(${CALLS.join("|")})\\s*\\(([^;]*?)"((?:[^"\\\\]|\\\\.)*)"`,
	"gs"
);
// Format strings that only pass a line built elsewhere.
const PASS_THROUGH = new Set(["", "%s", "%s%s", "%s%s%s", "%t"]);

/** The line as a player sees it, with stand-ins of typical width. */
export function visible(format: string): string {
	return format
		.replace(/\{[a-z]+\}/g, "")
		.replace(/\\x07[0-9A-Fa-f]{6}/g, "")
		.replace(/\\x08[0-9A-Fa-f]{8}/g, "")
		.replace(/\\x0[0-9a-fA-F]/g, "")
		.replaceAll("\\n", " ")
		.replaceAll('\\"', '"')
		.replace(/%-?\d*\.?\d*[dif]/g, "1234")
		.replace(/%N/g, "PlayerNameHere12")
		.replace(/%-?\d*s/g, "Something12345")
		.replace(/%[tT]/g, "Translated text here")
		.replaceAll("%%", "%");
}

/** Why one chat format breaks the rules; empty when it is fine. */
export function chatLineProblems(call: string, format: string): string[] {
	const shown = visible(format);
	const width = shown.length + (call.startsWith("Renown") ? TAG : 0);
	const problems: string[] = [];
	if (width > WIDTH) {
		problems.push(`${width} characters, over ${WIDTH}`);
	}
	const end = shown.trimEnd();
	if (end.endsWith(".") && !end.endsWith("...")) {
		problems.push("ends in a period");
	}
	if (/https?:\/\/|\?utm|utm_/.test(format)) {
		problems.push("raw link: use a short renown.tf path");
	}
	if (format.includes("—")) {
		problems.push("em dash");
	}
	if (
		/^\s*(\\x0\d|\{[a-z]+\})*\[[A-Za-z ]+\]/.test(format) ||
		format.startsWith("Renown:")
	) {
		problems.push("own prefix: the helpers add the Renown tag");
	}
	if (call.startsWith("Renown") && /\{value\}!/.test(format)) {
		problems.push("a command is {cmd}, not {value}");
	}
	return problems;
}

function sources(path: string): string[] {
	if (statSync(path).isFile()) {
		return /\.(sp|inc)$/.test(path) ? [path] : [];
	}
	return readdirSync(path).flatMap((entry) => sources(join(path, entry)));
}

function main(): number {
	const all = process.argv.includes("--all");
	let failing = 0;
	let read = 0;
	for (const root of ROOTS) {
		for (const file of sources(join(SCRIPTING, root))) {
			const text = readFileSync(file, "utf8");
			for (const match of text.matchAll(CALL)) {
				const [, call = "", , format = ""] = match;
				if (PASS_THROUGH.has(format)) {
					continue;
				}
				read++;
				const problems = chatLineProblems(call, format);
				if (problems.length > 0) {
					failing++;
				}
				if (problems.length > 0 || all) {
					const line = text.slice(0, match.index).split("\n").length;
					const where = relative(SCRIPTING, file).replaceAll("\\", "/");
					console.log(
						`${where}:${line} ${call} [${problems.join(", ") || "ok"}] ${format}`
					);
				}
			}
		}
	}
	console.log(`${read} chat lines, ${failing} breaking a rule`);
	return failing > 0 ? 1 : 0;
}

if (import.meta.main) {
	process.exit(main());
}

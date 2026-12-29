// The wave bar shows a picture for each kind of robot, named by "ClassIcon"
// in the population file. Workshop authors draw their own and ship them with
// the map, but a Renown server sends players no extra files, so a name TF2
// does not have shows as a purple and black square (#154). The import tool
// gives each such robot the TF2 picture closest to it.
//
// TF2 also folds every robot of a wave with the same picture into one entry,
// framed as a giant when one of them is (CWave::AddClassType): "soldier x55"
// could be 52 normal Soldiers and 3 giants (#167). A giant that shares its
// picture with normal robots of its wave gets the giant version of it, else
// its class's giant picture, so the wave bar counts them apart.

import { GAUNTLET_TEMPLATES } from "./gauntlet-map-routes.generated";

/** Every wave bar picture TF2 has: materials/hud/leaderboard_class_<name>. */
export const TF2_CLASS_ICONS: ReadonlySet<string> = new Set(
	`critical demo demo_bomber demo_burst demo_burst_crit demo_burst_giant demo_d
	demo_giant demoknight demoknight_giant demoknight_samurai engineer engineer_d
	heavy heavy_champ heavy_champ_giant heavy_chief heavy_crit heavy_d
	heavy_deflector heavy_deflector_healonkill heavy_deflector_healonkill_crit
	heavy_deflector_push heavy_giant heavy_gru heavy_gru_giant heavy_heater
	heavy_heater_giant heavy_mittens heavy_shotgun heavy_shotgun_giant
	heavy_steelfist heavy_urgent medic medic_d medic_giant medic_uber pyro pyro_d
	pyro_flare pyro_flare_giant pyro_giant scout scout_bat scout_bonk
	scout_bonk_giant scout_d scout_fan scout_fan_giant scout_giant
	scout_giant_fast scout_jumping scout_jumping_g scout_shortstop scout_stun
	scout_stun_armored scout_stun_giant scout_stun_giant_armored sentry_buster
	sniper sniper_bow sniper_bow_multi sniper_d sniper_jarate sniper_sydneysleeper
	soldier soldier_backup soldier_backup_giant soldier_barrage soldier_blackbox
	soldier_blackbox_giant soldier_buff soldier_buff_giant soldier_burstfire
	soldier_conch soldier_conch_giant soldier_crit soldier_d soldier_giant
	soldier_libertylauncher soldier_libertylauncher_giant soldier_major_crits
	soldier_sergeant_crits soldier_spammer soldier_spammer_crit special_blimp spy
	spy_d tank teleporter`.split(/\s+/)
);

/** How authors write a class inside an icon name, and its plain picture. */
const CLASS_WORDS: readonly (readonly [RegExp, string])[] = [
	[/buster/, "sentry_buster"],
	[/blimp/, "special_blimp"],
	[/tank/, "tank"],
	[/teleporter/, "teleporter"],
	[/demo_?knight|knight/, "demoknight"],
	[/demo/, "demo"],
	[/scout/, "scout"],
	[/soldier|rocket/, "soldier"],
	[/pyro|flare/, "pyro"],
	[/heavy/, "heavy"],
	[/engi/, "engineer"],
	[/medic/, "medic"],
	[/sniper|bow/, "sniper"],
	[/spy/, "spy"],
];

/** The picture's giant version when it is for a giant and TF2 has one. */
function sized(icon: string, giant: boolean): string {
	return giant && TF2_CLASS_ICONS.has(`${icon}_giant`) ? `${icon}_giant` : icon;
}

/** The plain picture of the class a name speaks of. */
function classInName(name: string): string | null {
	return CLASS_WORDS.find(([pattern]) => pattern.test(name))?.[1] ?? null;
}

/**
 * The TF2 picture for an icon name TF2 does not have: the longest start of the
 * name that is one ("soldier_conch_spammer" is "soldier_conch"), else the
 * class the name speaks of, in its giant version for a giant. Null for a name
 * that says nothing.
 */
export function closestClassIcon(icon: string, giant = false): string | null {
	const name = icon.toLowerCase();
	if (TF2_CLASS_ICONS.has(name)) {
		return name;
	}
	const words = name.split("_").filter((word) => word.length > 0);
	const big = giant || words.includes("giant");
	for (let count = words.length; count > 0; count -= 1) {
		const start = sized(words.slice(0, count).join("_"), big);
		if (TF2_CLASS_ICONS.has(start)) {
			return start;
		}
	}
	const found = classInName(name);
	return found ? sized(found, big) : null;
}

interface PopToken {
	end: number;
	/** The token's text without quotes, at start..end of the file. */
	start: number;
	text: string;
}

interface PopBlock {
	/** Where its closing brace is (the end of the file when it has none). */
	close: number;
	name: string;
	parent: PopBlock | null;
	values: Map<string, PopToken[]>;
}

// A quoted text may hold "//"; a comment is one outside quotes.
const POP_TOKEN = /\/\/[^\n]*|"([^"]*)"|[{}]|[^\s{}"]+/g;

/** Every block of a population file with the values written right in it. */
function popBlocks(text: string): PopBlock[] {
	const blocks: PopBlock[] = [];
	const open: PopBlock[] = [];
	let key: string | null = null;
	for (const match of text.matchAll(POP_TOKEN)) {
		const [raw] = match;
		if (raw.startsWith("//")) {
			continue;
		}
		if (raw === "{") {
			const block: PopBlock = {
				close: text.length,
				name: key ?? "",
				parent: open.at(-1) ?? null,
				values: new Map(),
			};
			blocks.push(block);
			open.push(block);
			key = null;
		} else if (raw === "}") {
			const block = open.pop();
			if (block) {
				block.close = match.index;
			}
			key = null;
		} else {
			const quoted = match[1] !== undefined;
			const start = match.index + (quoted ? 1 : 0);
			const word = match[1] ?? raw;
			if (key === null) {
				key = word.toLowerCase();
				continue;
			}
			const values = open.at(-1)?.values;
			values?.set(key, [
				...(values.get(key) ?? []),
				{ end: start + word.length, start, text: word },
			]);
			key = null;
		}
	}
	return blocks;
}

/** The picture of the class a robot block or the template it builds on has. */
function iconOfBlock(
	block: PopBlock,
	blocks: readonly PopBlock[],
	giant: boolean,
	depth = 0
): string | null {
	const robotClass = block.values.get("class")?.at(-1)?.text;
	const own = robotClass && classInName(robotClass.toLowerCase());
	if (own) {
		return sized(own, giant);
	}
	const template = block.values.get("template")?.at(-1)?.text.toLowerCase();
	if (!template || depth > 8) {
		return null;
	}
	const base = blocks.find((entry) => entry.name === template);
	const icon = base?.values.get("classicon")?.at(-1)?.text;
	return (
		(icon && closestClassIcon(icon, giant)) ||
		(base && iconOfBlock(base, blocks, giant, depth + 1)) ||
		closestClassIcon(template, giant)
	);
}

export interface ClassIconSwap {
	from: string;
	/** Null when nothing in the file says what the robot is. */
	to: string | null;
}

/** Giants of a wave that shared a picture with its normal robots. */
export interface GiantIconSplit {
	from: string;
	/** Null when TF2 has no giant picture for it: the entry stays shared. */
	to: string | null;
	/** The wave, from 1. */
	wave: number;
}

interface TextEdit {
	end: number;
	start: number;
	to: string;
}

function applyEdits(text: string, edits: TextEdit[]): string {
	let changed = "";
	let at = 0;
	for (const edit of edits.sort((a, b) => a.start - b.start)) {
		changed += text.slice(at, edit.start) + edit.to;
		at = edit.end;
	}
	return changed + text.slice(at);
}

function hasMiniBoss(block: PopBlock): boolean {
	return (block.values.get("attributes") ?? []).some(
		(value) => value.text.toLowerCase() === "miniboss"
	);
}

function lastValue(block: PopBlock, key: string): string | null {
	return block.values.get(key)?.at(-1)?.text ?? null;
}

function insideOf(block: PopBlock, name: string): PopBlock | null {
	for (let at = block.parent; at; at = at.parent) {
		if (at.name === name) {
			return at;
		}
	}
	return null;
}

/** TF2's robot templates (robot_standard.pop, robot_giant.pop). */
const STOCK_TEMPLATES = new Map(
	GAUNTLET_TEMPLATES.map((template) => [template.name.toLowerCase(), template])
);

interface RobotLook {
	className: string | null;
	giant: boolean;
	icon: string | null;
}

/** A robot as TF2 builds it: its template first, then its own keys. */
function robotLook(
	block: PopBlock,
	templates: ReadonlyMap<string, PopBlock>,
	depth = 0
): RobotLook {
	const name = lastValue(block, "template")?.toLowerCase();
	const local = name ? templates.get(name) : undefined;
	const stock = name ? STOCK_TEMPLATES.get(name) : undefined;
	let base: RobotLook = { className: null, giant: false, icon: null };
	if (local && depth < 8) {
		base = robotLook(local, templates, depth + 1);
	} else if (stock) {
		base = { className: stock.className, giant: stock.giant, icon: stock.icon };
	}
	return {
		className: lastValue(block, "class") ?? base.className,
		giant: base.giant || hasMiniBoss(block),
		icon: lastValue(block, "classicon") ?? base.icon,
	};
}

/** The edit that makes the robot's own ClassIcon `icon`. */
function iconEdit(text: string, block: PopBlock, icon: string): TextEdit {
	const own = block.values.get("classicon")?.at(-1);
	if (own) {
		return { end: own.end, start: own.start, to: icon };
	}
	const lineStart = text.lastIndexOf("\n", block.close - 1) + 1;
	const indent = text.slice(lineStart, block.close);
	if (/^[ \t]*$/.test(indent)) {
		return {
			end: lineStart,
			start: lineStart,
			to: `${indent}\tClassIcon ${icon}\n`,
		};
	}
	return { end: block.close, start: block.close, to: `ClassIcon ${icon} ` };
}

/**
 * The giant picture for giants that share `icon` with normal robots: its
 * giant version, else its class's giant picture, and not one a normal robot
 * of the same entry list shows.
 */
function giantIconFor(icon: string, normalIcons: ReadonlySet<string>): string | null {
	const plain = classInName(icon);
	const choices = [`${icon}_giant`, ...(plain ? [`${plain}_giant`] : [])];
	return (
		choices.find(
			(choice) =>
				choice !== icon && TF2_CLASS_ICONS.has(choice) && !normalIcons.has(choice)
		) ?? null
	);
}

/**
 * The file with a giant picture for each giant that shares its picture with
 * a normal robot of the same wave (support robots are an entry list of their
 * own in TF2's wave bar, so they are counted on their own). `bases` are the
 * texts of the files it builds on, nearest first: a robot's template can be
 * in one of them.
 */
export function withGiantIconsApart(
	text: string,
	bases: readonly string[] = []
): {
	splits: GiantIconSplit[];
	text: string;
} {
	const blocks = popBlocks(text);
	// The file's own template wins over one of the same name in a base.
	const templates = new Map(
		[...[...bases].reverse().map(popBlocks), blocks]
			.flat()
			.filter((block) => block.parent?.name === "templates")
			.map((block) => [block.name, block])
	);
	const waves = blocks.filter(
		(block) => block.name === "wave" && !insideOf(block, "templates")
	);
	const splits: GiantIconSplit[] = [];
	const edits: TextEdit[] = [];
	waves.forEach((wave, index) => {
		const entries = new Map<
			string,
			{ giants: PopBlock[]; icon: string; list: string; normal: boolean }
		>();
		for (const block of blocks) {
			if (block.name !== "tfbot" || insideOf(block, "wave") !== wave) {
				continue;
			}
			const look = robotLook(block, templates);
			const icon = (
				look.icon ?? (look.className && classInName(look.className.toLowerCase()))
			)?.toLowerCase();
			if (!icon) {
				continue;
			}
			const spawn = insideOf(block, "wavespawn");
			const support = spawn ? lastValue(spawn, "support") : null;
			const list = support && support !== "0" ? "support" : "main";
			const key = `${list} ${icon}`;
			const entry = entries.get(key) ?? { giants: [], icon, list, normal: false };
			if (look.giant) {
				entry.giants.push(block);
			} else {
				entry.normal = true;
			}
			entries.set(key, entry);
		}
		for (const entry of entries.values()) {
			if (!entry.normal || entry.giants.length === 0) {
				continue;
			}
			const normalIcons = new Set(
				[...entries.values()]
					.filter((other) => other.list === entry.list && other.normal)
					.map((other) => other.icon)
			);
			const to = giantIconFor(entry.icon, normalIcons);
			splits.push({ from: entry.icon, to, wave: index + 1 });
			if (to) {
				for (const giant of entry.giants) {
					edits.push(iconEdit(text, giant, to));
				}
			}
		}
	});
	return { splits, text: applyEdits(text, edits) };
}

/**
 * The population file with a TF2 picture for every robot whose own picture
 * TF2 does not have, and with the giants of a wave apart from its normal
 * robots (withGiantIconsApart). Nothing else in the file changes. The text
 * must hold one character for each byte (latin1), so the file is written
 * back as it was. `bases`: see withGiantIconsApart.
 */
export function withTf2ClassIcons(
	text: string,
	bases: readonly string[] = []
): {
	giants: GiantIconSplit[];
	swaps: ClassIconSwap[];
	text: string;
} {
	const blocks = popBlocks(text);
	const edits: TextEdit[] = [];
	const swaps: ClassIconSwap[] = [];
	for (const block of blocks) {
		const giant = hasMiniBoss(block);
		for (const icon of block.values.get("classicon") ?? []) {
			if (TF2_CLASS_ICONS.has(icon.text.toLowerCase())) {
				continue;
			}
			const to =
				closestClassIcon(icon.text, giant) ?? iconOfBlock(block, blocks, giant);
			swaps.push({ from: icon.text, to });
			if (to) {
				edits.push({ end: icon.end, start: icon.start, to });
			}
		}
	}
	const apart = withGiantIconsApart(applyEdits(text, edits), bases);
	return { giants: apart.splits, swaps, text: apart.text };
}

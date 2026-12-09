// Robots out of TF2 population files, for the build tools: one TFBot
// resolved through its templates (class, health, icon, giant, its Item
// lines and WeaponRestrictions), and every
// spawner inside a WaveSpawn with its share of the count. robot-roster.ts and
// wave-pars.ts read them.

import { block, get, getAll, type Kv, lower, str } from "./popfile-kv";

/** Attribute values by lower-case attribute name, as a popfile writes them. */
export type AttributeValues = Readonly<Record<string, string>>;

export interface Bot {
	attributes: string[];
	/** Its CharacterAttributes ("head scale", "move speed bonus"...). */
	characterAttributes: AttributeValues;
	className: string;
	health: number | null;
	icon: string;
	/** Its ItemAttributes blocks, by the lower-case ItemName they name. */
	itemAttributes: Readonly<Record<string, AttributeValues>>;
	items: string[];
	name: string;
	scale: number | null;
	skill: string | null;
	/** MeleeOnly, PrimaryOnly or SecondaryOnly; null when it has none. */
	weaponRestrictions: string | null;
}

/** The ItemAttributes and CharacterAttributes blocks of one TFBot block
 * (or its EventChangeAttributes Default), later values winning; character
 * attributes under the empty name. */
function attributeBlocks(kv: Kv): Record<string, Record<string, string>> {
	const out: Record<string, Record<string, string>> = {};
	for (const [key, value] of kv) {
		const kind = lower(key);
		if (
			!Array.isArray(value) ||
			(kind !== "itemattributes" && kind !== "characterattributes")
		) {
			continue;
		}
		const owner =
			kind === "characterattributes"
				? ""
				: lower(str(get(value, "ItemName")) ?? "").trim();
		out[owner] ??= {};
		for (const [name, attribute] of value) {
			if (typeof attribute === "string" && lower(name) !== "itemname") {
				out[owner][lower(name)] = attribute;
			}
		}
	}
	return out;
}

/** Attribute blocks laid over a template's: each owner's values merge, the
 * block's own winning. */
function layAttributes(
	base: Readonly<Record<string, AttributeValues>>,
	over: Readonly<Record<string, AttributeValues>>
): Record<string, AttributeValues> {
	const out: Record<string, AttributeValues> = { ...base };
	for (const [owner, values] of Object.entries(over)) {
		out[owner] = { ...base[owner], ...values };
	}
	return out;
}

export const CLASS_NAMES: Record<string, string> = {
	demoman: "Demoman",
	engineer: "Engineer",
	heavy: "Heavy",
	heavyweapons: "Heavy",
	medic: "Medic",
	pyro: "Pyro",
	scout: "Scout",
	sniper: "Sniper",
	soldier: "Soldier",
	spy: "Spy",
};

export const DEFAULT_HEALTH: Record<string, number> = {
	Demoman: 175,
	Engineer: 125,
	Heavy: 300,
	Medic: 150,
	Pyro: 175,
	Scout: 125,
	Sniper: 125,
	Soldier: 200,
	Spy: 125,
};

export function resolveBot(
	raw: Kv,
	templates: Map<string, Kv>,
	depth = 0
): Bot {
	const templateName = str(get(raw, "Template"));
	const base: Bot =
		templateName && depth < 6 && templates.has(lower(templateName))
			? resolveBot(
					templates.get(lower(templateName)) as Kv,
					templates,
					depth + 1
				)
			: {
					attributes: [],
					characterAttributes: {},
					className: "",
					health: null,
					icon: "",
					itemAttributes: {},
					items: [],
					name: "",
					scale: null,
					skill: null,
					weaponRestrictions: null,
				};
	const className = str(get(raw, "Class"));
	const klass = className
		? (CLASS_NAMES[lower(className)] ?? className)
		: base.className;
	const health = str(get(raw, "Health"));
	const scale = str(get(raw, "Scale"));
	// Gate bots keep their attributes, items and weapon restrictions in
	// EventChangeAttributes > Default, which the game applies at spawn.
	const events = block(get(raw, "EventChangeAttributes"));
	const defaults = events ? block(get(events, "Default")) : undefined;
	const restriction =
		str(get(raw, "WeaponRestrictions")) ??
		str(get(defaults ?? [], "WeaponRestrictions"));
	const { "": character = {}, ...items } = layAttributes(
		attributeBlocks(raw),
		attributeBlocks(defaults ?? [])
	);
	return {
		attributes: [
			...base.attributes,
			...getAll(raw, "Attributes").filter((v) => typeof v === "string"),
			...(defaults ?? [])
				.filter(([k, v]) => lower(k) === "attributes" && typeof v === "string")
				.map(([, v]) => v),
		] as string[],
		characterAttributes: { ...base.characterAttributes, ...character },
		className: klass,
		health: health ? Number(health) : base.health,
		icon: str(get(raw, "ClassIcon")) ?? base.icon,
		itemAttributes: layAttributes(base.itemAttributes, items),
		items: [
			...base.items,
			...([...getAll(raw, "Item"), ...getAll(defaults ?? [], "Item")].filter(
				(v) => typeof v === "string"
			) as string[]),
		],
		name: str(get(raw, "Name")) ?? base.name,
		scale: scale ? Number(scale) : base.scale,
		skill: str(get(raw, "Skill")) ?? base.skill,
		weaponRestrictions: restriction?.trim() || base.weaponRestrictions,
	};
}

export function finishBot(bot: Bot): Bot {
	const className = bot.className || "Soldier";
	let name = (bot.name || className).trim().replaceAll(/\s+/g, " ");
	// An unnamed giant shows its plain class name in the kill feed; in the
	// book it is the giant of that class, not the small robot.
	if (isGiant(bot) && lower(name) in CLASS_NAMES) {
		name = `Giant ${className}`;
	}
	return {
		...bot,
		className,
		health: bot.health ?? DEFAULT_HEALTH[className] ?? 125,
		icon: lower(
			bot.icon || (className === "Demoman" ? "demo" : className.toLowerCase())
		),
		name,
	};
}

/** Every spawner inside one spawner block: TFBot, Tank, Squad, RandomChoice,
 * Mob. Each comes back with its share of the block's count. */
export function spawners(
	kv: Kv,
	templates: Map<string, Kv>,
	share: number
): { bot: Bot | "tank"; share: number }[] {
	const out: { bot: Bot | "tank"; share: number }[] = [];
	const kids = kv.filter(
		([k, v]) =>
			["tfbot", "tank", "squad", "randomchoice", "mob"].includes(lower(k)) &&
			Array.isArray(v)
	);
	for (const [key, value] of kids) {
		const body = value as Kv;
		switch (lower(key)) {
			case "tfbot":
				out.push({ bot: finishBot(resolveBot(body, templates)), share });
				break;
			case "tank":
				out.push({ bot: "tank", share });
				break;
			case "squad": {
				// Each squad spawn sends every member once.
				const members = spawners(body, templates, 1);
				const size = Math.max(1, members.length);
				for (const member of members) {
					out.push({ bot: member.bot, share: (share * member.share) / size });
				}
				break;
			}
			case "randomchoice": {
				const options = spawners(body, templates, 1);
				for (const option of options) {
					out.push({
						bot: option.bot,
						share: (share * option.share) / Math.max(1, options.length),
					});
				}
				break;
			}
			case "mob":
				out.push(...spawners(body, templates, share));
				break;
			default:
				break;
		}
	}
	return out;
}

export function isGiant(bot: Bot) {
	return (
		bot.attributes.some((a) => lower(a) === "miniboss") ||
		(bot.scale ?? 1) >= 1.5
	);
}

// Upgrade picks in the in-game MOTD window. During a run the game server
// offers each merc their own few run-only upgrades and opens a signed-in page
// for that merc (purpose "pick" on the MOTD ticket). The merc picks one there
// instead of in a SourceMod menu; the server applies it and closes the window.
//
// The page reads GET /api/renown/pick and answers with POST /api/renown/pick.
// The upgrades themselves (which exist, their numbers, who is offered what)
// belong to the game mode's rules, not to this file: this is only the shape
// the page and the API agree on.

/** How rare an offered upgrade is, drawn as a TF2 item quality. */
export type RunPickQuality = "unique" | "strange" | "unusual";

export const RUN_PICK_QUALITY_NAME: Readonly<Record<RunPickQuality, string>> = {
	strange: "Strange",
	unique: "Unique",
	unusual: "Unusual",
};

/** One attribute line, coloured like a TF2 item's: up blue, down red. */
export type RunPickLine = {
	kind: "down" | "note" | "up";
	text: string;
};

export type RunPickOffer = {
	/** File name under /assets/renown/upgrades, without the extension. */
	icon: string;
	id: string;
	/** Attribute lines, upsides first. */
	lines: readonly RunPickLine[];
	name: string;
	quality: RunPickQuality;
	/** How many of this the merc already holds; a pick adds one more. */
	stacks: number;
};

/** An upgrade the merc holds for the rest of the run. */
export type RunPickOwned = {
	icon: string;
	id: string;
	name: string;
	quality: RunPickQuality;
	stacks: number;
};

export type RunPickSquadMerc = {
	classId: string;
	name: string;
	/** What they took this round; null while they are still picking. */
	picked: { icon: string; name: string; quality: RunPickQuality } | null;
	self: boolean;
	steamId: string;
};

export type RunPick = {
	/** What they have, before this pick. */
	build: readonly RunPickOwned[];
	/** The offer id the merc took, or null while picking. */
	chosen: string | null;
	/** When the server stops waiting and takes the first offer for them. */
	expiresAt: string;
	/** Shown in the corner: the map and mission of the run. */
	mission: string;
	offers: readonly RunPickOffer[];
	/** Unique per merc and pick; POST answers with it. */
	pickId: string;
	/** Which pick of the run this is, from 1. */
	round: number;
	/** The API's clock when it answered. Older servers do not send it. */
	serverTime?: string;
	squad: readonly RunPickSquadMerc[];
	/** The wave just cleared. */
	wave: number;
};

const QUALITIES = new Set<RunPickQuality>(["strange", "unique", "unusual"]);
const LINE_KINDS = new Set<RunPickLine["kind"]>(["down", "note", "up"]);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function str(value: unknown): string | null {
	return typeof value === "string" && value.length > 0 ? value : null;
}

function quality(value: unknown): RunPickQuality {
	return QUALITIES.has(value as RunPickQuality)
		? (value as RunPickQuality)
		: "unique";
}

function icon(value: unknown): string {
	const name = str(value);
	return name && /^[a-z0-9_-]{1,64}$/.test(name) ? name : "upgrade_attackspeed";
}

function owned(value: unknown): RunPickOwned | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = str(value.id);
	const name = str(value.name);
	if (!(id && name)) {
		return null;
	}
	return {
		icon: icon(value.icon),
		id,
		name,
		quality: quality(value.quality),
		stacks: typeof value.stacks === "number" ? Math.max(1, value.stacks) : 1,
	};
}

/** Reads the API's answer; anything malformed is dropped, never thrown. */
export function parseRunPick(value: unknown): RunPick | null {
	if (!isRecord(value)) {
		return null;
	}
	const pickId = str(value.pickId);
	const expiresAt = str(value.expiresAt);
	if (!(pickId && expiresAt && Array.isArray(value.offers))) {
		return null;
	}
	const offers: RunPickOffer[] = [];
	for (const raw of value.offers) {
		const base = owned(raw);
		if (!(base && isRecord(raw))) {
			continue;
		}
		const lines: RunPickLine[] = Array.isArray(raw.lines)
			? raw.lines.flatMap((line) =>
					isRecord(line) &&
					str(line.text) &&
					LINE_KINDS.has(line.kind as RunPickLine["kind"])
						? [
								{
									kind: line.kind as RunPickLine["kind"],
									text: line.text as string,
								},
							]
						: []
				)
			: [];
		offers.push({
			...base,
			lines,
			stacks: typeof raw.stacks === "number" ? Math.max(0, raw.stacks) : 0,
		});
	}
	if (offers.length === 0) {
		return null;
	}
	const squad: RunPickSquadMerc[] = Array.isArray(value.squad)
		? value.squad.flatMap((raw) => {
				if (!isRecord(raw)) {
					return [];
				}
				const name = str(raw.name);
				const steamId = str(raw.steamId);
				if (!(name && steamId)) {
					return [];
				}
				const picked =
					isRecord(raw.picked) && str(raw.picked.name)
						? {
								icon: icon(raw.picked.icon),
								name: raw.picked.name as string,
								quality: quality(raw.picked.quality),
							}
						: null;
				return [
					{
						classId: str(raw.classId)?.toLowerCase() ?? "",
						name,
						picked,
						self: raw.self === true,
						steamId,
					},
				];
			})
		: [];
	const chosen = str(value.chosen);
	const serverTime = str(value.serverTime);
	return {
		build: Array.isArray(value.build)
			? value.build.flatMap((raw) => {
					const item = owned(raw);
					return item ? [item] : [];
				})
			: [],
		chosen:
			chosen && offers.some((offer) => offer.id === chosen) ? chosen : null,
		expiresAt,
		mission: str(value.mission) ?? "",
		offers,
		pickId,
		round: typeof value.round === "number" ? value.round : 1,
		...(serverTime ? { serverTime } : {}),
		squad,
		wave: typeof value.wave === "number" ? value.wave : 0,
	};
}

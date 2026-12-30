// Who wears what in the cosmetics mock (see dev-mock-cosmetics.ts): the
// example merc's bars, backpack and loadout (changed by buy and equip, kept
// in memory), hand-made looks for the example mercs of the party and timer
// mocks, and a made-up but steady look for any other merc. EXAMPLE DATA ONLY.

import { publicLook, SANTA_HAT } from "../packages/game-data/src/index";
import type {
	CosmeticLoadout,
	CosmeticSlot,
} from "../apps/web/src/components/cosmetics/types";
import { choose, xorshift } from "./dev-mock/random";
import {
	backdrops,
	banners,
	frames,
	nameplates,
	profileEffects,
	unusuals,
} from "./dev-mock-cosmetics-card";
import { MOCK_CATALOG } from "./dev-mock-cosmetics-catalog";
import {
	hats,
	paints,
	strangeTitles,
	titles,
} from "./dev-mock-cosmetics-wearables";
import { EXAMPLE_MERC } from "./dev-mock-examples";
import { mockMyTaunts } from "./dev-mock-taunts";

const FREE_IDS = MOCK_CATALOG.filter((item) => item.source.kind === "free").map(
	(item) => item.id
);

/** EXAMPLE DATA: 128 Australium bars and a mix of items, everything worn. */
export const me = {
	bars: 128,
	equipped: {
		backdrop: "backdrop-red-rays",
		banner: "banner-mannworks",
		frame: "frame-hazard",
		hat: "hat-team-captain",
		nameplate: "nameplate-hazard-stripe",
		noisemaker: "noisemaker-bell",
		paint: "paint-mann-co-orange",
		pose: "pose-schadenfreude",
		profileEffect: "effect-money-rain",
		title: "title-strange-gore-spattered",
		unusual: "unusual-burning-flames",
	} as CosmeticLoadout,
	owned: [
		...FREE_IDS,
		"paint-mann-co-orange",
		"paint-team-spirit",
		"paint-a-color-similar-to-slate",
		"hat-team-captain",
		// Season level 17 in the pass mock: the level 10 hat is claimed.
		SANTA_HAT.id,
		"hat-killers-kabuto",
		"hat-texas-ten-gallon",
		"frame-hazard",
		"frame-blueprint",
		"backdrop-red-rays",
		"backdrop-crate",
		"unusual-burning-flames",
		"effect-money-rain",
		"nameplate-hazard-stripe",
		"banner-mannworks",
		"banner-foundry-route",
		"noisemaker-bell",
		"pose-schadenfreude",
		// Strange ranks up to 489 Strange kills (4,890 robots), plus two more.
		...strangeTitles.slice(1, 11).map((item) => item.id),
		"title-founding-merc",
		"title-tank-buster",
		// The example merc is a Pyro Master (dev-mock-examples.ts).
		"title-pyro-master",
		"nameplate-pyro-master",
		// Two gold weapons in one slot; the Black Box is taken off.
		"australium-rocket-launcher",
		"australium-black-box",
		// Two sheens: one can go on every weapon, the other on one weapon.
		"sheen-mean-green",
		"sheen-hot-rod",
	],
	titleText: null as string | null,
	weaponSheens: {} as Record<string, string>,
	weaponsOff: ["australium-black-box"] as string[],
};

export function meAnswer() {
	return {
		bars: me.bars,
		equipped: me.equipped,
		owned: [...new Set(me.owned)],
		steamId: EXAMPLE_MERC.steamId,
		titleText: me.titleText,
		weaponSheens: me.weaponSheens,
		weaponsOff: me.weaponsOff,
		...mockMyTaunts(),
	};
}

// Other mercs ---------------------------------------------------------------

/** Hand-made looks for the example mercs of the party and timer mocks. */
const LOOKS: Record<string, CosmeticLoadout> = {
	// Party friends (dev-mock-party.ts).
	"76561198000000011": {
		avatar: "avatar-heavy",
		backdrop: "backdrop-blu-rays",
		banner: "banner-coal-town",
		frame: "frame-hazard",
		hat: "hat-officers-ushanka",
		nameplate: "nameplate-gravel-pit",
		paint: "paint-team-spirit",
		pose: "pose-schadenfreude-animated",
		profileEffect: "effect-robot-invasion",
		title: "title-strange-wicked-nasty",
		unusual: "unusual-sunbeams",
	},
	"76561198000000012": {
		backdrop: "backdrop-australium",
		banner: "banner-rottenburg",
		frame: "frame-australium",
		hat: "hat-prussian-pickelhaube",
		nameplate: "nameplate-saxxy-gold",
		paint: "paint-australium-gold",
		pose: "pose-victory",
		profileEffect: "effect-australium-rain",
		title: "title-strange-hales-own",
		unusual: "unusual-purple-energy",
	},
	"76561198000000013": {
		backdrop: "backdrop-blueprint",
		banner: "banner-mannworks",
		frame: "frame-blueprint",
		hat: "hat-texas-ten-gallon",
		nameplate: "nameplate-blueprint",
		paint: "paint-mann-co-orange",
		pose: "pose-flippin-awesome-animated",
		profileEffect: "effect-upgrade-station",
		title: "title-extraction-specialist",
		unusual: "unusual-circling-tf-logo",
	},
	"76561198000000014": {
		backdrop: "backdrop-wrapping-paper",
		banner: "banner-invasion-route",
		frame: "frame-stamp",
		hat: "hat-bonk-helm",
		nameplate: "nameplate-mann-co-paper",
		paint: "paint-the-bitter-taste-of-defeat-and-lime",
		pose: "pose-rock-paper-scissors",
		profileEffect: "effect-mann-co-stamp",
		title: "title-mission-control",
	},
	// Example Demo wears a pose only: the Steam picture in the Casual shell.
	"76561198000000015": { pose: "pose-high-five" },
	"76561198000000016": {
		avatar: "avatar-sniper",
		backdrop: "backdrop-crate",
		banner: "banner-decoy",
		frame: "frame-red-dossier",
		hat: "hat-trophy-belt",
		nameplate: "nameplate-red-dossier",
		paint: "paint-drably-olive",
		pose: "pose-square-dance-animated",
		profileEffect: "effect-tank-wreck",
		title: "title-tank-buster",
		unusual: "unusual-green-energy",
	},
	// The other party's leader.
	"76561198000000021": {
		backdrop: "backdrop-ectoplasm",
		banner: "banner-ghost-town",
		frame: "frame-merasmus",
		hat: "hat-pyros-beanie",
		nameplate: "nameplate-hazard-stripe",
		paint: "paint-pink-as-hell",
		profileEffect: "effect-scream-fortress-fog",
		title: "title-founding-merc",
		unusual: "unusual-scorching-flames",
	},
};

const TIMER_CLASSES = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
];

/** A made-up but steady look for any other merc. */
function generatedLook(steamId: string): CosmeticLoadout {
	const rand = xorshift(steamId);
	const pick = <T>(list: readonly T[]): T | undefined => choose(rand, list);
	if (rand() < 0.15) {
		return {};
	}
	// Timer mercs (dev-mock-timer.ts): 765611980000001NN is class NN % 9.
	const timer = steamId.match(/^765611980000001(\d\d)$/);
	const playerClass = timer
		? TIMER_CLASSES[Number(timer[1]) % TIMER_CLASSES.length]
		: pick(TIMER_CLASSES);
	const classHats = hats.filter(
		(item) =>
			(item.classes ?? []).length === 0 ||
			item.classes?.includes(playerClass ?? "")
	);
	const look: CosmeticLoadout = {
		frame: pick(frames)?.id,
		hat: pick(classHats)?.id,
		paint: pick(paints)?.id,
		title: pick(titles)?.id,
	};
	if (rand() < 0.7) {
		look.nameplate = pick(nameplates.filter((item) => item.effect))?.id;
	}
	if (rand() < 0.45) {
		look.unusual = pick(unusuals)?.id;
	}
	if (rand() < 0.75) {
		look.banner = pick(banners)?.id;
	}
	if (rand() < 0.6) {
		look.backdrop = pick(backdrops)?.id;
	}
	if (rand() < 0.5) {
		look.profileEffect = pick(profileEffects)?.id;
	}
	for (const key of Object.keys(look) as CosmeticSlot[]) {
		if (!look[key]) {
			delete look[key];
		}
	}
	return look;
}

export function lookOf(steamId: string): CosmeticLoadout {
	if (steamId === EXAMPLE_MERC.steamId) {
		return publicLook(me.equipped, me.owned);
	}
	return LOOKS[steamId] ?? generatedLook(steamId);
}

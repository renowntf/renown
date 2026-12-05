"use client";

// Parts every screen shares: glyphs, the emblem coin, meters, stars, the
// sign-in strip, and the small text helpers.

import type {
	PassRewardItem,
	PassRewardKind,
	PlaylistId,
	WeaponSlot,
} from "@renown/game-data";
import type { CSSProperties, ReactNode } from "react";

import SteamSignInButton from "../steam-sign-in-button";
import { Medal } from "./medal";
import {
	ESCORT_GLYPH,
	GAUNTLET_GLYPH,
	INVASION_GLYPH,
	RAID_GLYPH,
} from "./playlist-glyphs";

/** What each kind of pass reward is, in words a player knows. */
export const PASS_KIND_NAMES: Readonly<Record<PassRewardKind, string>> = {
	aura: "aura",
	badge: "badge",
	banner: "banner",
	emote: "emote",
	sheen: "weapon sheen",
	title: "title",
	trail: "trail",
};

/** A pass reward's own name, without the level number the catalog appends
 * ("Hello, Merc · 02" is shown as "Hello, Merc"). */
export function passRewardLabel(item: PassRewardItem): string {
	return item.label.replace(/ · \d+$/, "");
}

/** The reward with what it is: "Hello, Merc emote", "Ready Up title". */
export function passRewardName(item: PassRewardItem): string {
	const label = passRewardLabel(item);
	const kind = PASS_KIND_NAMES[item.kind];
	return label.toLowerCase().endsWith(kind) ? label : `${label} ${kind}`;
}

export const CLASS_ICON_URLS: Readonly<Record<string, string>> = {
	demoman: "/assets/tf2/class-demoman.png",
	engineer: "/assets/tf2/class-engineer.png",
	heavy: "/assets/tf2/class-heavy.png",
	medic: "/assets/tf2/class-medic.png",
	pyro: "/assets/tf2/class-pyro.png",
	scout: "/assets/tf2/class-scout.png",
	sniper: "/assets/tf2/class-sniper.png",
	soldier: "/assets/tf2/class-soldier.png",
	spy: "/assets/tf2/class-spy.png",
};
export const SLOT_ICON_URLS: Readonly<Record<WeaponSlot, string>> = {
	melee: "/assets/tf2/slot-melee.png",
	primary: "/assets/tf2/slot-primary.png",
	secondary: "/assets/tf2/slot-secondary.png",
};
export const SPELLBOOK_IMAGE_URL = "/assets/tf2/spellbook.png";
export const MVM_CASH_IMAGE_URL = "/assets/tf2/mvm-credits-large.png";
export const DUCK_JOURNAL_IMAGE_URL = "/assets/tf2/duck-journal.png";
export const AUSTRALIUM_BAR_IMAGE_URL = "/assets/tf2/australium-bar.png";
/** The robot Heavy, rendered from the game model (robots/models/heavy.glb). */
export const ROBOT_IMAGE_URL = "/assets/renown/robots/renders/heavy.webp";
// The picture behind every screen's name and every stand-alone page: TF2's
// own main menu from the Tough Break update (TF2 Wiki, 1820 px wide). No
// generated painting here (owner, 1 Dec 2026: they read as AI at a glance).
export const KEY_ART_URL = "/assets/tf2/menu/tough-break.webp";
/** The painted Badlands under the field map, laid out like TF2's own Map of
 * Badlands. */
export const FIELD_MAP_IMAGE_URL = "/assets/art/badlands.webp";

// ---------- Renown's own item icons ----------
// Painted for Renown in the TF2 backpack style. One file per item, in
// public/assets/renown/items. Tokens are the TF2 class and slot tokens in the
// colour of their tier, with a cream emblem.

const ITEM_ART = "/assets/renown/items";
const TOKEN_TIER_IDS = ["freelance", "mercenary", "commando", "elite"];
const COSMETIC_ART_KINDS = [
	"trail",
	"banner",
	"aura",
	"sheen",
	"title",
	"emote",
];
const BAR_ART: Readonly<Record<string, string>> = {
	"australium-crate": "bars-crate",
	"australium-starter": "bars-starter",
	"australium-vault": "bars-vault",
};

export const SPELL_SHARD_IMAGE_URL = `${ITEM_ART}/spell-shard.webp`;

/** The icon of a spell. No spell means the gold-on-kill finish. */
export function spellArt(spellId: string | null): string {
	return spellId
		? `${ITEM_ART}/spell-${spellId.replaceAll("_", "-")}.webp`
		: `${ITEM_ART}/golden-finish.webp`;
}

/** The icon of something on the Mann Co. shelf, when we have painted one. */
export function shopArt(item: { id: string; kind: string }): string | null {
	if (item.kind === "australium") {
		return `${ITEM_ART}/${BAR_ART[item.id] ?? "bars-starter"}.webp`;
	}
	if (item.kind === "season-pass" || item.kind === "subscription") {
		return `${ITEM_ART}/season-pass.webp`;
	}
	const kind = item.id.split("-")[0] ?? "";
	return COSMETIC_ART_KINDS.includes(kind) ? `${ITEM_ART}/${kind}.webp` : null;
}

interface ContractPay {
	badge: string;
	bonusXp: number;
	cosmetic: string;
	title: string;
}

/** The kind of cosmetic a contract pays, when we have painted that kind. */
function paintedCosmetic(reward: ContractPay): string {
	const cosmetic = reward.cosmetic.toLowerCase();
	return (
		COSMETIC_ART_KINDS.find((name) => cosmetic.includes(name)) ??
		(cosmetic.includes("flare") ? "flare" : "")
	);
}

/** The icon of what a contract pays: XP, a cosmetic, a badge or a title. */
export function rewardArt(reward: ContractPay): string {
	if (reward.bonusXp > 0) {
		return MVM_CASH_IMAGE_URL;
	}
	const kind = paintedCosmetic(reward);
	if (kind) {
		return `${ITEM_ART}/${kind === "flare" ? "trail" : kind}.webp`;
	}
	if (reward.title && !(reward.badge || reward.cosmetic)) {
		return `${ITEM_ART}/title.webp`;
	}
	return `${ITEM_ART}/season-pass.webp`;
}

/** The icon of a token. The key is kind:tier:class-or-slot. */
export function tokenArt(key: string): string {
	const [, tier = "", identity = ""] = key.split(":");
	const known =
		identity in CLASS_ICON_URLS || identity in SLOT_ICON_URLS
			? identity
			: "soldier";
	return `${ITEM_ART}/token-${known}-${TOKEN_TIER_IDS.includes(tier) ? tier : "freelance"}.webp`;
}

const LOCAL_BADGE_ASSETS: Readonly<Record<string, string>> = {
	"Casual_Mode_Tier2.png": "/assets/tf2/casual-tier2.png",
	"Casual_Mode_Tier3.png": "/assets/tf2/casual-tier3.png",
	"Casual_Mode_Tier4.png": "/assets/tf2/casual-tier4.png",
	"Casual_Mode_Tier5.png": "/assets/tf2/casual-tier5.png",
	"Casual_Mode_Tier6.png": "/assets/tf2/casual-tier6.png",
	"Casual_Mode_Tier7.png": "/assets/tf2/casual-tier7.png",
	"Casual_Mode_Tier8.png": "/assets/tf2/casual-tier8.png",
};

/** The badge image we host ourselves, when we have it. */
export function localBadgeAsset(url: string): string {
	const filename = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
	return LOCAL_BADGE_ASSETS[filename] ?? url;
}

const numberFormatter = new Intl.NumberFormat("en-US");

export function formatNumber(value: number): string {
	return numberFormatter.format(value);
}

export function formatDuration(seconds: number): string {
	return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, "0")}`;
}

/** Time played, rounded: "45 min" under an hour, then whole hours. */
export function formatHours(seconds: number): string {
	if (seconds < 3600) {
		return `${Math.max(0, Math.round(seconds / 60))} min`;
	}
	return `${Math.floor(seconds / 3600).toLocaleString("en-US")} h`;
}

export function progressPercent(value: number, max: number): number {
	return Math.min(100, Math.round((value / Math.max(1, max)) * 100));
}

export type GlyphName =
	| PlaylistId
	| "bolt"
	| "check"
	| "lock"
	| "star"
	| "tab-contracts"
	| "tab-items"
	| "tab-loadout"
	| "tab-play"
	| "tab-records"
	| "tab-season"
	| "tab-stats"
	| "tab-store";

const GLYPHS: Readonly<Record<GlyphName, ReactNode>> = {
	blitz: <path d="M14.5 1.5 4.5 13.8h5.7L8.5 22.5l11-13.3h-6.1z" />,
	// The phone bar's Play button: a chunkier bolt than the Blitz coin's.
	bolt: <path d="M15.4 1 3.4 14.2h7.1L8.2 23 20.6 9.1h-7.3L16.6 1z" />,
	check: <path d="M9.2 16.6 4.8 12.2l-2 2 6.4 6.4L21.2 8.6l-2-2z" />,
	elite: (
		<path
			clipRule="evenodd"
			d="M12 2a8.5 8.5 0 0 0-5.2 15.2V20a2 2 0 0 0 2 2h6.4a2 2 0 0 0 2-2v-2.8A8.5 8.5 0 0 0 12 2zM8.7 14.3a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zm6.6 0a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zM11 19h2v-2.5h-2z"
			fillRule="evenodd"
		/>
	),
	escort: ESCORT_GLYPH,
	expeditions: (
		<>
			<path d="M3 3.5l9 6 9-6v4.2l-9 6-9-6z" />
			<path d="M3 10.8l9 6 9-6v4.2l-9 6-9-6z" />
		</>
	),
	gauntlet: GAUNTLET_GLYPH,
	invasion: INVASION_GLYPH,
	lock: (
		<path
			clipRule="evenodd"
			d="M7 10V7a5 5 0 0 1 10 0v3h1.5v11h-13V10zm2.5 0h5V7a2.5 2.5 0 0 0-5 0z"
			fillRule="evenodd"
		/>
	),
	missions: (
		<>
			<circle cx="10.5" cy="14.5" r="7.5" />
			<rect height="3.6" rx=".6" width="4.4" x="8.3" y="4.4" />
			<path d="M12.6 5.4c1.6-2.9 4.4-3.3 6.4-1.6l-1.3 1.5c-1.2-1-2.6-.8-3.5.9z" />
			<path d="M20.2 1.2l.5 1.7 1.7.5-1.7.5-.5 1.7-.5-1.7-1.7-.5 1.7-.5z" />
		</>
	),
	raid: RAID_GLYPH,
	star: (
		<path d="M12 1.8l3 6.7 7.3.8-5.5 4.9 1.6 7.2L12 17.7l-6.4 3.7 1.6-7.2L1.7 9.3 9 8.5z" />
	),
	// A ticket with its notches and tear line.
	"tab-contracts": (
		<path
			clipRule="evenodd"
			d="M2 5.5h20v4.2a2.3 2.3 0 0 0 0 4.6v4.2H2v-4.2a2.3 2.3 0 0 0 0-4.6zM14.4 8v2h1.4V8zm0 3v2h1.4v-2zm0 3v2h1.4v-2z"
			fillRule="evenodd"
		/>
	),
	// The backpack.
	"tab-items": (
		<path
			clipRule="evenodd"
			d="M9 5V4.2a3 3 0 0 1 6 0V5c2.4.9 4 3.1 4 5.8v8.7a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 19.5v-8.7C5 8.1 6.6 5.9 9 5zm1.8-.5h2.4v-.3a1.2 1.2 0 0 0-2.4 0zM8.3 13.5v4.2a1 1 0 0 0 1 1h5.4a1 1 0 0 0 1-1v-4.2zm0-3.3v1.6h7.4v-1.6z"
			fillRule="evenodd"
		/>
	),
	// A rocket, nose up.
	"tab-loadout": (
		<path
			clipRule="evenodd"
			d="M12 1.2c2.7 2.3 4 5.3 4 8.8v5.6l3.2 3.4v3.5h-4.4l-.9-1.7h-3.8l-.9 1.7H4.8V19l3.2-3.4V10c0-3.5 1.3-6.5 4-8.8zm0 6.1a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2z"
			fillRule="evenodd"
		/>
	),
	// The crosshair.
	"tab-play": (
		<path
			clipRule="evenodd"
			d="M10.6 1h2.8v2.7a8.4 8.4 0 0 1 6.9 6.9H23v2.8h-2.7a8.4 8.4 0 0 1-6.9 6.9V23h-2.8v-2.7a8.4 8.4 0 0 1-6.9-6.9H1v-2.8h2.7a8.4 8.4 0 0 1 6.9-6.9zm0 5.6a5.6 5.6 0 0 0-4 4h2.9v2.8H6.6a5.6 5.6 0 0 0 4 4v-2.9h2.8v2.9a5.6 5.6 0 0 0 4-4h-2.9v-2.8h2.9a5.6 5.6 0 0 0-4-4v2.9h-2.8z"
			fillRule="evenodd"
		/>
	),
	// A stopwatch: the run timer.
	"tab-records": (
		<>
			<path d="M9.2 1h5.6v2.4h-1.7v2h-2.2v-2H9.2z" />
			<path d="m17.6 5.2 1.7-1.6 2 2.1-1.7 1.6z" />
			<path
				clipRule="evenodd"
				d="M12 5a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 2.4a6.6 6.6 0 1 0 0 13.2 6.6 6.6 0 0 0 0-13.2zM10.9 9h2.2v5.6l-1.1 1.2-1.1-1.2z"
				fillRule="evenodd"
			/>
		</>
	),
	// A wrapped gift: the holiday event.
	"tab-season": (
		<>
			<path d="M2 8h9v4H2zm11 0h9v4h-9zM3.5 13.4H11V22H3.5zm9.5 0h7.5V22H13z" />
			<path d="M11.4 7.4C9.7 4.5 6.3 3.2 5.4 5.3c-.8 1.9 2.4 2.4 6 2.1zm1.2 0c1.7-2.9 5.1-4.2 6-2.1.8 1.9-2.4 2.4-6 2.1z" />
		</>
	),
	// A medal on its ribbon.
	"tab-stats": (
		<>
			<path d="M5.5 1h4.7l2.3 5.5-4.1 1.9zM18.5 1h-4.7l-1.1 2.6 1.7 4 1.2.8z" />
			<path
				clipRule="evenodd"
				d="M12 8.6a7.2 7.2 0 1 1 0 14.4 7.2 7.2 0 0 1 0-14.4zm0 2.9-1.3 2.8-3 .4 2.2 2.1-.5 3 2.6-1.5 2.6 1.5-.5-3 2.2-2.1-3-.4z"
				fillRule="evenodd"
			/>
		</>
	),
	// A price tag.
	"tab-store": (
		<path
			clipRule="evenodd"
			d="M2.5 2.5h9.3L22 12.7 12.7 22 2.5 11.8zm5 2.9a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2z"
			fillRule="evenodd"
		/>
	),
};

/** A filled glyph in TF2's emblem style. Never a line icon. */
export function Glyph({ name }: { name: GlyphName }) {
	return (
		<svg aria-hidden="true" viewBox="0 0 24 24">
			{GLYPHS[name]}
		</svg>
	);
}

/** The emblem coin. Every playlist uses the same coin; only the glyph changes. */
export function Coin({ glyph }: { glyph: GlyphName }) {
	return (
		<span className="rn-coin">
			<Glyph name={glyph} />
		</span>
	);
}

function fill(percent: number): CSSProperties {
	return { "--fill": `${percent}%` } as CSSProperties;
}

/** Progress. Gold is for XP and rank only; everything else is plain. */
export function Meter({
	gold = false,
	max,
	thin = false,
	value,
}: {
	gold?: boolean;
	max: number;
	thin?: boolean;
	value: number;
}) {
	const percent = progressPercent(value, max);
	let className = "rn-meter";
	if (gold) {
		className = thin ? "rn-xp rn-xp--thin" : "rn-xp";
	}
	return (
		<span
			aria-label={`${percent}% complete`}
			aria-valuemax={100}
			aria-valuemin={0}
			aria-valuenow={percent}
			className={className}
			role="progressbar"
			style={fill(percent)}
		>
			<i />
		</span>
	);
}

export function Stars({ stars }: { stars: number }) {
	return (
		<span
			aria-label={`${stars} out of 5 stars`}
			className="rn-stars"
			role="img"
		>
			{[1, 2, 3, 4, 5].map((value) => (
				<span className={value <= stars ? "is-on" : ""} key={value}>
					<Glyph name="star" />
				</span>
			))}
		</span>
	);
}

/** A long name with no spaces, such as Ctrl+Alt+Destruction, may wrap after
 * a plus, a dash or a slash instead of running out of its box. */
export function Breakable({ text }: { text: string }) {
	const parts = text.split(/(?<=[+\-/])/);
	return (
		<>
			{parts.map((part, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
				<span key={index}>
					{index > 0 ? <wbr /> : null}
					{part}
				</span>
			))}
		</>
	);
}

/** The tear-off stub of a contract slip: what it pays, in a word or two. */
export function SlipPay({ reward }: { reward: ContractPay }) {
	const name =
		reward.bonusXp > 0
			? `+${formatNumber(reward.bonusXp)} XP`
			: rewardName(reward);
	if (!name) {
		return null;
	}
	return (
		<span className="rn-slip__pay rn-slip__pay--art">
			<RewardIcon reward={reward} />
			<em>{name}</em>
		</span>
	);
}

/** The picture of what a contract pays: its item icon, or the badge medal. */
export function RewardIcon({ reward }: { reward: ContractPay }) {
	if (!paintedCosmetic(reward) && reward.badge && reward.bonusXp <= 0) {
		return <Medal badge={reward.badge} />;
	}
	return (
		// biome-ignore lint/performance/noImgElement: small local icon
		<img
			alt=""
			className="rn-medal"
			height={64}
			src={rewardArt(reward)}
			width={64}
		/>
	);
}

/** The short name under the picture: the item kind, the badge or the title. */
export function rewardName(reward: ContractPay): string {
	const kind = paintedCosmetic(reward);
	if (kind) {
		return kind === "flare" ? "Flare" : kind;
	}
	return reward.badge || reward.title;
}

/** Section heading with a rule and an optional note on the right. */
export function Rule({
	children,
	note,
}: {
	children: ReactNode;
	note?: ReactNode;
}) {
	return (
		<h2 className="rn-rule">
			{children}
			{note ? <small>{note}</small> : null}
		</h2>
	);
}

/** Shown on screens that hold personal data when nobody is signed in. */
export function AuthStrip({ what }: { what: string }) {
	return (
		<section
			aria-label="Steam account required"
			className="rn-auth"
			data-testid="auth-required-panel"
		>
			<div>
				<strong>Sign in to {what}</strong>
			</div>
			<SteamSignInButton />
		</section>
	);
}

export function EmptyState({
	children,
	title,
}: {
	children?: ReactNode;
	title: string;
}) {
	return (
		<div className="rn-empty">
			<strong>{title}</strong>
			{children ? <small>{children}</small> : null}
		</div>
	);
}

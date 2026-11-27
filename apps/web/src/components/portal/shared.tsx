"use client";

// Parts every screen shares: glyphs, the emblem coin, meters, stars, the
// sign-in strip, and the small text helpers.

import type { PlaylistId, WeaponSlot } from "@renown/game-data";
import type { CSSProperties, ReactNode } from "react";

import SteamSignInButton from "../steam-sign-in-button";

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
export const ROBOT_IMAGE_URL = "/assets/tf2/character-mvm-heavy.png";
export const KEY_ART_URL = "/assets/art/outpost-dusk.png";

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

export function progressPercent(value: number, max: number): number {
	return Math.min(100, Math.round((value / Math.max(1, max)) * 100));
}

export type GlyphName = PlaylistId | "check" | "lock" | "star";

const GLYPHS: Readonly<Record<GlyphName, ReactNode>> = {
	blitz: <path d="M14.5 1.5 4.5 13.8h5.7L8.5 22.5l11-13.3h-6.1z" />,
	check: <path d="M9.2 16.6 4.8 12.2l-2 2 6.4 6.4L21.2 8.6l-2-2z" />,
	elite: (
		<path
			clipRule="evenodd"
			d="M12 2a8.5 8.5 0 0 0-5.2 15.2V20a2 2 0 0 0 2 2h6.4a2 2 0 0 0 2-2v-2.8A8.5 8.5 0 0 0 12 2zM8.7 14.3a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zm6.6 0a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zM11 19h2v-2.5h-2z"
			fillRule="evenodd"
		/>
	),
	expeditions: (
		<>
			<path d="M3 3.5l9 6 9-6v4.2l-9 6-9-6z" />
			<path d="M3 10.8l9 6 9-6v4.2l-9 6-9-6z" />
		</>
	),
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
	star: (
		<path d="M12 1.8l3 6.7 7.3.8-5.5 4.9 1.6 7.2L12 17.7l-6.4 3.7 1.6-7.2L1.7 9.3 9 8.5z" />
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
export function SlipPay({
	reward,
}: {
	reward: { badge: string; bonusXp: number; cosmetic: string; title: string };
}) {
	if (reward.bonusXp > 0) {
		return (
			<span className="rn-slip__pay">
				+{formatNumber(reward.bonusXp)}
				<small>XP</small>
			</span>
		);
	}
	let kind = "";
	if (reward.cosmetic) {
		kind = "Cosmetic";
	} else if (reward.badge) {
		kind = "Badge";
	} else if (reward.title) {
		kind = "Title";
	}
	if (!kind) {
		return null;
	}
	return (
		<span className="rn-slip__pay">
			<small>Pays</small>
			<em>{kind}</em>
		</span>
	);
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

/** The first line of an inner screen: what it is for, and one number. */
export function Brief({
	children,
	label,
	value,
}: {
	children: ReactNode;
	label: string;
	value: string;
}) {
	return (
		<div className="rn-brief">
			<p className="rn-lede">{children}</p>
			<div className="rn-callout">
				<span>{label}</span>
				<strong>{value}</strong>
			</div>
		</div>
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
				<span>
					Everything public stays open. Your own progress is saved to your
					Steam account.
				</span>
			</div>
			<SteamSignInButton />
		</section>
	);
}

export function EmptyState({
	children,
	title,
}: {
	children: ReactNode;
	title: string;
}) {
	return (
		<div className="rn-empty">
			<strong>{title}</strong>
			<small>{children}</small>
		</div>
	);
}

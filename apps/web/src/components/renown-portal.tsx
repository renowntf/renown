"use client";

import { env } from "@renown/env/web";
import type {
	GameModeId,
	LeaderboardEntry,
	LeaderboardSnapshot,
	PlayerStats,
	PortalSnapshot,
	ShopItem,
	SpellId,
	SpellShopItem,
	StatKey,
	TokenKind,
	TokenRecipe,
	TokenTier,
	WeaponSlot,
} from "@renown/game-data";
import {
	findMapById,
	getPortalSnapshot,
	getSeasonLevelBadge,
	SPELLS,
	TOKEN_RECIPES,
} from "@renown/game-data";
import {
	BadgeCheck,
	BarChart3,
	Boxes,
	CircleDollarSign,
	Crosshair,
	HeartPulse,
	Infinity as InfinityIcon,
	LockKeyhole,
	Radio,
	Shield,
	ShoppingBag,
	Sparkles,
	Star,
	Swords,
	Target,
	Trophy,
	WandSparkles,
	Waves,
	Zap,
} from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";

import SteamSignInButton from "./steam-sign-in-button";

type PortalTab =
	| "portal"
	| "loadout"
	| "inventory"
	| "stats"
	| "contracts"
	| "shop";
type PassDialogKind = "duck" | "season";
type TokenInventory = Record<string, number>;
type InventoryFilter = "all" | "badges" | "spells" | "tokens";
type LoadoutClass =
	| "demoman"
	| "engineer"
	| "heavy"
	| "medic"
	| "pyro"
	| "scout"
	| "sniper"
	| "soldier"
	| "spy";

interface InventoryItem {
	detail: string;
	id: string;
	image: string;
	kind: Exclude<InventoryFilter, "all">;
	label: string;
	quality: string;
}

const LOADOUT_CLASSES = [
	{ id: "scout", image: "/assets/tf2/class-scout.png", label: "Scout" },
	{ id: "soldier", image: "/assets/tf2/class-soldier.png", label: "Soldier" },
	{ id: "pyro", image: "/assets/tf2/class-pyro.png", label: "Pyro" },
	{ id: "demoman", image: "/assets/tf2/class-demoman.png", label: "Demoman" },
	{ id: "heavy", image: "/assets/tf2/class-heavy.png", label: "Heavy" },
	{
		id: "engineer",
		image: "/assets/tf2/class-engineer.png",
		label: "Engineer",
	},
	{ id: "medic", image: "/assets/tf2/class-medic.png", label: "Medic" },
	{ id: "sniper", image: "/assets/tf2/class-sniper.png", label: "Sniper" },
	{ id: "spy", image: "/assets/tf2/class-spy.png", label: "Spy" },
] as const satisfies readonly {
	id: LoadoutClass;
	image: string;
	label: string;
}[];

const LOADOUT_SLOTS = [
	{ id: "primary", image: "/assets/tf2/slot-primary.png", label: "Primary" },
	{
		id: "secondary",
		image: "/assets/tf2/slot-secondary.png",
		label: "Secondary",
	},
	{ id: "melee", image: "/assets/tf2/slot-melee.png", label: "Melee" },
] as const satisfies readonly {
	id: WeaponSlot;
	image: string;
	label: string;
}[];

const LOADOUT_WEAPON_NAMES: Readonly<
	Record<LoadoutClass, Readonly<Record<WeaponSlot, string>>>
> = {
	demoman: {
		melee: "Bottle",
		primary: "Grenade Launcher",
		secondary: "Stickybomb Launcher",
	},
	engineer: { melee: "Wrench", primary: "Shotgun", secondary: "Pistol" },
	heavy: { melee: "Fists", primary: "Minigun", secondary: "Shotgun" },
	medic: { melee: "Bonesaw", primary: "Syringe Gun", secondary: "Medi Gun" },
	pyro: { melee: "Fire Axe", primary: "Flame Thrower", secondary: "Shotgun" },
	scout: { melee: "Bat", primary: "Scattergun", secondary: "Pistol" },
	sniper: { melee: "Kukri", primary: "Sniper Rifle", secondary: "SMG" },
	soldier: {
		melee: "Shovel",
		primary: "Rocket Launcher",
		secondary: "Shotgun",
	},
	spy: { melee: "Knife", primary: "Revolver", secondary: "Sapper" },
};

const LEADERBOARD_SCOPES = [
	"career",
	"mission",
	"season",
	"wave",
] as const satisfies readonly (keyof LeaderboardSnapshot)[];
type LeaderboardScope = (typeof LEADERBOARD_SCOPES)[number];

const LEADERBOARD_LABELS: Readonly<Record<LeaderboardScope, string>> = {
	career: "Career level",
	mission: "Mission clear time",
	season: "Season 0",
	wave: "Expedition waves",
};

const STAT_LABELS: Readonly<Record<StatKey, string>> = {
	assists: "Assists",
	backstabs: "Backstabs",
	bestWave: "Best wave",
	bombResets: "Bomb resets",
	bossDamage: "Boss damage",
	buildingsBuilt: "Buildings built",
	buildingsDestroyed: "Buildings broken",
	captures: "Captures",
	creditsCollected: "Credits secured",
	damage: "Damage dealt",
	damageTaken: "Damage taken",
	deaths: "Deaths",
	ducksEarned: "Ducks earned",
	giantsKilled: "Giants defeated",
	headshots: "Headshots",
	healing: "Healing",
	kills: "Kills",
	missionsCompleted: "Missions cleared",
	revives: "Mercs revived",
	robotsKilled: "Robots destroyed",
	sentryBustersDestroyed: "Busters stopped",
	tanksDestroyed: "Tanks destroyed",
	timePlayedSeconds: "Time played",
	wavesCleared: "Waves cleared",
};

const numberFormatter = new Intl.NumberFormat("en-US");
const MAP_HERO_IMAGE_URLS: Readonly<Record<string, string>> = {
	cp_badlands: "/assets/maps/cp_badlands.png",
	cp_foundry: "/assets/maps/cp_foundry.png",
	ctf_2fort: "/assets/maps/ctf_2fort.png",
	koth_viaduct: "/assets/maps/koth_viaduct.png",
	mvm_bigrock: "/assets/maps/mvm_bigrock.png",
	mvm_coaltown: "/assets/maps/mvm_coaltown.png",
	mvm_decoy: "/assets/maps/mvm_decoy.png",
	mvm_ghost_town: "/assets/maps/mvm_ghost_town.png",
	mvm_mannhattan: "/assets/maps/mvm_mannhattan.png",
	mvm_mannworks: "/assets/maps/mvm_mannworks.png",
	mvm_rottenburg: "/assets/maps/mvm_rottenburg.png",
	pl_upward: "/assets/maps/pl_upward.png",
};
const CLASS_TOKEN_ICON_URLS: Readonly<Record<string, string>> = {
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
const SLOT_TOKEN_ICON_URLS: Readonly<Record<WeaponSlot, string>> = {
	melee: "/assets/tf2/slot-melee.png",
	primary: "/assets/tf2/slot-primary.png",
	secondary: "/assets/tf2/slot-secondary.png",
};
const SPELLBOOK_IMAGE_URL = "/assets/tf2/spellbook.png";
const MVM_CASH_IMAGE_URL = "/assets/tf2/mvm-credits-large.png";
const DUCK_JOURNAL_IMAGE_URL = "/assets/tf2/duck-journal.png";
const AUSTRALIUM_BAR_IMAGE_URL = "/assets/tf2/australium-bar.png";
const ROBOT_CLASS_PORTRAIT_URL = "/assets/tf2/robot-class-portraits.png";
const LOCAL_BADGE_ASSETS: Readonly<Record<string, string>> = {
	"Casual_Mode_Tier2.png": "/assets/tf2/casual-tier2.png",
	"Casual_Mode_Tier3.png": "/assets/tf2/casual-tier3.png",
	"Casual_Mode_Tier4.png": "/assets/tf2/casual-tier4.png",
	"Casual_Mode_Tier5.png": "/assets/tf2/casual-tier5.png",
	"Casual_Mode_Tier6.png": "/assets/tf2/casual-tier6.png",
	"Casual_Mode_Tier7.png": "/assets/tf2/casual-tier7.png",
	"Casual_Mode_Tier8.png": "/assets/tf2/casual-tier8.png",
};

function formatNumber(value: number): string {
	return numberFormatter.format(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGameModeId(value: unknown): value is GameModeId {
	return value === "rift" || value === "expedition" || value === "aot";
}

function parseLeaderboardEntries(value: unknown): readonly LeaderboardEntry[] {
	if (!(isRecord(value) && Array.isArray(value.entries))) {
		return [];
	}
	return value.entries.flatMap((entry) => {
		if (
			!isRecord(entry) ||
			typeof entry.displayName !== "string" ||
			!entry.displayName.trim() ||
			typeof entry.rank !== "number" ||
			!Number.isInteger(entry.rank) ||
			entry.rank < 1 ||
			typeof entry.unit !== "string" ||
			!entry.unit.trim() ||
			typeof entry.value !== "number" ||
			!Number.isFinite(entry.value)
		) {
			return [];
		}
		const parsed: LeaderboardEntry = {
			displayName: entry.displayName,
			rank: entry.rank,
			unit: entry.unit,
			value: Math.max(0, entry.value),
		};
		if (typeof entry.mapId === "string") {
			parsed.mapId = entry.mapId;
		}
		if (isGameModeId(entry.mode)) {
			parsed.mode = entry.mode;
		}
		return [parsed];
	});
}

function localBadgeAsset(url: string): string {
	const filename = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
	return LOCAL_BADGE_ASSETS[filename] ?? url;
}

function formatDuration(seconds: number): string {
	return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, "0")}`;
}

function playerFacingText(value: string): string {
	return value
		.replace(/\bmvm_[a-z0-9_]+\b/gi, "this map")
		.replace(/\bpopulation file\b/gi, "route");
}

function playerFacingReward(value: string): string {
	const mapMatch = value.match(/^mvm_([a-z0-9_]+?)-(.*)$/i);
	if (mapMatch) {
		const map = findMapById(`mvm_${mapMatch[1]}`);
		const name = mapMatch[2]
			.replaceAll("-", " ")
			.replace(/\b\w/g, (letter) => letter.toUpperCase());
		return `${name}${map ? ` · ${map.label}` : ""}`;
	}
	return value.replaceAll("-", " ");
}

function rewardSummary(reward: {
	bonusXp: number;
	cosmetic: string;
	badge: string;
	title: string;
}): string {
	return (
		[
			reward.bonusXp > 0 ? `+${formatNumber(reward.bonusXp)} XP` : null,
			reward.cosmetic ? playerFacingReward(reward.cosmetic) : null,
			reward.badge || null,
			reward.title || null,
		]
			.filter((value): value is string => value !== null)
			.join(" · ") || "Profile cosmetic"
	);
}
function tokenKey(kind: TokenKind, tier: TokenTier, identity: string): string {
	return `${kind}:${tier}:${identity.toLowerCase().replaceAll(" ", "-")}`;
}
function tokenIdentity(recipe: TokenRecipe): string {
	return recipe.kind === "class"
		? recipe.className
		: (recipe.slot ?? "primary");
}
function progressPercent(value: number, max: number): number {
	return Math.min(100, Math.round((value / Math.max(1, max)) * 100));
}

function ProgressBar({ value, max }: { value: number; max: number }) {
	return (
		<div
			aria-label={`${progressPercent(value, max)}% complete`}
			aria-valuemax={100}
			aria-valuemin={0}
			aria-valuenow={progressPercent(value, max)}
			className="progress-track"
			role="progressbar"
		>
			<span
				className="progress-fill"
				style={{ width: `${progressPercent(value, max)}%` }}
			/>
		</div>
	);
}

function StarRating({
	stars,
	compact = false,
}: {
	stars: number;
	compact?: boolean;
}) {
	return (
		<span
			aria-label={`${stars} out of 5 stars`}
			className={`star-rating ${compact ? "star-rating--compact" : ""}`}
			role="img"
		>
			{[1, 2, 3, 4, 5].map((value) => (
				<Star
					aria-hidden="true"
					className={value <= stars ? "is-filled" : ""}
					key={value}
				/>
			))}
		</span>
	);
}

function ModeGlyph({ mode }: { mode: GameModeId }) {
	if (mode === "rift") {
		return <Zap aria-hidden="true" />;
	}
	if (mode === "expedition") {
		return <InfinityIcon aria-hidden="true" />;
	}
	return <Crosshair aria-hidden="true" />;
}

function ContractRow({
	title,
	description,
	progress,
	goal,
	reward,
	accent,
	showProgress = true,
}: {
	title: string;
	description: string;
	progress: number;
	goal: number;
	reward: { bonusXp: number; cosmetic: string; badge: string; title: string };
	accent?: string;
	showProgress?: boolean;
}) {
	return (
		<article
			className="contract-row"
			style={accent ? { borderLeftColor: accent } : undefined}
		>
			<div className="contract-row__icon">
				<Target aria-hidden="true" />
			</div>
			<div className="contract-row__copy">
				<div className="eyebrow">CONTRACT</div>
				<h3>{title}</h3>
				<p>{playerFacingText(description)}</p>
				{showProgress ? (
					<ProgressBar max={goal} value={progress} />
				) : (
					<small className="contract-row__private-progress">
						Sign in to track progress
					</small>
				)}
			</div>
			<div className="contract-row__meta">
				<span>
					{showProgress
						? `${formatNumber(progress)}/${formatNumber(goal)}`
						: "PRIVATE"}
				</span>
				<small>{rewardSummary(reward)}</small>
			</div>
		</article>
	);
}

function AuthRequiredPanel({
	compact = false,
	surface,
}: {
	compact?: boolean;
	surface: string;
}) {
	return (
		<section
			aria-label="Steam account required"
			className={`panel auth-required-panel ${compact ? "auth-required-panel--compact" : ""}`}
			data-testid="auth-required-panel"
		>
			<div aria-hidden="true" className="auth-required-panel__sigil">
				<Radio />
			</div>
			<div className="auth-required-panel__copy">
				<div className="eyebrow">STEAM ACCOUNT REQUIRED</div>
				<h2>Sign in to {surface}</h2>
				<p>
					Your public operation board stays open. Sign in with Steam to save and
					use your personal Renown data.
				</p>
			</div>
			<SteamSignInButton className="auth-required-panel__button" />
		</section>
	);
}

function PassDialog({
	authenticated,
	kind,
	onClose,
	snapshot,
}: {
	authenticated: boolean;
	kind: PassDialogKind;
	onClose: () => void;
	snapshot: PortalSnapshot;
}) {
	const isSeason = kind === "season";
	const personalLevel = authenticated
		? isSeason
			? snapshot.progression.seasonPassLevel
			: snapshot.progression.duckPassLevel
		: null;
	const maxLevel = isSeason
		? snapshot.progression.seasonPassMaxLevel
		: snapshot.progression.duckPassMaxLevel;
	const currentLevel = personalLevel ?? 0;
	return (
		<div className="pass-dialog-backdrop">
			<button
				aria-label="Close battle pass dialog"
				className="pass-dialog-backdrop__close"
				onClick={onClose}
				type="button"
			/>
			<section aria-modal="true" className="pass-dialog" role="dialog">
				<div className="pass-dialog__bar">
					<span>RENOWN.TF / {isSeason ? "SEASON 0 PASS" : "DUCK PASS"}</span>
					<button onClick={onClose} type="button">
						MAIN MENU
					</button>
				</div>
				<div className="pass-dialog__body">
					<div className="pass-dialog__heading">
						<div>
							<div className="eyebrow">
								{isSeason ? "SEASON 0 · 100 LEVELS" : "SKILLED PASS · DUCKS"}
							</div>
							<h1>{isSeason ? "Battle Pass" : "Duck Pass"}</h1>
							<p>
								{isSeason
									? "See the exact free and premium cosmetic reward at every level."
									: "Fast clears turn earned ducks into skill-track rewards."}
							</p>
						</div>
						<div className="pass-dialog__level">
							<span>{authenticated ? "LEVEL" : "ACCOUNT"}</span>
							<strong>
								{authenticated ? `${currentLevel}/${maxLevel}` : "SIGN IN"}
							</strong>
							{authenticated ? (
								<ProgressBar max={maxLevel} value={currentLevel} />
							) : (
								<small>
									Personal progress is private to your Steam account.
								</small>
							)}
						</div>
					</div>
					{authenticated ? null : (
						<AuthRequiredPanel compact surface="track pass progress" />
					)}
					{isSeason ? (
						<section
							aria-label="Season 0 reward track"
							className="battle-pass-list"
						>
							<div className="battle-pass-list__labels">
								<span>LEVEL</span>
								<span>FREE TRACK</span>
								<span>PREMIUM TRACK</span>
							</div>
							{snapshot.seasonPassRewards.map((reward) => (
								<div
									className={`battle-pass-row ${reward.level === personalLevel ? "is-current" : ""} ${personalLevel !== null && reward.level < personalLevel ? "is-earned" : ""}`}
									key={reward.level}
								>
									<strong>{String(reward.level).padStart(2, "0")}</strong>
									<span>
										<small>{reward.free.kind.toUpperCase()}</small>
										{reward.free.label}
									</span>
									<span>
										<small>{reward.premium.kind.toUpperCase()}</small>
										{reward.premium.label}
									</span>
								</div>
							))}
						</section>
					) : (
						<section
							aria-label="Duck Pass reward track"
							className="duck-pass-detail-list"
						>
							{snapshot.duckPassRewards.map((reward) => (
								<div
									className={`duck-pass-detail-row ${reward.level === personalLevel ? "is-current" : ""} ${personalLevel !== null && reward.level < personalLevel ? "is-earned" : ""}`}
									key={reward.level}
								>
									<strong>{String(reward.level).padStart(2, "0")}</strong>
									<span>{reward.ducksRequired} DUCKS</span>
									<b>{reward.reward}</b>
								</div>
							))}
						</section>
					)}
				</div>
			</section>
		</div>
	);
}

function RotationCountdown({ resetHourUtc = 0 }: { resetHourUtc?: number }) {
	const [remaining, setRemaining] = useState(0);
	useEffect(() => {
		function update() {
			const now = new Date();
			const next = new Date(now);
			next.setUTCHours(resetHourUtc, 0, 0, 0);
			if (next.getTime() <= now.getTime()) {
				next.setUTCDate(next.getUTCDate() + 1);
			}
			setRemaining(Math.max(0, next.getTime() - now.getTime()));
		}
		update();
		const interval = window.setInterval(update, 1000);
		return () => window.clearInterval(interval);
	}, [resetHourUtc]);
	const totalSeconds = Math.floor(remaining / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	return (
		<div
			aria-label="Time until the next daily rotation"
			className="rotation-countdown"
			role="timer"
		>
			<span>NEXT ROTATION</span>
			<strong>
				{String(hours).padStart(2, "0")}:{String(minutes).padStart(2, "0")}:
				{String(seconds).padStart(2, "0")}
			</strong>
			<small>UTC</small>
		</div>
	);
}

function rotationId(
	rotation:
		| PortalSnapshot["dailyExpeditions"][number]
		| PortalSnapshot["weeklyMissions"][number]
): string {
	if (rotation.aotRoute) {
		return rotation.aotRoute.id;
	}
	return "contract" in rotation ? rotation.contract.id : rotation.mission.id;
}

type RotationOffer =
	| PortalSnapshot["dailyExpeditions"][number]
	| PortalSnapshot["weeklyMissions"][number];

function RotationOfferBoard({
	mode,
	onRouteChange,
	onModeChange,
	onQueue,
	queueState,
	selectedRouteId,
	snapshot,
}: {
	mode: GameModeId;
	onModeChange: (mode: GameModeId) => void;
	onRouteChange: (routeId: string) => void;
	onQueue: () => void;
	queueState: boolean;
	selectedRouteId: string | null;
	snapshot: PortalSnapshot;
}) {
	const expeditions = snapshot.dailyExpeditions;
	const missions = snapshot.weeklyMissions;
	const allMissions = [snapshot.dailyMission, ...missions];
	const selectedExpedition = expeditions.find(
		(rotation) => rotationId(rotation) === selectedRouteId
	);
	const selectedMission = allMissions.find(
		(rotation) => rotationId(rotation) === selectedRouteId
	);
	const selected =
		selectedExpedition ??
		selectedMission ??
		(mode === "expedition" ? expeditions[0] : snapshot.dailyMission) ??
		snapshot.dailyMission;
	const selectedContract =
		"contract" in selected ? selected.contract : selected.mission;
	const selectedId = rotationId(selected);
	const selectedTitle =
		selected.mode === "expedition"
			? selected.map.label
			: (selected.aotRoute?.label ?? selectedContract.title);
	const selectedDescription = playerFacingText(
		selected.aotRoute?.description ?? selectedContract.description
	);
	const selectedImage =
		MAP_HERO_IMAGE_URLS[selected.map.id] ?? MAP_HERO_IMAGE_URLS.mvm_mannworks;
	const activeMercs = snapshot.activity.reduce(
		(total, server) => total + server.players,
		0
	);
	const mercCapacity = snapshot.activity.reduce(
		(total, server) => total + server.maxPlayers,
		0
	);
	const openSlots = snapshot.activity.reduce(
		(total, server) => total + Math.max(0, server.maxPlayers - server.players),
		0
	);
	const starRequirement =
		selected.mode === "expedition"
			? "Go deeper to earn more stars"
			: `1★ clear · 5★ fastest ${selected.aotRoute?.waves ?? 8}-wave time`;
	function choose(rotation: RotationOffer, nextMode: GameModeId) {
		onModeChange(nextMode);
		onRouteChange(rotationId(rotation));
	}
	function offerTitle(offer: RotationOffer): string {
		if (offer.mode === "expedition") {
			return offer.map.label;
		}
		return (
			offer.aotRoute?.label ??
			("mission" in offer ? offer.mission.title : offer.contract.title)
		);
	}
	function offerSubtitle(offer: RotationOffer): string {
		const waves = offer.aotRoute?.waves ?? 8;
		return offer.mode === "expedition"
			? "Infinite waves"
			: `${waves} waves · ${offer.map.label}`;
	}
	function renderOfferCard(
		offer: RotationOffer,
		label: string,
		index: number,
		nextMode: GameModeId
	) {
		const offerId = rotationId(offer);
		const image =
			MAP_HERO_IMAGE_URLS[offer.map.id] ?? MAP_HERO_IMAGE_URLS.mvm_mannworks;
		return (
			<button
				aria-pressed={selectedId === offerId}
				className={`rotation-offer-card rotation-offer-card--${offer.mode === "expedition" ? "expedition" : "mission"} ${selectedId === offerId ? "is-selected" : ""}`}
				key={`${offerId}-${index}`}
				onClick={() => choose(offer, nextMode)}
				type="button"
			>
				<Image
					alt=""
					className="rotation-offer-card__image"
					fill
					sizes="(max-width: 760px) 80vw, 220px"
					src={image}
				/>
				<span className="rotation-offer-card__shade" />
				<span className="rotation-offer-card__copy">
					<small>{label}</small>
					<strong>{offerTitle(offer)}</strong>
					<span>{offerSubtitle(offer)}</span>
				</span>
			</button>
		);
	}
	return (
		<section
			aria-label="Daily and weekly operation offers"
			className="panel rotation-offer-panel rotation-browser"
			data-testid="rotation-offer-board"
		>
			<div className="rotation-browser__hero">
				<Image
					alt=""
					className="rotation-browser__hero-image"
					fill
					priority
					sizes="(max-width: 760px) 100vw, 1080px"
					src={selectedImage}
				/>
				<div className="rotation-browser__hero-shade" />
				<div className="rotation-browser__hero-topline">
					<span
						className={`rotation-browser__mode rotation-browser__mode--${selected.mode}`}
					>
						<ModeGlyph mode={selected.mode} />
						{selected.mode === "expedition" ? "EXPEDITION" : "MISSION"}
					</span>
					<span className="rotation-browser__season">
						SEASON 0 · OPERATION BOARD
					</span>
				</div>
				<div className="rotation-browser__hero-copy">
					<span className="eyebrow">
						{selected.mode === "expedition"
							? "TODAY'S EXPEDITION"
							: "OPERATION 0 · ROTATION LIVE"}
					</span>
					<h2>{selectedTitle}</h2>
					<p>{selectedDescription}</p>
					<div className="rotation-browser__facts">
						<span>{selected.map.label}</span>
						<span>
							{selected.mode === "expedition"
								? "∞ waves"
								: `${selected.aotRoute?.waves ?? 8} waves`}
						</span>
						<span>
							<Star aria-hidden="true" /> {starRequirement}
						</span>
					</div>
				</div>
			</div>
			<div className="rotation-browser__body">
				<div className="rotation-browser__section-head">
					<div>
						<div className="eyebrow">CHOOSE YOUR OPERATION</div>
						<h3>Available today and this week</h3>
					</div>
					<span className="section-counter">CLICK A CARD TO VIEW DETAILS</span>
				</div>
				<div className="rotation-offer-section rotation-offer-section--rail">
					<div className="eyebrow">TODAY · EXPEDITIONS</div>
					<div className="rotation-offer-grid">
						{expeditions.map((offer, index) =>
							renderOfferCard(
								offer,
								`EXPEDITION 0${index + 1}`,
								index,
								"expedition"
							)
						)}
					</div>
				</div>
				<div className="rotation-offer-section rotation-offer-section--rail">
					<div className="eyebrow">TODAY · MISSION</div>
					<div className="rotation-offer-grid rotation-offer-grid--daily">
						{renderOfferCard(snapshot.dailyMission, "DAILY MISSION", 0, "rift")}
					</div>
				</div>
				<div className="rotation-offer-section rotation-offer-section--rail">
					<div className="eyebrow">
						THIS WEEK · {Math.min(5, missions.length)} MISSIONS
					</div>
					<div className="rotation-offer-grid rotation-offer-grid--weekly">
						{missions
							.slice(0, 5)
							.map((offer, index) =>
								renderOfferCard(offer, `WEEKLY 0${index + 1}`, index, "rift")
							)}
					</div>
				</div>
				<section
					aria-label="Selected operation details"
					className="rotation-selection"
					data-testid="rotation-selection"
				>
					<div className="rotation-selection__title">
						<div className="eyebrow">
							SELECTED{" "}
							{selected.mode === "expedition" ? "EXPEDITION" : "MISSION"}
						</div>
						<h3>{selectedTitle}</h3>
						<p>{selected.map.label}</p>
					</div>
					<div className="rotation-selection__fact">
						<span>STAR REQUIREMENT</span>
						<strong>{starRequirement}</strong>
					</div>
					<div className="rotation-selection__fact">
						<span>CONTRACT</span>
						<strong>{selectedContract.title}</strong>
						<small>{playerFacingText(selectedContract.description)}</small>
					</div>
					<div className="rotation-selection__fact">
						<span>REWARD</span>
						<strong>{rewardSummary(selectedContract.reward)}</strong>
					</div>
					<div className="rotation-selection__action">
						<span className="eyebrow">SERVER STATUS</span>
						<strong>
							{snapshot.activity.length > 0
								? `${activeMercs}/${mercCapacity} mercs · ${openSlots} slots open`
								: "NO SERVERS ONLINE"}
						</strong>
						<button
							className={`queue-button ${queueState ? "is-queued" : ""}`}
							data-testid="queue-button"
							onClick={onQueue}
							type="button"
						>
							{queueState ? "CANCEL SEARCH" : "FIND MATCH"}
						</button>
					</div>
				</section>
			</div>
		</section>
	);
}

function PortalView({
	onRouteChange,
	snapshot,
	mode,
	onModeChange,
	selectedRouteId,
	queueState,
	onQueue,
}: {
	snapshot: PortalSnapshot;
	mode: GameModeId;
	onModeChange: (mode: GameModeId) => void;
	onRouteChange: (routeId: string) => void;
	queueState: boolean;
	onQueue: () => void;
	selectedRouteId: string | null;
}) {
	return (
		<div className="portal-screen">
			<div className="page-heading">
				<div>
					<h1>Operations</h1>
				</div>
				<RotationCountdown
					resetHourUtc={snapshot.operationConfig.dailyResetHourUtc}
				/>
			</div>
			{snapshot.featuredEvent.multiplier > 1 ? (
				<section
					aria-label="Featured random bonus event"
					className="panel event-banner"
				>
					<div className="event-banner__signal">
						<Sparkles aria-hidden="true" />
						<span>LIVE EVENT</span>
					</div>
					<div className="event-banner__copy">
						<strong>
							{snapshot.featuredEvent.label} ·{" "}
							{snapshot.featuredEvent.multiplier}x XP
						</strong>
						<span>{snapshot.featuredEvent.description}</span>
					</div>
					<div className="event-banner__meta">
						<small>
							{snapshot.featuredEvent.mode === "rift"
								? "MISSION"
								: snapshot.featuredEvent.mode.toUpperCase()}
						</small>
						<strong>
							{findMapById(snapshot.featuredEvent.mapId)?.label ??
								snapshot.featuredEvent.mapId}
						</strong>
						<span>
							{snapshot.progression.weeklyBoostUnlocked
								? "2x bank unlocked"
								: `Daily streak ${snapshot.progression.weeklyDailyStreak}/${snapshot.progression.weeklyDailyStreakGoal}`}{" "}
							· ends {snapshot.featuredEvent.endsAt.slice(11, 16)} UTC
						</span>
					</div>
				</section>
			) : null}
			<RotationOfferBoard
				mode={mode}
				onModeChange={onModeChange}
				onQueue={onQueue}
				onRouteChange={onRouteChange}
				queueState={queueState}
				selectedRouteId={selectedRouteId}
				snapshot={snapshot}
			/>
		</div>
	);
}

function SpellSlotPanel({ snapshot }: { snapshot: PortalSnapshot }) {
	const [equipped, setEquipped] = useState(snapshot.profile.equippedSpell);
	const owned = new Set(snapshot.profile.spellTokens);
	function equip(spellId: SpellId) {
		if (!owned.has(spellId)) {
			toast.error("Find that spell token first");
			return;
		}
		setEquipped(spellId);
		toast.success(
			`Equipped ${SPELLS.find((spell) => spell.id === spellId)?.label ?? spellId}`
		);
	}
	return (
		<section className="panel spell-panel">
			<div className="section-heading">
				<div>
					<div className="eyebrow">HALLOWEEN SYSTEM · ALL MAPS</div>
					<h2>One spell slot</h2>
				</div>
				<span className="section-counter">
					{equipped ? "EQUIPPED" : "EMPTY"}
				</span>
			</div>
			<p>
				Spell pickups are enabled on every map. Find spell tokens during an
				operation, then equip exactly one type at a time.
			</p>
			<div className="spell-equipped">
				<WandSparkles aria-hidden="true" />
				<div>
					<strong>
						{SPELLS.find((spell) => spell.id === equipped)?.label ??
							"No spell equipped"}
					</strong>
					<small>
						{equipped
							? "Action slot ready"
							: "Choose a spell from the Store to equip it"}
					</small>
				</div>
			</div>
			<div className="spell-list">
				{SPELLS.map((spell) => (
					<button
						className={`spell-choice ${spell.id === equipped ? "is-equipped" : ""} ${owned.has(spell.id) ? "is-owned" : ""}`}
						key={spell.id}
						onClick={() => equip(spell.id)}
						type="button"
					>
						<span>
							{owned.has(spell.id) ? (
								<BadgeCheck aria-hidden="true" />
							) : (
								<LockKeyhole aria-hidden="true" />
							)}
						</span>
						<strong>{spell.label}</strong>
						<small>{spell.effect}</small>
					</button>
				))}
			</div>
		</section>
	);
}

function LoadoutView({
	authenticated,
	snapshot,
	inventory,
	onInventoryChange,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
	inventory: TokenInventory;
	onInventoryChange: (inventory: TokenInventory) => void;
}) {
	const [selectedClass, setSelectedClass] = useState<LoadoutClass>("soldier");
	const selectedClassDefinition = LOADOUT_CLASSES.find(
		(entry) => entry.id === selectedClass
	);
	if (!selectedClassDefinition) {
		return null;
	}
	const classToken: TokenRecipe = {
		className: selectedClassDefinition.label,
		effect: `Extend ${selectedClassDefinition.label} MvM class upgrades`,
		id: `${selectedClass}-class-token`,
		inputCount: 20,
		kind: "class",
		label: `${selectedClassDefinition.label} class token`,
		slot: null,
		sourceTier: "freelance",
		targetTier: "mercenary",
		weaponName: `${selectedClassDefinition.label} class upgrade`,
	};
	function craft(recipe: TokenRecipe) {
		const source = tokenKey(
			recipe.kind,
			recipe.sourceTier,
			tokenIdentity(recipe)
		);
		const target = tokenKey(
			recipe.kind,
			recipe.targetTier,
			tokenIdentity(recipe)
		);
		const available = inventory[source] ?? 0;
		if (available < recipe.inputCount) {
			toast.error(`Need ${recipe.inputCount} ${recipe.sourceTier} tokens`);
			return;
		}
		onInventoryChange({
			...inventory,
			[source]: available - recipe.inputCount,
			[target]: (inventory[target] ?? 0) + 1,
		});
		toast.success(`${recipe.label} upgraded to ${recipe.targetTier}`);
	}
	const classSource = tokenKey(
		classToken.kind,
		classToken.sourceTier,
		tokenIdentity(classToken)
	);
	const classAvailable = inventory[classSource] ?? 0;
	return (
		<div className="content-stack">
			<div className="page-heading">
				<div>
					<div className="eyebrow eyebrow--accent">CHARACTER / LOADOUT</div>
					<h1>Loadout</h1>
					<p>
						Choose a merc, inspect the three weapon slots, and manage Renown
						extensions.
					</p>
				</div>
				<div className="heading-callout">
					<span>ACTIVE CLASS</span>
					<strong>{selectedClassDefinition.label}</strong>
					<small>Stock weapons plus earned Renown upgrades.</small>
				</div>
			</div>
			{authenticated ? null : <AuthRequiredPanel surface="use your Loadout" />}
			<section
				aria-label="TF2-style character loadout"
				className="panel tf2-loadout-shell"
				data-testid="loadout-shell"
			>
				<div
					aria-label="Choose class"
					className="tf2-loadout-class-tabs"
					role="tablist"
				>
					{LOADOUT_CLASSES.map((entry) => (
						<button
							aria-selected={entry.id === selectedClass}
							className={entry.id === selectedClass ? "is-active" : ""}
							key={entry.id}
							onClick={() => setSelectedClass(entry.id)}
							role="tab"
							type="button"
						>
							<Image
								alt=""
								height={44}
								src={entry.image}
								unoptimized
								width={44}
							/>
							<span>{entry.label}</span>
						</button>
					))}
				</div>
				<div className="tf2-loadout-layout">
					<div className="tf2-loadout-character">
						<div className="tf2-loadout-character__portrait">
							<Image
								alt={`${selectedClassDefinition.label} class token`}
								height={220}
								src={selectedClassDefinition.image}
								unoptimized
								width={220}
							/>
						</div>
						<div className="tf2-loadout-character__identity">
							<div className="eyebrow">ACTIVE MERC</div>
							<h2>{selectedClassDefinition.label}</h2>
							<p>Loadout 1 / Renown operation kit</p>
						</div>
					</div>
					<div className="tf2-loadout-slots">
						<div className="tf2-loadout-slots__heading">
							<div>
								<div className="eyebrow">WEAPON SLOTS</div>
								<h2>{selectedClassDefinition.label} equipment</h2>
							</div>
							<span>3 SLOTS</span>
						</div>
						<div className="tf2-loadout-slot-grid">
							{LOADOUT_SLOTS.map((slot) => {
								const recipe = TOKEN_RECIPES.find(
									(entry) =>
										entry.slot === slot.id &&
										entry.className.toLowerCase() === selectedClass
								);
								const available = recipe
									? (inventory[
											tokenKey(
												recipe.kind,
												recipe.sourceTier,
												tokenIdentity(recipe)
											)
										] ?? 0)
									: 0;
								return (
									<article className="tf2-loadout-slot" key={slot.id}>
										<div className="tf2-loadout-slot__image">
											<Image
												alt=""
												height={82}
												src={slot.image}
												unoptimized
												width={82}
											/>
										</div>
										<div className="tf2-loadout-slot__copy">
											<span>{slot.label.toUpperCase()}</span>
											<strong>
												{LOADOUT_WEAPON_NAMES[selectedClass][slot.id]}
											</strong>
											<small>
												{recipe ? "Renown extension available" : "Stock weapon"}
											</small>
										</div>
										<div className="tf2-loadout-slot__state">
											<strong>
												{available > 0
													? `${formatNumber(available)} READY`
													: "STOCK"}
											</strong>
											{recipe ? (
												<button
													className="small-action"
													disabled={available < recipe.inputCount}
													onClick={() => craft(recipe)}
													type="button"
												>
													Upgrade
												</button>
											) : null}
										</div>
									</article>
								);
							})}
						</div>
					</div>
				</div>
				<div className="tf2-loadout-bottom">
					<div className="tf2-loadout-class-token">
						<div className="tf2-loadout-class-token__image">
							<Image
								alt=""
								height={58}
								src={selectedClassDefinition.image}
								unoptimized
								width={58}
							/>
						</div>
						<div>
							<div className="eyebrow">CLASS TOKEN</div>
							<strong>{classToken.label}</strong>
							<small>20 Freelance tokens upgrade this class lane.</small>
						</div>
						<span>
							{classAvailable > 0
								? `${formatNumber(classAvailable)} READY`
								: "LOCKED"}
						</span>
						<button
							className="small-action"
							disabled={classAvailable < classToken.inputCount}
							onClick={() => craft(classToken)}
							type="button"
						>
							Upgrade
						</button>
					</div>
					<div className="tf2-loadout-note">
						<div className="eyebrow">LOADOUT RULE</div>
						<strong>MvM cash stays in the match.</strong>
						<small>
							Renown tokens extend a slot permanently. They never replace normal
							station upgrades.
						</small>
					</div>
				</div>
			</section>
			<SpellSlotPanel snapshot={snapshot} />
		</div>
	);
}

function ShopItemVisual({ item }: { item: ShopItem }) {
	if (item.kind === "australium") {
		return (
			<Image
				alt=""
				className="shop-card__visual-image shop-card__visual-image--bars"
				height={82}
				src={AUSTRALIUM_BAR_IMAGE_URL}
				unoptimized
				width={116}
			/>
		);
	}
	if (item.kind === "season-pass") {
		return (
			<Image
				alt=""
				className="shop-card__visual-image shop-card__visual-image--badge"
				height={84}
				src="/assets/tf2/casual-tier6.png"
				unoptimized
				width={116}
			/>
		);
	}
	if (item.id.includes("trail")) {
		return <Waves aria-hidden="true" className="shop-card__visual-icon" />;
	}
	if (item.id.includes("aura")) {
		return <Sparkles aria-hidden="true" className="shop-card__visual-icon" />;
	}
	if (item.id.includes("sheen")) {
		return <Zap aria-hidden="true" className="shop-card__visual-icon" />;
	}
	return <Shield aria-hidden="true" className="shop-card__visual-icon" />;
}

function ShopView({
	authenticated,
	ownedSpellItems,
	onBuySpell,
	onSpellSlotChange,
	snapshot,
	spellSlot,
	spellShards,
}: {
	authenticated: boolean;
	ownedSpellItems: ReadonlySet<string>;
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => void;
	onSpellSlotChange: (slot: WeaponSlot) => void;
	snapshot: PortalSnapshot;
	spellSlot: WeaponSlot;
	spellShards: number;
}) {
	async function purchase(slug: string) {
		if (!authenticated) {
			toast.error("Sign in with Steam to use Mann Co.");
			return;
		}
		try {
			await authClient.checkout({ slug });
		} catch {
			toast.error("Polar checkout is not configured on this server yet");
		}
	}
	return (
		<div className="content-stack">
			<div className="page-heading">
				<div>
					<div className="eyebrow eyebrow--accent">STORE</div>
					<h1>Shop</h1>
					<p>
						Australium Bars are premium currency for cosmetics and access.
						Nothing in this lane grants combat power.
					</p>
				</div>
				<div className="heading-callout">
					<span>{authenticated ? "PREMIUM BALANCE" : "PUBLIC CATALOG"}</span>
					<strong>{authenticated ? "0 AU bars" : "COSMETICS ONLY"}</strong>
					<small>Purchase in Mann Co. · cosmetic lane</small>
				</div>
			</div>
			{authenticated ? null : <AuthRequiredPanel surface="buy from Mann Co." />}
			<section className="panel shop-feature">
				<div className="shop-feature__copy">
					<span className="eyebrow">SUBSCRIPTION PASS</span>
					<h2>More contracts, more style.</h2>
					<p>
						The Renown Pass adds six extra season contract slots, a monthly
						title, and a cosmetic premium track. It never grants tokens, MvM
						upgrades, or combat stats.
					</p>
					<button
						className="queue-button"
						onClick={() => purchase("renown-pass")}
						type="button"
					>
						<Sparkles aria-hidden="true" /> Get Renown Pass · $9 / month{" "}
					</button>
				</div>
				<div className="shop-feature__seal">
					<span>R</span>
					<small>
						PASS
						<br />
						01
					</small>
				</div>
			</section>
			<section className="panel spell-free-shop">
				<div className="section-heading">
					<div>
						<div className="eyebrow">FREE ARMORY · EARNED CURRENCY</div>
						<h2>Spell imprints</h2>
					</div>
					{authenticated ? (
						<span className="spell-shard-balance">
							{formatNumber(spellShards)} SHARDS
						</span>
					) : (
						<span className="spell-shard-balance">STEAM ACCOUNT</span>
					)}
				</div>
				<p className="spell-free-shop__intro">
					Earn Spell Shards from career and Season 0 level-ups. Use them to
					apply one Halloween spell attribute—or the cosmetic gold-on-kill
					finish—to a weapon lane. This catalog never charges Australium Bars.
				</p>
				<fieldset
					aria-label="Weapon lane for the next spell imprint"
					className="spell-shop-slots"
				>
					<span className="eyebrow">IMPRINT LANE</span>
					{(["primary", "secondary", "melee"] as const).map((slot) => (
						<button
							className={spellSlot === slot ? "is-active" : ""}
							key={slot}
							onClick={() => onSpellSlotChange(slot)}
							type="button"
						>
							{slot}
						</button>
					))}
					<small>Golden finish is melee-only.</small>
				</fieldset>
				<div className="spell-shop-grid">
					{snapshot.spellShop.map((item) => (
						<article className="spell-shop-card" key={item.id}>
							<Image
								alt=""
								className="spell-shop-card__image"
								height={52}
								src={SPELLBOOK_IMAGE_URL}
								unoptimized
								width={52}
							/>
							<div className="spell-shop-card__body">
								<div className="eyebrow">
									{item.targetSlot.toUpperCase()} ·{" "}
									{item.spellId ? "SPELL" : "KILL FX"}
								</div>
								<h3>{item.label}</h3>
								<p>{item.description}</p>
								<code>{item.attributeName}</code>
							</div>
							<div className="spell-shop-card__footer">
								<span>{formatNumber(item.costSpellShards)} shards</span>
								<button
									className="small-action"
									disabled={
										ownedSpellItems.has(item.id) ||
										spellShards < item.costSpellShards
									}
									onClick={() =>
										onBuySpell(
											item,
											item.targetSlot === "melee" ? "melee" : spellSlot
										)
									}
									type="button"
								>
									{ownedSpellItems.has(item.id) ? "Owned" : "Imprint"}
								</button>
							</div>
						</article>
					))}
				</div>
			</section>
			<section aria-label="Mann Co. featured shop" className="shop-catalog">
				<div className="shop-catalog__heading">
					<div>
						<div className="eyebrow">MANN CO. ITEM SHOP</div>
						<h2>Featured rotation</h2>
					</div>
					<div className="shop-catalog__filters">
						<span className="is-active">FEATURED</span>
						<span>BUNDLES</span>
						<span>COSMETICS</span>
					</div>
				</div>
				<div className="shop-grid">
					{snapshot.shopItems
						.filter((item) => item.kind !== "subscription")
						.map((item) => (
							<article
								className={`shop-card panel shop-card--${item.kind}`}
								key={item.id}
							>
								<div className="shop-card__visual">
									<ShopItemVisual item={item} />
									<span className="shop-card__visual-label">
										{item.kind === "australium"
											? "AU"
											: item.kind === "season-pass"
												? "S0"
												: "FX"}
									</span>
								</div>
								<div className="shop-card__body">
									<div className="eyebrow">{item.badge}</div>
									<h2>{item.name}</h2>
									<p>{item.description}</p>
									{"bars" in item ? (
										<strong className="shop-bars">
											{formatNumber(item.bars)} Australium Bars
										</strong>
									) : null}
									<div className="shop-card__footer">
										<span>{item.price}</span>
										<button
											className="small-action"
											onClick={() => purchase(item.slug)}
											type="button"
										>
											Buy
										</button>
									</div>
								</div>
							</article>
						))}
				</div>
			</section>
			<section className="panel shop-note">
				<CircleDollarSign aria-hidden="true" />
				<div>
					<strong>Australium Bars stay in the shop lane.</strong>
					<span>
						Credits are XP. Tokens and ducks are earned through play. Paid
						passes are cosmetic only.
					</span>
				</div>
			</section>
		</div>
	);
}

function InventoryView({
	authenticated,
	snapshot,
	inventory,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
	inventory: TokenInventory;
}) {
	const [filter, setFilter] = useState<InventoryFilter>("all");
	const [query, setQuery] = useState("");
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const items: readonly InventoryItem[] = [
		...snapshot.profile.badges.map((badge, index) => ({
			detail: "Earned profile badge",
			id: `badge-${badge}`,
			image: `/assets/tf2/casual-tier${Math.min(8, index + 2)}.png`,
			kind: "badges" as const,
			label: badge,
			quality: "BADGE",
		})),
		...snapshot.profile.spellTokens.flatMap((spellId) => {
			const spell = SPELLS.find((entry) => entry.id === spellId);
			return spell
				? [
						{
							detail: spell.effect,
							id: `spell-${spell.id}`,
							image: SPELLBOOK_IMAGE_URL,
							kind: "spells" as const,
							label: spell.label,
							quality: "SPELL TOKEN",
						},
					]
				: [];
		}),
		...snapshot.profile.ownedSpellItems.flatMap((itemId) => {
			const item = snapshot.spellShop.find((entry) => entry.id === itemId);
			return item
				? [
						{
							detail: item.description,
							id: `imprint-${item.id}`,
							image: SPELLBOOK_IMAGE_URL,
							kind: "spells" as const,
							label: item.label,
							quality: "IMPRINT",
						},
					]
				: [];
		}),
		...Object.entries(inventory).flatMap(([key, count]) => {
			if (count <= 0) {
				return [];
			}
			const image = key.includes("primary")
				? SLOT_TOKEN_ICON_URLS.primary
				: key.includes("secondary")
					? SLOT_TOKEN_ICON_URLS.secondary
					: key.includes("melee")
						? SLOT_TOKEN_ICON_URLS.melee
						: CLASS_TOKEN_ICON_URLS.soldier;
			const identity = key.split(":").at(-1) ?? "class";
			const tier = key.split(":")[1] ?? "freelance";
			return [
				{
					detail: `${count} token${count === 1 ? "" : "s"} ready to use`,
					id: `token-${key}`,
					image,
					kind: "tokens" as const,
					label: `${identity.replaceAll("-", " ")} token`,
					quality: tier.toUpperCase(),
				},
			];
		}),
	];
	const normalizedQuery = query.trim().toLowerCase();
	const visibleItems = items.filter((item) => {
		const matchesFilter = filter === "all" || item.kind === filter;
		const matchesQuery =
			!normalizedQuery ||
			item.label.toLowerCase().includes(normalizedQuery) ||
			item.detail.toLowerCase().includes(normalizedQuery);
		return matchesFilter && matchesQuery;
	});
	const selectedItem =
		visibleItems.find((item) => item.id === selectedId) ?? visibleItems[0];
	const filters: readonly { id: InventoryFilter; label: string }[] = [
		{ id: "all", label: "All items" },
		{ id: "badges", label: "Badges" },
		{ id: "spells", label: "Spells" },
		{ id: "tokens", label: "Tokens" },
	];
	return (
		<div className="content-stack">
			<div className="page-heading">
				<div>
					<div className="eyebrow eyebrow--accent">BACKPACK / INVENTORY</div>
					<h1>Items</h1>
					<p>
						Inspect earned items, spell tokens, and Renown upgrade materials.
					</p>
				</div>
				<div className="heading-callout">
					<span>BACKPACK</span>
					<strong>
						{items.length > 0 ? `${items.length} items` : "EMPTY"}
					</strong>
					<small>Click an item to inspect it.</small>
				</div>
			</div>
			{authenticated ? null : <AuthRequiredPanel surface="open your Items" />}
			<section
				aria-label="TF2-style inventory"
				className="panel tf2-inventory-shell"
				data-testid="inventory-shell"
			>
				<div className="tf2-inventory-toolbar">
					<div
						aria-label="Inventory filters"
						className="tf2-inventory-filters"
						role="tablist"
					>
						{filters.map((entry) => (
							<button
								aria-selected={entry.id === filter}
								className={entry.id === filter ? "is-active" : ""}
								key={entry.id}
								onClick={() => setFilter(entry.id)}
								role="tab"
								type="button"
							>
								{entry.label}
							</button>
						))}
					</div>
					<label className="tf2-inventory-search" htmlFor="inventory-search">
						<span className="sr-only">Search inventory</span>
						<input
							aria-label="Search inventory"
							autoComplete="off"
							id="inventory-search"
							name="inventory-search"
							onChange={(event) => setQuery(event.target.value)}
							placeholder="Search items"
							type="search"
							value={query}
						/>
					</label>
				</div>
				<div className="tf2-inventory-layout">
					<div className="tf2-inventory-grid">
						{visibleItems.map((item) => (
							<button
								aria-pressed={item.id === selectedItem?.id}
								className={`tf2-inventory-item ${item.id === selectedItem?.id ? "is-selected" : ""}`}
								key={item.id}
								onClick={() => setSelectedId(item.id)}
								type="button"
							>
								<span className="tf2-inventory-item__image">
									<Image
										alt=""
										height={68}
										src={item.image}
										unoptimized
										width={68}
									/>
								</span>
								<strong>{item.label}</strong>
								<small>{item.quality}</small>
							</button>
						))}
						{Array.from({ length: Math.max(0, 12 - visibleItems.length) }).map(
							(_, index) => (
								<div
									className="tf2-inventory-item tf2-inventory-item--empty"
									key={`empty-${index}`}
								>
									<span>EMPTY</span>
								</div>
							)
						)}
					</div>
					<aside
						aria-label="Selected item details"
						className="tf2-item-inspect"
					>
						{selectedItem ? (
							<>
								<div className="tf2-item-inspect__image">
									<Image
										alt=""
										height={170}
										src={selectedItem.image}
										unoptimized
										width={170}
									/>
								</div>
								<div className="eyebrow">{selectedItem.quality}</div>
								<h2>{selectedItem.label}</h2>
								<p>{selectedItem.detail}</p>
								<span className="status-pill status-pill--expedition">
									OWNED
								</span>
							</>
						) : (
							<div className="tf2-item-inspect__empty">
								<Boxes aria-hidden="true" />
								<strong>Backpack is empty</strong>
								<small>Complete an operation to bring an item here.</small>
							</div>
						)}
					</aside>
				</div>
			</section>
		</div>
	);
}

function GlobalStatsFinder({ snapshot }: { snapshot: PortalSnapshot }) {
	const [query, setQuery] = useState("");
	const records = LEADERBOARD_SCOPES.flatMap((scope) =>
		snapshot.leaderboards[scope].map((entry) => ({ entry, scope }))
	);
	const normalizedQuery = query.trim().toLowerCase();
	const visibleRecords = records
		.filter(({ entry }) =>
			normalizedQuery
				? entry.displayName.toLowerCase().includes(normalizedQuery)
				: true
		)
		.slice(0, 16);

	return (
		<section
			aria-label="Global player stats finder"
			className="panel global-stats-finder"
			data-testid="global-stats-finder"
		>
			<div className="section-heading">
				<div>
					<div className="eyebrow">PUBLIC RECORDS</div>
					<h2>Find a merc</h2>
					<p>Search the public leaderboards by player name.</p>
				</div>
				<span className="section-counter">
					{records.length > 0 ? `${records.length} records` : "NO RECORDS YET"}
				</span>
			</div>
			<label
				className="global-stats-finder__search"
				htmlFor="global-player-search"
			>
				<span className="sr-only">Search public player records</span>
				<input
					aria-label="Search public player records"
					autoComplete="off"
					id="global-player-search"
					name="global-player-search"
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Search by merc name"
					type="search"
					value={query}
				/>
			</label>
			<div aria-live="polite" className="global-stats-finder__results">
				{visibleRecords.length > 0 ? (
					visibleRecords.map(({ entry, scope }) => (
						<div
							className="global-stats-finder__row"
							key={`${scope}-${entry.displayName}-${entry.rank}`}
						>
							<span className="leaderboard-rank">
								{entry.rank.toString().padStart(2, "0")}
							</span>
							<div className="global-stats-finder__identity">
								<strong>{entry.displayName}</strong>
								<small>{LEADERBOARD_LABELS[scope]}</small>
							</div>
							<span className="global-stats-finder__value">
								<strong>
									{scope === "mission"
										? formatDuration(entry.value)
										: formatNumber(entry.value)}
								</strong>
								<small>{scope === "mission" ? "clear" : entry.unit}</small>
							</span>
						</div>
					))
				) : (
					<div className="empty-state">
						<BarChart3 aria-hidden="true" />
						<strong>
							{normalizedQuery
								? "No public records match that name"
								: "Global records are waiting for the first synced run"}
						</strong>
						<small>
							{normalizedQuery
								? "Try another merc name."
								: "Public records appear here after a server reports a completed operation."}
						</small>
					</div>
				)}
			</div>
		</section>
	);
}

function RecentMatchesPanel({ snapshot }: { snapshot: PortalSnapshot }) {
	return (
		<section
			aria-label="Recent public matches"
			className="panel session-panel recent-matches-panel"
			data-testid="recent-matches-panel"
		>
			<div className="section-heading">
				<div>
					<div className="eyebrow">RECENT MATCHES</div>
					<h2>Latest operation records</h2>
				</div>
				<span className="section-counter">
					{snapshot.recentRuns.length > 0
						? `${snapshot.recentRuns.length} matches`
						: "NO MATCHES YET"}
				</span>
			</div>
			{snapshot.recentRuns.length > 0 ? (
				<div className="session-list">
					{snapshot.recentRuns.map((run) => (
						<div className="session-row" key={run.id}>
							<span
								className={`session-result ${run.completed ? "is-complete" : ""}`}
							>
								{run.completed ? "CLEAR" : "RUN"}
							</span>
							<div>
								<strong>
									{run.displayName} / {playerFacingText(run.mission)}
								</strong>
								<small>
									{findMapById(run.mapId)?.label ?? playerFacingText(run.mapId)}{" "}
									/ {run.mode === "rift" ? "Mission" : "Expedition"}
								</small>
							</div>
							<span className="session-row__stats">
								<StarRating compact stars={run.stars} />
								<strong>W{run.wave}</strong>
								<small>{formatDuration(run.durationSeconds)}</small>
							</span>
						</div>
					))}
				</div>
			) : (
				<div className="empty-state">
					<Trophy aria-hidden="true" />
					<strong>No public matches yet</strong>
					<small>Completed operations will appear here for everyone.</small>
				</div>
			)}
		</section>
	);
}

function PublicInfoPanel({ snapshot }: { snapshot: PortalSnapshot }) {
	const onlinePlayers = snapshot.activity.reduce(
		(total, server) => total + server.players,
		0
	);
	const liveServers = snapshot.activity.filter(
		(server) => server.status === "live"
	).length;
	return (
		<section
			aria-label="Renown public information"
			className="panel public-info-panel"
			data-testid="public-info-panel"
		>
			<div className="section-heading">
				<div>
					<div className="eyebrow">RENOWN / PUBLIC INTEL</div>
					<h2>Know before you queue</h2>
					<p>
						The public menu shows what is live. Steam sign-in is only needed to
						keep personal progression.
					</p>
				</div>
				<span className="status-pill status-pill--expedition">PUBLIC</span>
			</div>
			<div className="public-info-grid">
				<div>
					<span>LIVE SERVERS</span>
					<strong>{liveServers > 0 ? liveServers : "OFFLINE"}</strong>
					<small>
						{onlinePlayers > 0
							? `${onlinePlayers} mercs online`
							: "No live mercs"}
					</small>
				</div>
				<div>
					<span>TODAY'S ROTATION</span>
					<strong>{snapshot.dailyExpeditions.length} Expeditions</strong>
					<small>
						1 daily Mission / {snapshot.weeklyMissions.length} weekly
					</small>
				</div>
				<div>
					<span>PERSONAL DATA</span>
					<strong>Steam-linked</strong>
					<small>Progress, passes, and loadouts stay on your account.</small>
				</div>
			</div>
		</section>
	);
}

export function MatchResultPanel({
	runOverride,
	snapshot,
	statsOverride,
}: {
	runOverride?: PortalSnapshot["recentRuns"][number];
	snapshot: Pick<PortalSnapshot, "defaultStats" | "recentRuns">;
	statsOverride?: PlayerStats;
}) {
	const run =
		runOverride ??
		snapshot.recentRuns.find((entry) => entry.completed) ??
		snapshot.recentRuns[0];
	if (!run) {
		return (
			<section
				aria-label="Latest match result"
				className="panel match-result match-result--empty"
				data-testid="match-result"
			>
				<div className="match-result__content">
					<div className="eyebrow">MATCH HISTORY</div>
					<h2>No matches recorded yet</h2>
					<p>
						Complete an operation to see its time, waves, stars, and recorded
						stats here.
					</p>
				</div>
			</section>
		);
	}
	const stats = statsOverride ?? snapshot.defaultStats;
	const mapId = run.mapId;
	const map = findMapById(mapId);
	const stars = run.stars;
	const waveStars = run.waveStars;
	return (
		<section
			aria-label="Latest match result"
			className="panel match-result"
			data-testid="match-result"
		>
			<div aria-hidden="true" className="match-result__image">
				<Image
					alt=""
					fill
					priority
					sizes="(max-width: 980px) 100vw, 70vw"
					src={MAP_HERO_IMAGE_URLS[mapId] ?? MAP_HERO_IMAGE_URLS.mvm_mannworks}
				/>
			</div>
			<div className="match-result__shade" />
			<div className="match-result__content">
				<div className="match-result__topline">
					<div>
						<span className="eyebrow">
							MATCH COMPLETE · {map?.label ?? mapId}
						</span>
						<h2>Mission cleared</h2>
						<p>
							{run.mission} · {run.serverLabel}
						</p>
					</div>
					<div className="match-result__stamp">CLEAR</div>
				</div>
				<div className="match-result__score">
					<StarRating stars={stars} />
					<strong>{stars} / 5 stars</strong>
					<span>Ducks are added to the earned-only skill pass</span>
				</div>
				<div className="match-result__metrics">
					<span>
						<small>TIME</small>
						<strong>{formatDuration(run.durationSeconds)}</strong>
					</span>
					<span>
						<small>WAVE</small>
						<strong>{String(run.wave).padStart(2, "0")}</strong>
					</span>
					<span>
						<small>CREDITS XP</small>
						<strong>{formatNumber(stats.creditsCollected)}</strong>
					</span>
					<span>
						<small>DUCKS</small>
						<strong>+{run.ducksEarned}</strong>
					</span>
				</div>
				<div className="match-result__lower">
					<div className="match-result__waves">
						<div className="eyebrow">WAVE STAR DISPLAY</div>
						<div className="match-result__wave-list">
							{waveStars.map((waveStar, index) => (
								<span
									className="match-result__wave"
									key={"wave-" + (index + 1)}
								>
									<b>W{String(index + 1).padStart(2, "0")}</b>
									<StarRating compact stars={waveStar} />
								</span>
							))}
						</div>
					</div>
					<div className="match-result__mvp">
						<div className="eyebrow">OPERATION STATS</div>
						<div className="mvp-list">
							{(["creditsCollected", "damage", "kills"] as const).map(
								(key, index) => (
									<div className="mvp-row mvp-row--gold" key={key}>
										<span className="mvp-row__rank">0{index + 1}</span>
										<span className="mvp-row__avatar">
											{key === "creditsCollected"
												? "XP"
												: key === "damage"
													? "DMG"
													: "K"}
										</span>
										<span className="mvp-row__copy">
											<strong>{STAT_LABELS[key]}</strong>
											<small>Career total</small>
										</span>
										<span className="mvp-row__metric">
											<strong>{formatNumber(stats[key])}</strong>
											<small>
												{key === "creditsCollected"
													? "Credits XP"
													: STAT_LABELS[key]}
											</small>
										</span>
									</div>
								)
							)}
						</div>
					</div>
				</div>
				<div className="match-result__footer">
					<span>Operation record · time, waves, stars, and contracts</span>
					<button
						className="small-action"
						onClick={() => toast.success("Party ready for another mission")}
						type="button"
					>
						Play again
					</button>
				</div>
			</div>
		</section>
	);
}

function MissionContractBoard({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const [selectedMissionId, setSelectedMissionId] = useState(
		() =>
			snapshot.missionCatalog.find(
				(entry) => entry.mapId === snapshot.week.map.id
			)?.id ??
			snapshot.missionCatalog[0]?.id ??
			""
	);
	const selectedMission = snapshot.missionCatalog.find(
		(entry) => entry.id === selectedMissionId
	);
	if (!selectedMission) {
		return (
			<section className="panel contracker-shell">
				<div className="empty-state">
					<Target aria-hidden="true" />
					<strong>No contracts configured</strong>
					<small>Return after the next operation rotation.</small>
				</div>
			</section>
		);
	}
	const selectedContract = snapshot.missionContracts.find(
		(contract) => contract.mission === selectedMission.id
	);
	const selectedMap = findMapById(selectedMission.mapId);
	const selectedImage =
		MAP_HERO_IMAGE_URLS[selectedMission.mapId] ??
		MAP_HERO_IMAGE_URLS.mvm_mannworks;
	const selectedProgress = selectedContract?.progress ?? 0;
	const selectedGoal = selectedContract?.goal ?? selectedMission.waves;
	return (
		<section
			aria-label="ConTracker mission contracts"
			className="panel contracker-shell"
			data-testid="contracker-shell"
		>
			<div className="contracker-header">
				<div>
					<div className="eyebrow">CONTRACKER / SEASON 0</div>
					<h2>Mission contracts</h2>
					<p>
						Select a contract, inspect its route, and activate the objective you
						want to carry into the next operation.
					</p>
				</div>
				<div className="contracker-header__device">
					<span>PDA</span>
					<strong>ACTIVE</strong>
				</div>
			</div>
			<div
				aria-label="Contract groups"
				className="contracker-tabs"
				role="tablist"
			>
				<button
					aria-selected="true"
					className="is-active"
					role="tab"
					type="button"
				>
					MISSIONS
				</button>
				<span>SEASON 0</span>
				<span>REWARDS</span>
			</div>
			<div className="contracker-layout">
				<section
					aria-label="Available mission contracts"
					className="contracker-contract-list"
				>
					<div className="contracker-contract-list__heading">
						<span>AVAILABLE CONTRACTS</span>
						<strong>{snapshot.missionCatalog.length}</strong>
					</div>
					{snapshot.missionCatalog.map((entry) => (
						<button
							aria-pressed={entry.id === selectedMission.id}
							className={entry.id === selectedMission.id ? "is-active" : ""}
							key={entry.id}
							onClick={() => setSelectedMissionId(entry.id)}
							type="button"
						>
							<span
								className={`mission-difficulty mission-difficulty--${entry.difficulty}`}
							>
								{entry.difficulty}
							</span>
							<span className="contracker-contract-list__copy">
								<strong>{entry.name}</strong>
								<small>
									{findMapById(entry.mapId)?.label ?? entry.mapId} /{" "}
									{entry.waves} waves
								</small>
							</span>
							<span className="contracker-contract-list__status">
								{entry.mapId === snapshot.week.map.id ? "FEATURED" : "READY"}
							</span>
						</button>
					))}
				</section>
				<article className="contracker-contract-detail">
					<div className="contracker-contract-detail__hero">
						<Image
							alt=""
							fill
							sizes="(max-width: 760px) 100vw, 55vw"
							src={selectedImage}
						/>
						<div className="contracker-contract-detail__shade" />
						<div className="contracker-contract-detail__hero-copy">
							<div className="eyebrow">SELECTED CONTRACT</div>
							<h3>{selectedMission.name}</h3>
							<p>
								{selectedMap?.label ?? selectedMission.mapId} /{" "}
								{selectedMission.waves} waves
							</p>
						</div>
					</div>
					<div className="contracker-contract-detail__body">
						<div className="contracker-contract-detail__progress">
							<div>
								<span className="eyebrow">CONTRACT PROGRESS</span>
								<strong>
									{authenticated
										? `${formatNumber(selectedProgress)} / ${formatNumber(selectedGoal)}`
										: "SIGN IN TO TRACK"}
								</strong>
							</div>
							{authenticated ? (
								<ProgressBar max={selectedGoal} value={selectedProgress} />
							) : null}
						</div>
						<div className="contracker-objectives">
							<div className="contracker-objective">
								<span>PRIMARY OBJECTIVE</span>
								<strong>
									{selectedContract?.title ?? "Complete the operation"}
								</strong>
								<small>
									{selectedContract?.description ??
										`Clear ${selectedMission.waves} waves.`}
								</small>
							</div>
							<div className="contracker-objective">
								<span>ROUTE</span>
								<strong>{selectedMap?.label ?? selectedMission.mapId}</strong>
								<small>
									{selectedMission.signature} signature /{" "}
									{selectedMission.difficulty}
								</small>
							</div>
						</div>
						<div className="contracker-reward">
							<div>
								<span>REWARD</span>
								<strong>
									{selectedContract
										? rewardSummary(selectedContract.reward)
										: "Operation reward"}
								</strong>
							</div>
							{authenticated ? (
								<button
									className="small-action"
									onClick={() =>
										toast.success(`${selectedMission.name} is ready to track`)
									}
									type="button"
								>
									Activate
								</button>
							) : null}
						</div>
					</div>
				</article>
			</div>
			<div className="contracker-path">
				<div className="eyebrow">OBJECTIVE PATH</div>
				<div className="contracker-path__nodes">
					{snapshot.mapContracts.slice(0, 4).map((contract, index) => (
						<div
							className={`contracker-path__node ${index === 0 ? "is-active" : ""}`}
							key={contract.id}
						>
							<span>{String(index + 1).padStart(2, "0")}</span>
							<strong>{contract.title}</strong>
							<small>{contract.goal} goal</small>
						</div>
					))}
				</div>
			</div>
		</section>
	);
}

function StatsView({ snapshot }: { snapshot: PortalSnapshot }) {
	return (
		<div className="content-stack">
			<div className="page-heading">
				<div>
					<div className="eyebrow eyebrow--accent">PUBLIC INTEL</div>
					<h1>Global stats</h1>
					<p>Find public records, recent matches, and useful operation info.</p>
				</div>
				<div className="heading-callout">
					<span>PUBLIC RECORDS</span>
					<strong>{LEADERBOARD_SCOPES.length} scopes</strong>
					<small>Personal progression stays on your Steam account.</small>
				</div>
			</div>
			<GlobalStatsFinder snapshot={snapshot} />
			<RecentMatchesPanel snapshot={snapshot} />
			<PublicInfoPanel snapshot={snapshot} />
		</div>
	);
}

function SeasonContractsPanel({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	return (
		<section className="panel season-contracts-panel">
			<div className="section-heading">
				<div>
					<div className="eyebrow">
						{snapshot.season.label.toUpperCase()} Â·{" "}
						{snapshot.seasonContracts.length} TRACKED
					</div>
					<h2>Season contracts</h2>
				</div>
			</div>
			<div className="season-contract-list">
				{snapshot.seasonContracts.slice(0, 10).map((contract) => (
					<ContractRow
						accent="#d9a441"
						description={contract.description}
						goal={contract.goal}
						key={contract.id}
						progress={contract.progress}
						reward={contract.reward}
						showProgress={authenticated}
						title={contract.title}
					/>
				))}
			</div>
		</section>
	);
}

function ContractsView({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	return (
		<div className="content-stack">
			<div className="page-heading">
				<div>
					<div className="eyebrow eyebrow--accent">OPERATION OBJECTIVES</div>
					<h1>Contracts</h1>
					<p>
						Choose objectives and track the rewards earned in each operation.
					</p>
				</div>
				<div className="heading-callout">
					<span>CONTRACT LIBRARY</span>
					<strong>{snapshot.missionCatalog.length} missions</strong>
					<small>Mission, map, and Season 0 objectives.</small>
				</div>
			</div>
			{authenticated ? null : (
				<AuthRequiredPanel surface="track your contract progress" />
			)}
			<MissionContractBoard authenticated={authenticated} snapshot={snapshot} />
			<SeasonContractsPanel authenticated={authenticated} snapshot={snapshot} />
		</div>
	);
}

function Tf2MenuButton({
	active = false,
	detail,
	icon: Icon,
	label,
	onClick,
}: {
	active?: boolean;
	detail?: string;
	icon: typeof Radio;
	label: string;
	onClick: () => void;
}) {
	return (
		<div className="tf2-menu-button-shadow">
			<button
				aria-current={active ? "page" : undefined}
				className={`tf2-menu-button ${active ? "is-active" : ""}`}
				onClick={onClick}
				type="button"
			>
				<span className="tf2-menu-button__icon">
					<Icon aria-hidden="true" />
				</span>
				<span className="tf2-menu-button__copy">
					<strong>{label}</strong>
					{detail ? <small>{detail}</small> : null}
				</span>
			</button>
		</div>
	);
}

function Tf2MenuHome({
	onOpenPortal,
	snapshot,
}: {
	onOpenPortal: () => void;
	snapshot: PortalSnapshot;
}) {
	const onlinePlayers = snapshot.activity.reduce(
		(total, server) => total + server.players,
		0
	);
	return (
		<section aria-labelledby="tf2-menu-home-title" className="tf2-menu-home">
			<div className="tf2-menu-home__eyebrow">OPERATION 0 · ROTATION LIVE</div>
			<h1 id="tf2-menu-home-title">PLAY</h1>
			<p>
				Choose an operation, assemble your mercs, and turn every MvM credit into
				XP.
			</p>
			<div className="tf2-menu-home__status">
				<span>
					<strong>OPERATIONS TODAY</strong>
					<small>
						{snapshot.dailyExpeditions.length} Expeditions · 1 Mission
					</small>
				</span>
				<span>
					<strong>WEEKLY OPERATIONS</strong>
					<small>{snapshot.weeklyMissions.length} Missions</small>
				</span>
				<span>
					<strong>MERC STATUS</strong>
					<small>
						{onlinePlayers > 0
							? `${onlinePlayers} mercs online`
							: "No live mercs"}
					</small>
				</span>
			</div>
			<button className="tf2-start-button" onClick={onOpenPortal} type="button">
				<span>FIND A GAME</span>
			</button>
		</section>
	);
}

type RenownPortalProps = {
	initialMode?: GameModeId;
	initialOpen?: boolean;
	initialTab?: PortalTab;
};

const TAB_ROUTES: Readonly<Record<PortalTab, Route>> = {
	contracts: "/contracts",
	inventory: "/items",
	loadout: "/loadout",
	portal: "/play",
	shop: "/mann-co",
	stats: "/stats",
};
const MODE_ROUTES: Readonly<Record<GameModeId, Route>> = {
	aot: "/play",
	expedition: "/expeditions",
	rift: "/play",
};

export default function RenownPortal({
	initialMode = "rift",
	initialOpen = false,
	initialTab = "portal",
}: RenownPortalProps = {}) {
	const router = useRouter();
	const { data: session, isPending: authPending } = authClient.useSession();
	const isAuthenticated = Boolean(session?.user);
	const [tab, setTab] = useState<PortalTab>(initialTab);
	const [mode, setMode] = useState<GameModeId>(initialMode);
	const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
	const [snapshot, setSnapshot] = useState<PortalSnapshot>(() =>
		getPortalSnapshot(new Date())
	);
	const [inventory, setInventory] = useState<TokenInventory>({});
	const [queueState, setQueueState] = useState(false);
	const [spellShards, setSpellShards] = useState(snapshot.profile.spellShards);
	const [spellSlot, setSpellSlot] = useState<WeaponSlot>("primary");
	const [ownedSpellItems, setOwnedSpellItems] = useState<Set<string>>(
		() => new Set(snapshot.profile.ownedSpellItems)
	);
	const [showRoute, setShowRoute] = useState(
		initialOpen || initialTab !== "portal" || initialMode !== "rift"
	);
	const [passDialog, setPassDialog] = useState<PassDialogKind | null>(null);
	function openHome() {
		setTab("portal");
		setShowRoute(false);
		router.push("/");
	}
	function openPortal() {
		setTab("portal");
		setSelectedRouteId(null);
		setShowRoute(true);
		router.push("/play");
	}
	function openTab(nextTab: PortalTab) {
		setTab(nextTab);
		setShowRoute(true);
		router.push(TAB_ROUTES[nextTab]);
	}
	function openMode(nextMode: GameModeId) {
		setMode(nextMode);
		setSelectedRouteId(null);
		setTab("portal");
		setShowRoute(true);
		router.push(MODE_ROUTES[nextMode]);
	}
	useEffect(() => {
		const controller = new AbortController();
		async function load() {
			try {
				const response = await fetch(
					new URL("/api/renown/portal", env.NEXT_PUBLIC_SERVER_URL),
					{
						cache: "no-store",
						credentials: "include",
						signal: controller.signal,
					}
				);
				if (!response.ok) {
					return;
				}
				const next = (await response.json()) as PortalSnapshot;
				if (next.featuredModes && next.today && next.week && next.progression) {
					setSnapshot(next);
					setSpellShards(next.progression.spellShards);
				}
				const leaderboardResponses = await Promise.all(
					LEADERBOARD_SCOPES.map(async (scope) => {
						const leaderboardResponse = await fetch(
							new URL(
								`/api/renown/leaderboards?scope=${scope}`,
								env.NEXT_PUBLIC_SERVER_URL
							),
							{ cache: "no-store", signal: controller.signal }
						);
						return {
							entries: leaderboardResponse.ok
								? parseLeaderboardEntries(
										await leaderboardResponse.json().catch(() => null)
									)
								: [],
							scope,
						};
					})
				);
				setSnapshot((current) => {
					const leaderboards: LeaderboardSnapshot = {
						...current.leaderboards,
					};
					for (const result of leaderboardResponses) {
						leaderboards[result.scope] = result.entries;
					}
					return { ...current, leaderboards };
				});
				const activityResponse = await fetch(
					new URL("/api/renown/activity", env.NEXT_PUBLIC_SERVER_URL),
					{ cache: "no-store", signal: controller.signal }
				);
				if (activityResponse.ok) {
					const activity = (await activityResponse.json()) as {
						servers?: PortalSnapshot["activity"];
					};
					if (activity.servers) {
						setSnapshot((current) => ({
							...current,
							activity: activity.servers ?? current.activity,
						}));
					}
				}
				if (isAuthenticated) {
					const profileResponse = await fetch(
						new URL("/api/renown/profile", env.NEXT_PUBLIC_SERVER_URL),
						{
							cache: "no-store",
							credentials: "include",
							signal: controller.signal,
						}
					);
					if (profileResponse.ok) {
						const profile =
							(await profileResponse.json()) as PortalSnapshot["profile"];
						setSnapshot((current) => ({ ...current, profile }));
						setSpellShards(profile.spellShards);
						setOwnedSpellItems(new Set(profile.ownedSpellItems));
					}
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
				}
			}
		}
		void load();
		return () => controller.abort();
	}, [isAuthenticated]);
	useEffect(() => {
		if (!showRoute) {
			return;
		}
		function closeOnEscape(event: KeyboardEvent) {
			if (event.key !== "Escape") {
				return;
			}
			setTab("portal");
			setShowRoute(false);
			router.push("/");
		}
		window.addEventListener("keydown", closeOnEscape);
		return () => window.removeEventListener("keydown", closeOnEscape);
	}, [router, showRoute]);
	useEffect(() => {
		if (!passDialog) {
			return;
		}
		function closeOnEscape(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setPassDialog(null);
			}
		}
		window.addEventListener("keydown", closeOnEscape);
		return () => window.removeEventListener("keydown", closeOnEscape);
	}, [passDialog]);
	function queue() {
		if (queueState) {
			setQueueState(false);
			toast.success("Match search cancelled");
			return;
		}
		const server = snapshot.activity.find(
			(entry) => entry.players < entry.maxPlayers && entry.connectAddress
		);
		if (!server) {
			toast.error("No live Renown server is reporting an open slot");
			return;
		}
		setQueueState(true);
		window.location.href = `steam://connect/${server.connectAddress}`;
	}
	async function buySpell(item: SpellShopItem, slot: WeaponSlot) {
		if (ownedSpellItems.has(item.id)) {
			return;
		}
		if (spellShards < item.costSpellShards) {
			toast.error(`Need ${item.costSpellShards} Spell Shards`);
			return;
		}
		try {
			const response = await fetch(
				new URL("/api/renown/spell-shop/purchase", env.NEXT_PUBLIC_SERVER_URL),
				{
					body: JSON.stringify({ itemId: item.id, slot }),
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					method: "POST",
				}
			);
			const result = (await response.json().catch(() => null)) as {
				error?: string;
				ownedSpellItems?: string[];
				spellShards?: number;
			} | null;
			if (!response.ok || typeof result?.spellShards !== "number") {
				throw new Error(
					result?.error ?? "Sign in with Steam to save this imprint"
				);
			}
			setSpellShards(result.spellShards);
			setOwnedSpellItems(new Set(result.ownedSpellItems ?? [item.id]));
			setSnapshot((current) => ({
				...current,
				profile: {
					...current.profile,
					ownedSpellItems: result.ownedSpellItems ?? [item.id],
					spellShards: result.spellShards ?? current.profile.spellShards,
				},
			}));
			toast.success(`${item.label} imprinted on your ${slot} lane`);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not save this imprint"
			);
		}
	}
	const seasonBadge = getSeasonLevelBadge(snapshot.progression.seasonLevel);
	return (
		<main
			className={`renown-app renown-app--${snapshot.seasonalTheme.id}`}
			data-testid="renown-portal"
		>
			<div className="tf2-menu-screen">
				<header className="tf2-brand-lockup">
					<div className="tf2-brand-lockup__row">
						<button
							className="renown-wordmark"
							onClick={openHome}
							type="button"
						>
							<span className="renown-wordmark__name">renown</span>
							<span className="renown-wordmark__inline-crown">
								<Image
									alt=""
									className="renown-wordmark__robot"
									height={32}
									src={ROBOT_CLASS_PORTRAIT_URL}
									unoptimized
									width={32}
								/>
							</span>
							<span className="renown-wordmark__suffix">TF</span>
						</button>
						<span className="tf2-beta-badge">BETA</span>
					</div>
					<span className="tf2-brand-lockup__subline">
						SEASON 0 · THE INVASION HAS STARTED
					</span>
				</header>

				<nav aria-label="Renown main menu" className="tf2-menu-rail">
					<section aria-labelledby="tf2-play-label" className="tf2-menu-group">
						<h2 id="tf2-play-label">PLAY</h2>
						<Tf2MenuButton
							active={tab === "portal" && showRoute && mode === "rift"}
							detail={snapshot.week.map.label}
							icon={Zap}
							label="MISSIONS"
							onClick={() => openMode("rift")}
						/>
						<Tf2MenuButton
							active={tab === "portal" && showRoute && mode === "expedition"}
							detail={snapshot.today.map.label}
							icon={InfinityIcon}
							label="EXPEDITIONS"
							onClick={() => openMode("expedition")}
						/>
					</section>

					<section
						aria-labelledby="tf2-customize-label"
						className="tf2-menu-group"
					>
						<h2 id="tf2-customize-label">CUSTOMIZE</h2>
						<div className="tf2-menu-group__split">
							<Tf2MenuButton
								active={tab === "inventory"}
								icon={Boxes}
								label="ITEMS"
								onClick={() => openTab("inventory")}
							/>
							<Tf2MenuButton
								active={tab === "loadout"}
								icon={Swords}
								label="LOADOUT"
								onClick={() => openTab("loadout")}
							/>
						</div>
						<Tf2MenuButton
							active={tab === "shop"}
							detail="Spells · trails · sheens"
							icon={ShoppingBag}
							label="STORE"
							onClick={() => openTab("shop")}
						/>
					</section>

					<section
						aria-labelledby="tf2-record-label"
						className="tf2-menu-group"
					>
						<h2 id="tf2-record-label">OPERATION RECORD</h2>
						<Tf2MenuButton
							active={tab === "stats"}
							detail="Global finder / recent matches"
							icon={BarChart3}
							label="STATS"
							onClick={() => openTab("stats")}
						/>
						<Tf2MenuButton
							active={tab === "contracts"}
							detail="Mission / season objectives"
							icon={Target}
							label="CONTRACTS"
							onClick={() => openTab("contracts")}
						/>
					</section>
				</nav>

				<section
					aria-label="Renown game menu content"
					className={`tf2-menu-stage ${showRoute ? "is-open" : ""}`}
				>
					{showRoute ? (
						<button
							aria-label="Close dialog"
							className="tf2-menu-stage__backdrop"
							onClick={openHome}
							type="button"
						/>
					) : null}
					{showRoute ? (
						<div
							aria-label={`Renown ${tab === "portal" ? "operation browser" : tab}`}
							aria-modal="true"
							className="tf2-route-window"
							role="dialog"
						>
							<div className="tf2-route-window__bar">
								<span>
									RENOWN.TF / {tab === "portal" ? "PLAY" : tab.toUpperCase()}
								</span>
								<button onClick={openHome} type="button">
									MAIN MENU
								</button>
							</div>
							<div className="tf2-route-window__body renown-content">
								{tab === "portal" ? (
									<PortalView
										mode={mode}
										onModeChange={setMode}
										onQueue={queue}
										onRouteChange={setSelectedRouteId}
										queueState={queueState}
										selectedRouteId={selectedRouteId}
										snapshot={snapshot}
									/>
								) : null}
								{tab === "loadout" ? (
									<LoadoutView
										authenticated={isAuthenticated}
										inventory={inventory}
										onInventoryChange={setInventory}
										snapshot={snapshot}
									/>
								) : null}
								{tab === "inventory" ? (
									<InventoryView
										authenticated={isAuthenticated}
										inventory={inventory}
										snapshot={snapshot}
									/>
								) : null}
								{tab === "stats" ? <StatsView snapshot={snapshot} /> : null}
								{tab === "contracts" ? (
									<ContractsView
										authenticated={isAuthenticated}
										snapshot={snapshot}
									/>
								) : null}
								{tab === "shop" ? (
									<ShopView
										authenticated={isAuthenticated}
										onBuySpell={buySpell}
										onSpellSlotChange={setSpellSlot}
										ownedSpellItems={ownedSpellItems}
										snapshot={snapshot}
										spellShards={spellShards}
										spellSlot={spellSlot}
									/>
								) : null}
							</div>
						</div>
					) : (
						<Tf2MenuHome onOpenPortal={openPortal} snapshot={snapshot} />
					)}
				</section>

				<div className="tf2-header-controls">
					<button
						aria-label="Open notifications"
						className="tf2-mail-button"
						onClick={() => toast.info("No new operation notices")}
						type="button"
					>
						<Radio aria-hidden="true" />
					</button>
					{isAuthenticated ? (
						<div className="tf2-currency-dock tf2-item-counts">
							<span
								aria-label={`Ducks ${snapshot.progression.ducks} for the skill pass`}
								role="img"
								title="Ducks · skill-pass currency"
							>
								<Image
									alt=""
									className="tf2-currency-dock__image tf2-currency-dock__image--ducks"
									height={24}
									src={DUCK_JOURNAL_IMAGE_URL}
									unoptimized
									width={24}
								/>
								<strong>{snapshot.progression.ducks}</strong>
							</span>
							<span
								aria-label="Australium Bars 8 · premium currency"
								className="tf2-currency-dock__premium"
								role="img"
								title="Australium Bars · premium currency"
							>
								<Image
									alt=""
									className="tf2-currency-dock__image"
									height={20}
									src={AUSTRALIUM_BAR_IMAGE_URL}
									width={28}
								/>
								<strong>0</strong>
							</span>
						</div>
					) : null}
					{isAuthenticated ? (
						<section
							aria-label="Battle pass progress"
							className="tf2-pass-dock"
							title="Season 0 and Duck Pass progress"
						>
							<button
								className="tf2-pass-dock__entry"
								onClick={() => setPassDialog("season")}
								type="button"
							>
								<span className="tf2-pass-dock__row">
									<span>SEASON 0 PASS</span>
									<strong>
										{snapshot.progression.seasonPassLevel}/
										{snapshot.progression.seasonPassMaxLevel}
									</strong>
								</span>
								<ProgressBar
									max={snapshot.progression.seasonPassMaxLevel}
									value={snapshot.progression.seasonPassLevel}
								/>
							</button>
							<button
								className="tf2-pass-dock__entry"
								onClick={() => setPassDialog("duck")}
								type="button"
							>
								<span className="tf2-pass-dock__row">
									<span>DUCK PASS</span>
									<strong>
										{snapshot.progression.duckPassLevel}/
										{snapshot.progression.duckPassMaxLevel}
									</strong>
								</span>
								<ProgressBar
									max={snapshot.progression.duckPassMaxLevel}
									value={snapshot.progression.duckPassLevel}
								/>
							</button>
						</section>
					) : null}
					{isAuthenticated && session ? (
						<div
							className="tf2-account-dock tf2-account-dock--signed-in"
							data-auth-state="signed-in"
						>
							<button
								className="user-chip"
								onClick={() => openTab("inventory")}
								type="button"
							>
								<span className="user-chip__avatar">
									{session.user.image ? (
										<Image
											alt=""
											aria-hidden="true"
											className="tf2-account-dock__avatar"
											height={29}
											src={session.user.image}
											unoptimized
											width={29}
										/>
									) : (
										<span aria-hidden="true">M</span>
									)}
									<Image
										alt={`${seasonBadge.grade} level ${seasonBadge.level}`}
										className="tf2-account-dock__badge"
										height={24}
										src={localBadgeAsset(seasonBadge.imageUrl)}
										unoptimized
										width={24}
									/>
								</span>
								<span className="user-chip__identity">
									<strong>
										{(session.user.name || "Mercenary").replace(
											"Mercenary ",
											""
										)}
									</strong>
									<small>
										SEASON LVL {snapshot.progression.seasonLevel} · CAREER LVL{" "}
										{snapshot.progression.careerLevel}
									</small>
								</span>
								<span
									aria-label={`XP ${formatNumber(snapshot.progression.careerXp)} from MvM credits`}
									className="user-chip__progress"
									role="img"
									title="XP · MvM credits"
								>
									<span className="user-chip__xp-count">
										<Image
											alt=""
											className="user-chip__xp-image"
											height={18}
											src={MVM_CASH_IMAGE_URL}
											width={25}
										/>
										<strong>
											{formatNumber(snapshot.progression.careerXp)}
										</strong>
									</span>
									<ProgressBar
										max={Math.max(
											1,
											snapshot.progression.seasonXpToNext -
												snapshot.progression.seasonXpForLevel
										)}
										value={Math.max(
											0,
											snapshot.progression.seasonXp -
												snapshot.progression.seasonXpForLevel
										)}
									/>
								</span>
							</button>
						</div>
					) : null}
					{authPending ? (
						<div
							aria-live="polite"
							className="tf2-account-dock tf2-account-dock--pending"
							data-auth-state="loading"
							role="status"
						>
							<strong>CHECKING STEAM</strong>
							<small>LOADING ACCOUNT</small>
						</div>
					) : null}
					{authPending || isAuthenticated ? null : (
						<div
							className="tf2-account-dock tf2-account-dock--signed-out"
							data-auth-state="signed-out"
						>
							<div className="tf2-auth-guest">
								<div className="tf2-auth-guest__copy">
									<strong>STEAM ACCOUNT</strong>
									<small>SIGN IN TO SAVE PROGRESS</small>
								</div>
								<SteamSignInButton className="tf2-auth-guest__button" />
							</div>
						</div>
					)}
				</div>

				<footer className="tf2-footer">
					<button
						className="tf2-footer__button"
						onClick={() => {
							authClient.signOut({
								fetchOptions: {
									onSuccess: () => {
										router.push("/");
									},
								},
							});
						}}
						type="button"
					>
						<span>✣</span> LOG OUT
					</button>
					<div className="tf2-footer__icons">
						<button onClick={() => openTab("stats")} type="button">
							<Trophy aria-hidden="true" />
						</button>
						<button onClick={() => openTab("inventory")} type="button">
							<BadgeCheck aria-hidden="true" />
						</button>
						<button
							onClick={() => toast.info("Announcements are clear")}
							type="button"
						>
							<Radio aria-hidden="true" />
						</button>
						<button
							onClick={() => toast.info("No new operation notices")}
							type="button"
						>
							<HeartPulse aria-hidden="true" />
						</button>
					</div>
					<button
						className="tf2-footer__button"
						onClick={() =>
							toast.info("Options are coming to the command console")
						}
						type="button"
					>
						<span>⚙</span> OPTIONS
					</button>
					<button
						className="tf2-footer__button tf2-footer__button--wide"
						onClick={() =>
							toast.info("Advanced options are coming to the command console")
						}
						type="button"
					>
						<span>⚙</span> ADV. OPTIONS
					</button>
				</footer>
				{passDialog ? (
					<PassDialog
						authenticated={isAuthenticated}
						kind={passDialog}
						onClose={() => setPassDialog(null)}
						snapshot={snapshot}
					/>
				) : null}
			</div>
		</main>
	);
}

"use client";

import { env } from "@renown/env/web";
import type {
	GameModeId,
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
	TOKEN_TIERS,
} from "@renown/game-data";
import {
	ArrowUpRight,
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

type PortalTab = "portal" | "arsenal" | "locker" | "intel" | "shop";
type PassDialogKind = "duck" | "season";
type TokenInventory = Record<string, number>;
type ProfileSlot = PortalSnapshot["profile"]["statDisplays"][number];

const STAT_ORDER = [
	"damage",
	"kills",
	"deaths",
	"assists",
	"healing",
	"buildingsBuilt",
	"buildingsDestroyed",
	"robotsKilled",
	"giantsKilled",
	"tanksDestroyed",
	"sentryBustersDestroyed",
	"creditsCollected",
	"wavesCleared",
	"revives",
	"bossDamage",
	"bombResets",
	"headshots",
	"backstabs",
	"captures",
	"damageTaken",
	"timePlayedSeconds",
	"bestWave",
	"missionsCompleted",
	"ducksEarned",
] as const satisfies readonly StatKey[];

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

function localBadgeAsset(url: string): string {
	const filename = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
	return LOCAL_BADGE_ASSETS[filename] ?? url;
}

function tokenIconForRecipe(recipe: TokenRecipe): string {
	if (recipe.kind === "class") {
		return (
			CLASS_TOKEN_ICON_URLS[recipe.className?.toLowerCase() ?? ""] ??
			CLASS_TOKEN_ICON_URLS.soldier
		);
	}
	return SLOT_TOKEN_ICON_URLS[recipe.slot ?? "primary"];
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
}: {
	title: string;
	description: string;
	progress: number;
	goal: number;
	reward: { bonusXp: number; cosmetic: string; badge: string; title: string };
	accent?: string;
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
				<ProgressBar max={goal} value={progress} />
			</div>
			<div className="contract-row__meta">
				<span>
					{formatNumber(progress)}/{formatNumber(goal)}
				</span>
				<small>{rewardSummary(reward)}</small>
			</div>
		</article>
	);
}

function SeasonTrack({ snapshot }: { snapshot: PortalSnapshot }) {
	const { progression, season } = snapshot;
	const currentBadge = getSeasonLevelBadge(progression.seasonPassLevel);
	const badgeMilestones = [1, 25, 26, 50, 51, 75, 76, 100];
	const seasonLevelSpan = Math.max(
		1,
		progression.seasonXpToNext - progression.seasonXpForLevel
	);
	const seasonLevelProgress = Math.min(
		seasonLevelSpan,
		Math.max(0, progression.seasonXp - progression.seasonXpForLevel)
	);
	return (
		<section className="panel season-panel">
			<div className="section-heading">
				<div>
					<div className="eyebrow">{season.label.toUpperCase()}</div>
					<h2>Season track</h2>
				</div>
				<span className="section-counter">
					{progression.seasonPassLevel}/{progression.seasonPassMaxLevel} LEVELS
				</span>
			</div>
			<div className="season-badge-showcase">
				<div className="season-badge-current">
					<div className="season-badge-art">
						<Image
							alt={`${currentBadge.grade}, Season level ${currentBadge.level}`}
							height={132}
							src={localBadgeAsset(currentBadge.imageUrl)}
							unoptimized
							width={220}
						/>
					</div>
					<div>
						<span className="eyebrow">TF2 CASUAL BADGE ART</span>
						<strong>
							{progression.seasonGrade} · level {currentBadge.level}
						</strong>
						<small>
							TF2 Casual curve · tier {progression.seasonTier} · next level at{" "}
							{formatNumber(progression.seasonXpToNext)} XP.
						</small>
						<a href={currentBadge.sourceUrl} rel="noreferrer" target="_blank">
							View source art <ArrowUpRight aria-hidden="true" />
						</a>
					</div>
				</div>
				<fieldset
					aria-label="Season badge milestones"
					className="season-badge-milestones"
				>
					{badgeMilestones.map((level) => {
						const badge = getSeasonLevelBadge(level);
						return (
							<div
								className={`season-badge-milestone ${level <= progression.seasonPassLevel ? "is-earned" : ""}`}
								key={level}
							>
								<Image
									alt={`${badge.grade} milestone`}
									height={54}
									src={localBadgeAsset(badge.imageUrl)}
									unoptimized
									width={86}
								/>
								<span>LVL {level}</span>
							</div>
						);
					})}
				</fieldset>
			</div>
			<div className="season-track__summary">
				<div>
					<span className="season-level">{progression.seasonLevel}</span>
					<span>
						<strong>Season level</strong>
						<small>
							{formatNumber(progression.careerXp)} career XP from picked-up MvM
							credits
						</small>
					</span>
				</div>
				<div className="season-progress">
					<span>
						{formatNumber(progression.seasonXp)} /{" "}
						{formatNumber(progression.seasonXpToNext)} XP
					</span>
					<ProgressBar max={seasonLevelSpan} value={seasonLevelProgress} />
				</div>
			</div>
			<div className="season-rewards">
				{snapshot.seasonPassRewards
					.filter((reward) =>
						[
							Math.max(1, progression.seasonPassLevel - 1),
							progression.seasonPassLevel,
							Math.min(
								progression.seasonPassMaxLevel,
								progression.seasonPassLevel + 1
							),
							progression.seasonPassMaxLevel,
						].includes(reward.level)
					)
					.map((reward) => (
						<div
							className={`reward-node ${reward.level === progression.seasonPassLevel ? "reward-node--active" : reward.level < progression.seasonPassLevel ? "reward-node--done" : ""}`}
							key={reward.level}
						>
							<Sparkles aria-hidden="true" />
							<span>{reward.level}</span>
							<small>{reward.premium.label}</small>
						</div>
					))}
			</div>
			<div className="duck-track">
				<div>
					<span className="eyebrow">DUCK SEASON PASS · SKILL TRACK</span>
					<strong>
						{progression.ducks} ducks · level {progression.duckPassLevel}/
						{progression.duckPassMaxLevel}
					</strong>
				</div>
				<ProgressBar
					max={snapshot.duckPassRewards.at(-1)?.ducksRequired ?? 1}
					value={progression.ducks}
				/>
				<small>
					Stars from fast waves and Missions become ducks. Duck rewards can
					include earned Elite token choices; paid passes never do.
				</small>
			</div>
			<div className="season-panel__footnote">
				Weekly 2x bank: {progression.weeklyDailyStreak}/
				{progression.weeklyDailyStreakGoal} daily contracts{" "}
				{progression.weeklyBoostUnlocked ? "complete" : "needed"}.{" "}
				{season.endDate
					? `Ends ${season.endDate}.`
					: "Season 0 has no end date yet; an admin can set it later."}
			</div>
		</section>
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

function TokenCard({
	recipe,
	inventory,
	onCraft,
}: {
	recipe: TokenRecipe;
	inventory: TokenInventory;
	onCraft: (recipe: TokenRecipe) => void;
}) {
	const identity = tokenIdentity(recipe);
	const sourceKey = tokenKey(recipe.kind, recipe.sourceTier, identity);
	const targetKey = tokenKey(recipe.kind, recipe.targetTier, identity);
	const available = inventory[sourceKey] ?? 0;
	const affordable = available >= recipe.inputCount;
	return (
		<article className="token-card panel">
			<div
				className={`token-card__sigil token-card__sigil--${recipe.slot ?? "class"}`}
			>
				<Image
					alt=""
					className="token-card__image"
					height={46}
					src={tokenIconForRecipe(recipe)}
					width={46}
				/>
				<span className="token-card__image-label">
					{recipe.kind === "class"
						? "C"
						: (recipe.slot ?? "W").slice(0, 1).toUpperCase()}
				</span>
			</div>
			<div className="eyebrow">
				{recipe.kind.toUpperCase()} ·{" "}
				{recipe.slot?.toUpperCase() ?? recipe.className.toUpperCase()}
			</div>
			<h2>{recipe.weaponName}</h2>
			<p>{recipe.effect}</p>
			<div className="token-tier-path">
				<span className={`tier-label tier-label--${recipe.sourceTier}`}>
					{recipe.sourceTier}
				</span>
				<b>{recipe.inputCount} → 1</b>
				<span className={`tier-label tier-label--${recipe.targetTier}`}>
					{recipe.targetTier}
				</span>
			</div>
			<div className="token-card__footer">
				<span>{formatNumber(available)} available</span>
				<button
					className="small-action"
					disabled={!affordable}
					onClick={() => onCraft(recipe)}
					type="button"
				>
					Craft {formatNumber(recipe.inputCount)}
				</button>
			</div>
			<small className="token-balance">
				{formatNumber(inventory[targetKey] ?? 0)} {recipe.targetTier} already
				crafted
			</small>
		</article>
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

function ArsenalView({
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
	function craft(recipe: TokenRecipe) {
		const identity = tokenIdentity(recipe);
		const source = tokenKey(recipe.kind, recipe.sourceTier, identity);
		const target = tokenKey(recipe.kind, recipe.targetTier, identity);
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
	const classRecipe: TokenRecipe = {
		className: "Soldier",
		effect: "Extend Soldier MvM class upgrades",
		id: "soldier-class-token",
		inputCount: 20,
		kind: "class",
		label: "Soldier class token",
		slot: null,
		sourceTier: "freelance",
		targetTier: "mercenary",
		weaponName: "Soldier class upgrade",
	};
	return (
		<div className="content-stack">
			<div className="page-heading">
				<div>
					<div className="eyebrow eyebrow--accent">PERMANENT PROGRESSION</div>
					<h1>Arsenal</h1>
					<p>
						Tokens extend MvM upgrades beyond the normal station cap. Earn them
						in play, combine tiers, and keep them server-side forever.
					</p>
				</div>
				<div className="heading-callout">
					<span>TOKEN TIERS</span>
					<strong>4 quality levels</strong>
					<small>Freelance → Mercenary → Commando → Elite</small>
				</div>
			</div>
			{authenticated ? null : <AuthRequiredPanel surface="use your Arsenal" />}
			<section className="panel arsenal-intro">
				<div>
					<span className="eyebrow">CLASS + WEAPON TOKENS</span>
					<h2>One generic drop. One permanent slot.</h2>
					<p>
						Class tokens tune a whole class. Weapon tokens tune a primary,
						secondary, or melee slot. MvM cash still powers normal in-run
						upgrades; Renown tokens extend them permanently.
					</p>
				</div>
				<div className="craft-recipe">
					<span>20 T1</span>
					<b>→</b>
					<span>1 T2</span>
					<b>→</b>
					<span>10 T2</span>
					<b>→</b>
					<span>1 T3</span>
				</div>
			</section>
			<div className="token-grid">
				{[classRecipe, ...TOKEN_RECIPES].map((recipe) => (
					<TokenCard
						inventory={inventory}
						key={recipe.id}
						onCraft={craft}
						recipe={recipe}
					/>
				))}
			</div>
			<SpellSlotPanel snapshot={snapshot} />
			<section className="panel token-quality-panel">
				<div className="section-heading">
					<div>
						<div className="eyebrow">TOKEN QUALITY</div>
						<h2>Crafting ladder</h2>
					</div>
					<span className="section-counter">20 · 10 · 5</span>
				</div>
				<div className="quality-row">
					{TOKEN_TIERS.map((tier) => (
						<div className="quality-step" key={tier.id}>
							<span className={`tier-swatch tier-swatch--${tier.id}`} />
							<strong>{tier.label}</strong>
							<small>
								{tier.id === "freelance"
									? "drop tier"
									: `${tier.inputCount} ${tier.inputTier} → 1`}
							</small>
						</div>
					))}
				</div>
				<p className="token-rule">
					Only the corresponding quality token can fill its matching upgrade
					tier. Four MvM slots become four Renown quality extensions; Elite is
					the final earned tier.
				</p>
			</section>
			<section className="panel mastery-panel">
				<div className="section-heading">
					<div>
						<div className="eyebrow">CLASS + WEAPON MASTERY</div>
						<h2>Mastery contracts</h2>
					</div>
					<span className="section-counter">
						{snapshot.masteryContracts.length} loaded
					</span>
				</div>
				<div className="mastery-grid">
					{snapshot.masteryContracts.slice(0, 6).map((contract) => (
						<div className="mastery-row" key={contract.id}>
							<div>
								<strong>
									{contract.className} · {contract.weaponName}
								</strong>
								<small>
									{contract.title} · {contract.progress}/{contract.goal}
								</small>
							</div>
							<span>+{formatNumber(contract.bonusXp)} XP</span>
						</div>
					))}
				</div>
			</section>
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
					<span>PREMIUM BALANCE</span>
					<strong>0 AU bars</strong>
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
					<span className="spell-shard-balance">
						{formatNumber(spellShards)} SHARDS
					</span>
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

function ProfileLayout({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const [statSlots, setStatSlots] = useState<ProfileSlot[]>(() => [
		...snapshot.profile.statDisplays,
	]);
	const [badges, setBadges] = useState<string[]>(() => [
		...snapshot.profile.badges,
	]);
	function moveStat(index: number, direction: -1 | 1) {
		const target = index + direction;
		if (
			target < 0 ||
			target >= statSlots.length ||
			!statSlots[index]?.unlocked ||
			!statSlots[target]?.unlocked
		) {
			return;
		}
		const next = [...statSlots];
		[next[index], next[target]] = [next[target], next[index]];
		setStatSlots(next);
	}
	function moveBadge(index: number, direction: -1 | 1) {
		const target = index + direction;
		if (target < 0 || target >= badges.length) {
			return;
		}
		const next = [...badges];
		[next[index], next[target]] = [next[target], next[index]];
		setBadges(next);
	}
	async function saveLayout() {
		if (!authenticated) {
			toast.error("Sign in with Steam to save your profile layout");
			return;
		}
		try {
			const response = await fetch(
				new URL("/api/renown/profile", env.NEXT_PUBLIC_SERVER_URL),
				{
					body: JSON.stringify({
						badges,
						statDisplays: statSlots
							.filter((slot) => slot.unlocked)
							.map((slot) => slot.key),
					}),
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					method: "POST",
				}
			);
			if (!response.ok) {
				throw new Error("profile layout failed");
			}
			toast.success("Profile layout saved");
		} catch {
			toast.error("Sign in to save your profile layout");
		}
	}
	return (
		<section className="panel profile-layout-panel">
			<div className="section-heading">
				<div>
					<div className="eyebrow">PUBLIC PROFILE</div>
					<h2>Display loadout</h2>
				</div>
				<button
					className="small-action"
					disabled={!authenticated}
					onClick={saveLayout}
					type="button"
				>
					{authenticated ? "Save layout" : "Sign in to save"}
				</button>
			</div>
			<div className="profile-activity">
				<span
					className={`online-dot ${snapshot.profile.online ? "is-online" : ""}`}
				/>
				<strong>{snapshot.profile.online ? "Playing now" : "Offline"}</strong>
				{snapshot.profile.currentActivity ? (
					<span>
						{snapshot.profile.currentActivity.serverLabel} ·{" "}
						{findMapById(snapshot.profile.currentActivity.mapId)?.label ??
							snapshot.profile.currentActivity.mapId}{" "}
						· {snapshot.profile.currentActivity.status}
					</span>
				) : (
					<span>No active run</span>
				)}
			</div>
			<div className="profile-layout-columns">
				<div>
					<div className="eyebrow">STAT DISPLAY SLOTS · 9 MAX</div>
					<div className="profile-stat-slots">
						{statSlots.map((slot, index) => (
							<div
								className={`profile-stat-slot ${slot.unlocked ? "is-unlocked" : "is-locked"}`}
								key={slot.key}
							>
								<span className="profile-slot-number">{index + 1}</span>
								<div>
									<strong>{slot.label}</strong>
									<small>
										{slot.unlocked
											? slot.key === "timePlayedSeconds"
												? formatDuration(snapshot.defaultStats[slot.key])
												: formatNumber(snapshot.defaultStats[slot.key])
											: slot.requirement}
									</small>
								</div>
								<span className="profile-slot-actions">
									<button
										aria-label={`Move ${slot.label} up`}
										disabled={!slot.unlocked || index === 0}
										onClick={() => moveStat(index, -1)}
										type="button"
									>
										↑
									</button>
									<button
										aria-label={`Move ${slot.label} down`}
										disabled={!slot.unlocked || index === statSlots.length - 1}
										onClick={() => moveStat(index, 1)}
										type="button"
									>
										↓
									</button>
								</span>
							</div>
						))}
					</div>
				</div>
				<div>
					<div className="eyebrow">BADGE SLOTS · 5 MAX</div>
					<div className="profile-badge-slots">
						{badges.map((badge, index) => (
							<div className="profile-badge-slot" key={badge}>
								<span>{index + 1}</span>
								<strong>{badge}</strong>
								<span className="profile-slot-actions">
									<button
										aria-label={`Move ${badge} up`}
										disabled={index === 0}
										onClick={() => moveBadge(index, -1)}
										type="button"
									>
										↑
									</button>
									<button
										aria-label={`Move ${badge} down`}
										disabled={index === badges.length - 1}
										onClick={() => moveBadge(index, 1)}
										type="button"
									>
										↓
									</button>
								</span>
							</div>
						))}
					</div>
				</div>
			</div>
		</section>
	);
}

function LockerView({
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
					<div className="eyebrow eyebrow--accent">PROFILE & REWARDS</div>
					<h1>Locker</h1>
					<p>Show the run, the badges, and the cosmetics you earned.</p>
				</div>
				<div className="profile-emblem">
					<span>{snapshot.progression.careerLevel}</span>
					<small>
						{snapshot.progression.careerGrade} · TIER{" "}
						{snapshot.progression.careerTier}
					</small>
				</div>
			</div>
			<div className="locker-grid">
				<section className="panel profile-card">
					<div className="profile-card__avatar">M</div>
					<div className="eyebrow">OPERATION RECORD</div>
					<h2>{snapshot.profile.displayName}</h2>
					<p>{snapshot.profile.title} · Mission runner</p>
					<div className="profile-card__stats">
						<span>
							<strong>
								{formatNumber(snapshot.defaultStats.wavesCleared)}
							</strong>
							waves
						</span>
						<span>
							<strong>{formatNumber(snapshot.defaultStats.ducksEarned)}</strong>
							ducks
						</span>
						<span>
							<strong>{formatNumber(snapshot.defaultStats.revives)}</strong>
							revives
						</span>
					</div>
					<div className="title-chip">
						<BadgeCheck aria-hidden="true" /> {snapshot.profile.title}{" "}
						<small>equipped title</small>
					</div>
				</section>
				<SeasonTrack snapshot={snapshot} />
			</div>
			{authenticated ? null : (
				<AuthRequiredPanel surface="manage your Locker" />
			)}
			<ProfileLayout authenticated={authenticated} snapshot={snapshot} />
			<section className="panel cosmetics-panel">
				<div className="section-heading">
					<div>
						<div className="eyebrow">EARNED ITEMS</div>
						<h2>Badges and cosmetics</h2>
					</div>
					<span className="section-counter">
						{snapshot.profile.badges.length} earned
					</span>
				</div>
				{snapshot.profile.badges.length > 0 ? (
					<div className="cosmetic-grid">
						{snapshot.profile.badges.map((badge) => (
							<div className="cosmetic-card" key={badge}>
								<BadgeCheck aria-hidden="true" />
								<strong>{badge}</strong>
								<small>Equipped profile badge</small>
							</div>
						))}
					</div>
				) : (
					<div className="empty-state">
						<BadgeCheck aria-hidden="true" />
						<strong>No earned cosmetics yet</strong>
						<small>
							Complete operations or claim a pass reward to fill your locker.
						</small>
					</div>
				)}
			</section>
		</div>
	);
}

function LeaderboardPanel({ snapshot }: { snapshot: PortalSnapshot }) {
	const boards = [
		{ icon: InfinityIcon, key: "wave" as const, label: "Expedition waves" },
		{ icon: Trophy, key: "mission" as const, label: "Mission clear time" },
		{ icon: Sparkles, key: "season" as const, label: "Season 0" },
		{ icon: BarChart3, key: "career" as const, label: "Career level" },
	];
	return (
		<section className="panel leaderboard-panel">
			<div className="section-heading">
				<div>
					<div className="eyebrow">RANKED OPERATIONS</div>
					<h2>Leaderboards</h2>
				</div>
				<span className="section-counter">4 scopes</span>
			</div>
			<div className="leaderboard-grid">
				{boards.map(({ key, label, icon: Icon }) => (
					<div className="leaderboard-card" key={key}>
						<div className="leaderboard-card__heading">
							<Icon aria-hidden="true" />
							<strong>{label}</strong>
						</div>
						<div className="leaderboard-list">
							{snapshot.leaderboards[key].length > 0 ? (
								snapshot.leaderboards[key].map((entry) => (
									<div
										className={`leaderboard-entry ${entry.displayName === snapshot.profile.displayName ? "is-self" : ""}`}
										key={`${key}-${entry.rank}`}
									>
										<span className="leaderboard-rank">
											{entry.rank.toString().padStart(2, "0")}
										</span>
										<strong>{entry.displayName}</strong>
										<span>
											{key === "mission"
												? formatDuration(entry.value)
												: formatNumber(entry.value)}{" "}
											<small>{key === "mission" ? "clear" : entry.unit}</small>
										</span>
									</div>
								))
							) : (
								<div className="empty-state">
									<BarChart3 aria-hidden="true" />
									<small>No records yet</small>
								</div>
							)}
						</div>
					</div>
				))}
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

function MissionContractBoard({ snapshot }: { snapshot: PortalSnapshot }) {
	const featuredMapMissions = snapshot.missionCatalog.filter(
		(entry) => entry.mapId === snapshot.week.map.id
	);
	return (
		<section
			aria-label="Mission-specific and map-specific contracts"
			className="panel mission-contract-board contracker-shell"
			data-testid="mission-contract-board"
		>
			<div className="section-heading">
				<div>
					<div className="eyebrow">CONTRACKER · OPERATION BOARD</div>
					<h2>Contracts</h2>
				</div>
				<span className="section-counter">
					{snapshot.missionCatalog.length} missions ·{" "}
					{snapshot.mapContracts.length} maps
				</span>
			</div>
			<p className="mission-contract-board__intro">
				Choose an objective, activate its contract, and earn progress toward
				Renown rewards on every operation.
			</p>
			<div className="mission-contract-board__featured">
				<div className="eyebrow">
					{snapshot.week.map.label} · {featuredMapMissions.length} MvM routes
				</div>
				<div className="mission-contract-board__map-list">
					{featuredMapMissions.map((entry) => (
						<div className="mission-contract-card is-featured" key={entry.id}>
							<div className="mission-contract-card__topline">
								<span
									className={`mission-difficulty mission-difficulty--${entry.difficulty}`}
								>
									{entry.difficulty}
								</span>
								<span>{entry.waves} waves</span>
							</div>
							<strong>{entry.name}</strong>
							<small>{entry.waves}-wave operation</small>
						</div>
					))}
				</div>
			</div>
			<div className="eyebrow">OPERATION OBJECTIVES</div>
			<div className="mission-contract-board__map-contracts">
				{snapshot.mapContracts.map((contract) => (
					<div className="map-contract-chip" key={contract.id}>
						<strong>{contract.title}</strong>
						<small>{contract.description}</small>
					</div>
				))}
			</div>
			<div className="eyebrow">ALL MISSIONS</div>
			<div className="mission-contract-board__all">
				{snapshot.missionCatalog.map((entry) => {
					const contractId = `mission-${entry.id.replaceAll("_", "-")}-complete`;
					const contract = snapshot.missionContracts.find(
						(item) => item.id === contractId
					);
					return (
						<div
							className={`mission-contract-row ${entry.mapId === snapshot.week.map.id ? "is-featured" : ""}`}
							key={entry.id}
						>
							<span
								className={`mission-difficulty mission-difficulty--${entry.difficulty}`}
							>
								{entry.difficulty}
							</span>
							<div>
								<strong>{entry.name}</strong>
								<small>
									{findMapById(entry.mapId)?.label ?? entry.mapId} ·{" "}
									{entry.waves} waves
								</small>
							</div>
							<span className="mission-contract-row__goal">
								{contract?.title ?? "Mission clear"}
							</span>
							<span className="mission-contract-row__state">READY</span>
						</div>
					);
				})}
			</div>
		</section>
	);
}

function IntelView({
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
					<div className="eyebrow eyebrow--accent">OPERATION RECORD</div>
					<h1>Stats & Contracts</h1>
					<p>
						Track every wave, contract, star, duck, and match from one place.
					</p>
				</div>
				<div className="heading-callout">
					<span>OPERATION STATUS</span>
					<strong>UP TO DATE</strong>
					<small>Your progress is saved automatically</small>
				</div>
			</div>
			{authenticated ? null : <AuthRequiredPanel surface="view your records" />}
			<MatchResultPanel snapshot={snapshot} />
			<MissionContractBoard snapshot={snapshot} />
			<section className="panel stats-panel">
				<div className="section-heading">
					<div>
						<div className="eyebrow">CAREER STATISTICS</div>
						<h2>Operation record</h2>
					</div>
					<span className="section-counter">{STAT_ORDER.length} metrics</span>
				</div>
				<div className="stats-grid">
					{STAT_ORDER.map((key) => (
						<div className="stat-card" key={key}>
							<small>{STAT_LABELS[key]}</small>
							<strong>
								{key === "timePlayedSeconds"
									? formatDuration(snapshot.defaultStats[key])
									: formatNumber(snapshot.defaultStats[key])}
							</strong>
							<span>career total</span>
						</div>
					))}
				</div>
			</section>
			<LeaderboardPanel snapshot={snapshot} />
			<section className="panel session-panel">
				<div className="section-heading">
					<div>
						<div className="eyebrow">MATCH HISTORY</div>
						<h2>Mission & wave records</h2>
					</div>
					<span className="section-counter">
						{snapshot.recentRuns.length} matches
					</span>
				</div>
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
									{run.displayName} · {run.mission}
								</strong>
								<small>
									{run.serverLabel} · {run.mapId} ·{" "}
									{run.mode === "rift" ? "Mission" : "Expedition"}
								</small>
							</div>
							<span className="session-row__stats">
								<StarRating compact stars={run.stars} />
								<strong>W{run.wave}</strong>
								<small>
									{formatDuration(run.durationSeconds)} · +{run.ducksEarned}{" "}
									ducks
								</small>
							</span>
						</div>
					))}
				</div>
			</section>
			<section className="panel duck-pass-panel">
				<div className="section-heading">
					<div>
						<div className="eyebrow">SKILLED PASS · DUCKS</div>
						<h2>Clock the best outcomes</h2>
					</div>
					<span className="section-counter">
						{snapshot.progression.ducks} ducks
					</span>
				</div>
				<div className="duck-reward-grid">
					{snapshot.duckPassRewards.map((reward) => (
						<div
							className={`duck-reward ${reward.elite ? "is-elite" : ""}`}
							key={reward.level}
						>
							<span>{reward.level}</span>
							<strong>{reward.reward}</strong>
							<small>
								{reward.ducksRequired} ducks{" "}
								{reward.elite ? "· Elite earned" : ""}
							</small>
						</div>
					))}
				</div>
			</section>
			<section className="panel season-contracts-panel">
				<div className="section-heading">
					<div>
						<div className="eyebrow">
							{snapshot.season.label.toUpperCase()} ·{" "}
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
							title={contract.title}
						/>
					))}
				</div>
			</section>
			<section className="panel sync-panel">
				<div className="sync-panel__icon">
					<Radio aria-hidden="true" />
				</div>
				<div>
					<div className="eyebrow">OPERATION RECORD</div>
					<h2>Progress saved automatically</h2>
					<p>
						Your stats, contracts, match history, stars, and ducks are safe as
						you play.
					</p>
				</div>
				<span className="status-pill status-pill--expedition">READY</span>
			</section>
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
					<small>{onlinePlayers} mercs online</small>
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
	arsenal: "/loadout",
	intel: "/stats",
	locker: "/items",
	portal: "/play",
	shop: "/mann-co",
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
								active={tab === "locker"}
								icon={Boxes}
								label="ITEMS"
								onClick={() => openTab("locker")}
							/>
							<Tf2MenuButton
								active={tab === "arsenal"}
								icon={Swords}
								label="LOADOUT"
								onClick={() => openTab("arsenal")}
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
							active={tab === "intel"}
							detail="Contracts · stats · leaderboards"
							icon={BarChart3}
							label="STATS & CONTRACTS"
							onClick={() => openTab("intel")}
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
								{tab === "arsenal" ? (
									<ArsenalView
										authenticated={isAuthenticated}
										inventory={inventory}
										onInventoryChange={setInventory}
										snapshot={snapshot}
									/>
								) : null}
								{tab === "locker" ? (
									<LockerView
										authenticated={isAuthenticated}
										snapshot={snapshot}
									/>
								) : null}
								{tab === "intel" ? (
									<IntelView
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
									{isAuthenticated
										? `${snapshot.progression.seasonPassLevel}/${snapshot.progression.seasonPassMaxLevel}`
										: "SIGN IN"}
								</strong>
							</span>
							{isAuthenticated ? (
								<ProgressBar
									max={snapshot.progression.seasonPassMaxLevel}
									value={snapshot.progression.seasonPassLevel}
								/>
							) : (
								<small className="tf2-pass-dock__guest-note">
									STEAM ACCOUNT
								</small>
							)}
						</button>
						<button
							className="tf2-pass-dock__entry"
							onClick={() => setPassDialog("duck")}
							type="button"
						>
							<span className="tf2-pass-dock__row">
								<span>DUCK PASS</span>
								<strong>
									{isAuthenticated
										? `${snapshot.progression.duckPassLevel}/${snapshot.progression.duckPassMaxLevel}`
										: "SIGN IN"}
								</strong>
							</span>
							{isAuthenticated ? (
								<ProgressBar
									max={snapshot.progression.duckPassMaxLevel}
									value={snapshot.progression.duckPassLevel}
								/>
							) : (
								<small className="tf2-pass-dock__guest-note">
									STEAM ACCOUNT
								</small>
							)}
						</button>
					</section>
					{isAuthenticated && session ? (
						<div
							className="tf2-account-dock tf2-account-dock--signed-in"
							data-auth-state="signed-in"
						>
							<button
								className="user-chip"
								onClick={() => openTab("locker")}
								type="button"
							>
								<span className="user-chip__avatar">
									M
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
						onClick={() => toast.info("Close the browser tab to leave Renown")}
						type="button"
					>
						<span>✣</span> QUIT
					</button>
					<div className="tf2-footer__icons">
						<button onClick={() => openTab("intel")} type="button">
							<Trophy aria-hidden="true" />
						</button>
						<button onClick={() => openTab("locker")} type="button">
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

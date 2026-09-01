"use client";

import { env } from "@renown/env/web";
import type {
	GameModeId,
	PortalSnapshot,
	ShopItem,
	SpellShopItem,
	StatKey,
	TokenKind,
	TokenRecipe,
	TokenTier,
	WeaponSlot,
} from "@renown/game-data";
import {
	BOT_TIERS,
	DEFAULT_STATS,
	DUCK_PASS_REWARDS,
	findMapById,
	getPortalSnapshot,
	getSeasonLevelBadge,
	MODES,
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
	Crown,
	HeartPulse,
	Infinity as InfinityIcon,
	LockKeyhole,
	MapPinned,
	Radio,
	Shield,
	ShoppingBag,
	Sparkles,
	Star,
	Swords,
	Target,
	Trophy,
	Users,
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

type PortalTab = "portal" | "arsenal" | "locker" | "intel" | "shop";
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
	cp_badlands: "/assets/maps/mvm_mannworks.png",
	koth_viaduct: "/assets/maps/mvm_mannworks.png",
	mvm_bigrock: "/assets/maps/mvm_bigrock.png",
	mvm_coaltown: "/assets/maps/mvm_coaltown.png",
	mvm_decoy: "/assets/maps/mvm_decoy.png",
	mvm_ghost_town: "/assets/maps/mvm_ghost_town.png",
	mvm_mannhattan: "/assets/maps/mvm_mannhattan.png",
	mvm_mannworks: "/assets/maps/mvm_mannworks.png",
	mvm_rottenburg: "/assets/maps/mvm_rottenburg.png",
	pl_upward: "/assets/maps/mvm_mannworks.png",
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
const LOCAL_BADGE_ASSETS: Readonly<Record<string, string>> = {
	"Casual_Mode_Tier2.png": "/assets/tf2/casual-tier2.png",
	"Casual_Mode_Tier3.png": "/assets/tf2/casual-tier3.png",
	"Casual_Mode_Tier4.png": "/assets/tf2/casual-tier4.png",
	"Casual_Mode_Tier5.png": "/assets/tf2/casual-tier5.png",
	"Casual_Mode_Tier6.png": "/assets/tf2/casual-tier6.png",
	"Casual_Mode_Tier7.png": "/assets/tf2/casual-tier7.png",
	"Casual_Mode_Tier8.png": "/assets/tf2/casual-tier8.png",
};

const INITIAL_TOKEN_INVENTORY: TokenInventory = {
	"class:freelance:demoman": 20,
	"class:freelance:engineer": 20,
	"class:freelance:heavy": 20,
	"class:freelance:medic": 20,
	"class:freelance:pyro": 20,
	"class:freelance:scout": 30,
	"class:freelance:sniper": 20,
	"class:freelance:soldier": 24,
	"class:freelance:spy": 20,
	"class:mercenary:scout": 2,
	"class:mercenary:soldier": 1,
	"weapon:commando:melee": 2,
	"weapon:freelance:primary": 44,
	"weapon:freelance:secondary": 24,
	"weapon:mercenary:melee": 12,
};

const MATCH_MVPS = [
	{
		initials: "JX",
		metric: "18,420",
		name: "Jax",
		role: "CREDIT RUNNER",
		tone: "gold",
		unit: "CREDITS XP",
	},
	{
		initials: "MS",
		metric: "9,860",
		name: "Moss",
		role: "FIELD MEDIC",
		tone: "blue",
		unit: "HEALING",
	},
	{
		initials: "VE",
		metric: "74",
		name: "Vee",
		role: "WAVE BREAKER",
		tone: "red",
		unit: "ROBOTS",
	},
] as const;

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
function rewardSummary(reward: {
	bonusXp: number;
	cosmetic: string;
	badge: string;
	title: string;
}): string {
	return (
		[
			reward.bonusXp > 0 ? `+${formatNumber(reward.bonusXp)} XP` : null,
			reward.cosmetic || null,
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

function MapHero({ mode, mapId }: { mode: GameModeId; mapId: string }) {
	const map = findMapById(mapId);
	const caption =
		mode === "expedition"
			? "INFINITE DROP ZONE"
			: mode === "aot"
				? "BREACH LINE ACTIVE"
				: "MISSION ROUTE LOCKED";
	const routeLabel =
		mode === "expedition"
			? "TODAY'S EXPEDITION"
			: mode === "aot"
				? "AOT BREACH"
				: "TODAY'S MISSION";
	const routeDescription =
		mode === "expedition"
			? "Infinite waves · credits become XP"
			: mode === "aot"
				? "Normal map · PvE invasion"
				: "8-wave route · clear for stars";
	return (
		<div
			aria-label={"Map preview of " + mapId}
			className="map-hero"
			data-testid="map-hero"
			role="img"
		>
			<Image
				alt=""
				className="map-hero__image"
				fill
				priority={mapId === "mvm_mannworks"}
				sizes="(max-width: 980px) 100vw, 54vw"
				src={MAP_HERO_IMAGE_URLS[mapId] ?? MAP_HERO_IMAGE_URLS.mvm_mannworks}
			/>
			<div className="map-hero__fade" />
			<div className="map-hero__copy">
				<span className="eyebrow">{routeLabel}</span>
				<h3>{map?.label ?? mapId}</h3>
				<p>{routeDescription}</p>
				<small>{caption}</small>
			</div>
			<div className="map-hero__topline">
				<span className="map-chip">
					<MapPinned aria-hidden="true" /> {mapId}
				</span>
				<span className="map-chip map-chip--quiet">{caption}</span>
			</div>
			<div className="map-hero__footer">
				<span>TF2 CASUAL MAP VIEW</span>
				<span>ROTATION READY</span>
			</div>
		</div>
	);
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
				<p>{description}</p>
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

function TierLegend() {
	return (
		<section className="panel tier-panel">
			<div className="section-heading">
				<div>
					<div className="eyebrow">THREAT RADAR</div>
					<h2>Tier roll</h2>
				</div>
				<span className="section-counter">01-06</span>
			</div>
			<div className="tier-list">
				{BOT_TIERS.map((tier) => (
					<div className="tier-row" key={tier.id}>
						<span className={`tier-swatch tier-swatch--${tier.id}`} />
						<div className="tier-row__name">
							<strong>{tier.label}</strong>
							<small>{tier.colorName} outline</small>
						</div>
						<span className="tier-row__loot">
							{tier.scale.toFixed(2)}x · {tier.lootMultiplier}x loot
						</span>
					</div>
				))}
			</div>
			<div className="tier-note">
				<Shield aria-hidden="true" />
				<span>
					Existing MvM bots only. Size caps at 2.0x so rare threats clear
					corridors.
				</span>
			</div>
			<div className="tier-note tier-note--health">
				<HeartPulse aria-hidden="true" />
				<span>
					Solemn Vow protocol active. Every merc can read enemy health.
				</span>
			</div>
		</section>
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
				<button className="text-button" type="button">
					View 100-level pass <ArrowUpRight aria-hidden="true" />
				</button>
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
				<div className="reward-node reward-node--done">
					<BadgeCheck aria-hidden="true" />
					<span>{Math.max(1, progression.seasonPassLevel - 1)}</span>
					<small>Mission badge</small>
				</div>
				<div className="reward-node reward-node--active">
					<Sparkles aria-hidden="true" />
					<span>{progression.seasonPassLevel}</span>
					<small>Chat title</small>
				</div>
				<div className="reward-node">
					<WandSparkles aria-hidden="true" />
					<span>{Math.min(100, progression.seasonPassLevel + 1)}</span>
					<small>Trail / aura</small>
				</div>
				<div className="reward-node">
					<Crown aria-hidden="true" />
					<span>100</span>
					<small>Season finale cosmetic</small>
				</div>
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
					max={DUCK_PASS_REWARDS.at(-1)?.ducksRequired ?? 105}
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

function ActivityPanel({ snapshot }: { snapshot: PortalSnapshot }) {
	function join(
		serverId: string,
		connectAddress: string | null,
		openSlots: number
	) {
		if (openSlots <= 0) {
			toast.error("That server is full");
			return;
		}
		if (connectAddress) {
			window.location.href = `steam://connect/${connectAddress}`;
			return;
		}
		toast.success(`Join handoff queued for ${serverId}`);
	}
	return (
		<section className="panel activity-panel">
			<div className="section-heading">
				<div>
					<div className="eyebrow">LIVE ACTIVITY</div>
					<h2>Who is in the field</h2>
				</div>
				<span className="section-counter">server heartbeat · 3m</span>
			</div>
			<div className="activity-grid">
				{snapshot.activity.map((server) => {
					const openSlots = server.maxPlayers - server.players;
					return (
						<article className="activity-card" key={server.id}>
							<div className="activity-card__top">
								<span
									className={`activity-status activity-status--${server.status}`}
								>
									<i />
									{server.status}
								</span>
								<span>{openSlots} slots open</span>
							</div>
							<div className="activity-card__title">
								<strong>{server.label}</strong>
								<small>
									{findMapById(server.mapId)?.label ?? server.mapId} ·{" "}
									{server.mode === "rift"
										? "Mission"
										: server.mode === "aot"
											? "AOT"
											: "Expedition"}
								</small>
							</div>
							<div className="activity-card__run">
								<span>{server.mission}</span>
								<strong>
									{server.players}/{server.maxPlayers}
								</strong>
							</div>
							<div className="activity-card__members">
								{server.members.slice(0, 4).map((member) => (
									<span
										key={`${server.id}-${member.displayName}`}
										title={member.status}
									>
										<i />
										{member.displayName}
									</span>
								))}
								{server.players > server.members.length ? (
									<small>+{server.players - server.members.length} mercs</small>
								) : null}
							</div>
							<button
								className="small-action activity-card__join"
								disabled={openSlots <= 0}
								onClick={() =>
									join(server.id, server.connectAddress, openSlots)
								}
								type="button"
							>
								Join game
							</button>
						</article>
					);
				})}
			</div>
		</section>
	);
}

function PortalView({
	snapshot,
	mode,
	onModeChange,
	queueState,
	onQueue,
}: {
	snapshot: PortalSnapshot;
	mode: GameModeId;
	onModeChange: (mode: GameModeId) => void;
	queueState: boolean;
	onQueue: () => void;
}) {
	const modeDefinition =
		snapshot.featuredModes.find((entry) => entry.id === mode) ?? MODES[0];
	const map =
		mode === "rift"
			? snapshot.week.map
			: mode === "expedition"
				? snapshot.today.map
				: (findMapById("cp_badlands") ?? snapshot.today.map);
	const contract =
		mode === "rift" ? snapshot.week.mission : snapshot.today.contract;
	return (
		<div className="portal-screen">
			<div className="page-heading">
				<div>
					<div className="eyebrow eyebrow--accent">
						<span className="live-dot" /> PORTAL ONLINE ·{" "}
						{snapshot.today.dateKey} ·{" "}
						{snapshot.seasonalTheme.label.toUpperCase()}
					</div>
					<h1>The portal is open.</h1>
					<p>
						Pick a contract. Bring the right token. Turn MvM credits into XP.
					</p>
					<small className="seasonal-announcement">
						{snapshot.seasonalTheme.announcement}
					</small>
				</div>
				<div className="heading-callout">
					<span>SERVER STATUS</span>
					<strong>10-merc MvM ready</strong>
					<small>Daily rotation is live</small>
				</div>
			</div>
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
						{snapshot.featuredEvent.label} · {snapshot.featuredEvent.multiplier}
						x XP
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
			<div aria-label="Renown game modes" className="mode-tabs" role="tablist">
				{snapshot.featuredModes.map((entry) => (
					<button
						aria-selected={entry.id === mode}
						className={`mode-tab mode-tab--${entry.accent} ${entry.id === mode ? "is-active" : ""}`}
						key={entry.id}
						onClick={() => onModeChange(entry.id)}
						role="tab"
						type="button"
					>
						<ModeGlyph mode={entry.id} />
						<span>
							<strong>{entry.label}</strong>
							<small>{entry.eyebrow}</small>
						</span>
					</button>
				))}
			</div>
			<div className="portal-grid">
				<section aria-label="Featured map" className="map-panel panel">
					<div className="map-panel__header">
						<div>
							<span className="eyebrow">MAP PREVIEW</span>
							<h2>{map.label}</h2>
						</div>
						<span className={`mode-badge mode-badge--${mode}`}>
							{modeDefinition.label.toUpperCase()}
						</span>
					</div>
					<MapHero mapId={map.id} mode={mode} />
					<div className="map-panel__footer">
						<div className="map-stat">
							<Users aria-hidden="true" />
							<span>
								<strong>{mode === "aot" ? "12" : "10"}</strong> party cap
							</span>
						</div>
						<div className="map-stat">
							<Waves aria-hidden="true" />
							<span>
								<strong>{mode === "expedition" ? "∞" : "04 / 08"}</strong>{" "}
								{mode === "expedition" ? "wave depth" : "wave ready"}
							</span>
						</div>
						<div className="map-stat">
							<Star aria-hidden="true" />
							<span>
								<strong>5</strong> star max
							</span>
						</div>
					</div>
				</section>
				<section className="panel mission-panel">
					<div className="section-heading">
						<div>
							<div className="eyebrow">
								{modeDefinition.eyebrow.toUpperCase()}
							</div>
							<h2>
								{mode === "rift"
									? snapshot.week.mission.title
									: mode === "expedition"
										? "Caliginous Caper"
										: "Badlands breach"}
							</h2>
						</div>
						<span className={`status-pill status-pill--${mode}`}>
							{mode === "expedition"
								? "ENDLESS"
								: mode === "aot"
									? "PVE"
									: "8 / 10 READY"}
						</span>
					</div>
					<p className="mission-description">{modeDefinition.description}</p>
					<div className="mission-objective">
						<Target aria-hidden="true" />
						<span>
							<small>OBJECTIVE</small>
							<strong>{modeDefinition.objective}</strong>
						</span>
					</div>
					<div className="mission-reward">
						<div>
							<span className="eyebrow">ROTATION REWARD</span>
							<strong>{rewardSummary(contract.reward)}</strong>
						</div>
						<div className="reward-bars">
							<i />
							<i />
							<i />
						</div>
					</div>
					<div className="mission-facts">
						<span>
							<MapPinned aria-hidden="true" /> {map.origin}
						</span>
						<span>
							<Radio aria-hidden="true" /> {modeDefinition.cadence}
						</span>
					</div>
					{mode === "expedition" ? (
						<div className="mode-rules">
							<span>
								<Zap aria-hidden="true" /> unlimited ammo
							</span>
							<span>
								<HeartPulse aria-hidden="true" /> regen out of combat
							</span>
							<span>
								<Radio aria-hidden="true" /> flag pressure only
							</span>
							<span>
								<WandSparkles aria-hidden="true" /> team contracts loop
							</span>
						</div>
					) : null}
					<button
						className={`queue-button ${queueState ? "is-queued" : ""}`}
						data-testid="queue-button"
						onClick={onQueue}
						type="button"
					>
						<span className="queue-button__dot" />
						{queueState ? "Party found · cancel" : "Join party"}
					</button>
				</section>
			</div>
			<ActivityPanel snapshot={snapshot} />
			<div className="below-grid">
				<section className="panel contracts-panel">
					<div className="section-heading">
						<div>
							<div className="eyebrow">TODAY · MAP-SPECIFIC</div>
							<h2>Daily jobs</h2>
						</div>
						<button className="text-button" type="button">
							Open board <ArrowUpRight aria-hidden="true" />
						</button>
					</div>
					<ContractRow
						accent="#e66a4a"
						description={snapshot.today.contract.description}
						goal={snapshot.today.contract.goal}
						progress={snapshot.today.contract.progress}
						reward={snapshot.today.contract.reward}
						title={snapshot.today.contract.title}
					/>
					<ContractRow
						accent="#d9a441"
						description="Collect stars on fast waves; ducks go to the skill pass."
						goal={5}
						progress={3}
						reward={{
							badge: "",
							bonusXp: 0,
							cosmetic: "duck-pass",
							title: "Duckling",
						}}
						title="Clock the route"
					/>
					<ContractRow
						accent="#68a7ff"
						description="Complete daily jobs to unlock this week's 100,000 XP 2x bank."
						goal={snapshot.progression.weeklyDailyStreakGoal}
						progress={snapshot.progression.weeklyDailyStreak}
						reward={{
							badge: "",
							bonusXp: 0,
							cosmetic: "weekly-boost",
							title: "Credit surge",
						}}
						title="Daily streak"
					/>
				</section>
				<TierLegend />
			</div>
			<SeasonTrack snapshot={snapshot} />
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
	const [owned, setOwned] = useState<Set<string>>(
		() => new Set(snapshot.profile.spellTokens)
	);
	function equip(spellId: string) {
		if (!owned.has(spellId)) {
			toast.error("Find that spell token first");
			return;
		}
		setEquipped(spellId as typeof equipped);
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
				Spell pickups are enabled on every map. Find spell tokens in the field,
				then equip exactly one type at a time.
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
							: "Use sm_renown_spell after finding a token"}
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
			<button
				className="text-button"
				onClick={() => setOwned(new Set([...owned, "meteor_shower"]))}
				type="button"
			>
				Demo unlock pickup <ArrowUpRight aria-hidden="true" />
			</button>
		</section>
	);
}

function ArsenalView({
	snapshot,
	inventory,
	onInventoryChange,
}: {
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
	ownedSpellItems,
	onBuySpell,
	onSpellSlotChange,
	snapshot,
	spellSlot,
	spellShards,
}: {
	ownedSpellItems: ReadonlySet<string>;
	onBuySpell: (item: SpellShopItem, slot: WeaponSlot) => void;
	onSpellSlotChange: (slot: WeaponSlot) => void;
	snapshot: PortalSnapshot;
	spellSlot: WeaponSlot;
	spellShards: number;
}) {
	async function purchase(slug: string) {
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
					<strong>08 AU bars</strong>
					<small>Purchased only · cosmetic lane</small>
				</div>
			</div>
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

function ProfileLayout({ snapshot }: { snapshot: PortalSnapshot }) {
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
				<button className="small-action" onClick={saveLayout} type="button">
					Save layout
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
						{snapshot.profile.currentActivity.mapId} ·{" "}
						{snapshot.profile.currentActivity.status}
					</span>
				) : (
					<span>No active run</span>
				)}
				{snapshot.profile.currentActivity ? (
					<button
						className="profile-join"
						onClick={() =>
							toast.success(
								`Join handoff queued for ${snapshot.profile.currentActivity?.serverLabel}`
							)
						}
						type="button"
					>
						Join game
					</button>
				) : null}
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
												? formatDuration(DEFAULT_STATS[slot.key])
												: formatNumber(DEFAULT_STATS[slot.key])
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

function LockerView({ snapshot }: { snapshot: PortalSnapshot }) {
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
					<div className="eyebrow">FIELD RECORD</div>
					<h2>{snapshot.profile.displayName}</h2>
					<p>{snapshot.profile.title} · Mission runner</p>
					<div className="profile-card__stats">
						<span>
							<strong>{formatNumber(DEFAULT_STATS.wavesCleared)}</strong>waves
						</span>
						<span>
							<strong>{formatNumber(DEFAULT_STATS.ducksEarned)}</strong>ducks
						</span>
						<span>
							<strong>{formatNumber(DEFAULT_STATS.revives)}</strong>revives
						</span>
					</div>
					<div className="title-chip">
						<BadgeCheck aria-hidden="true" /> {snapshot.profile.title}{" "}
						<small>equipped title</small>
					</div>
				</section>
				<SeasonTrack snapshot={snapshot} />
			</div>
			<ProfileLayout snapshot={snapshot} />
			<section className="panel cosmetics-panel">
				<div className="section-heading">
					<div>
						<div className="eyebrow">UNLOCKED THIS SEASON</div>
						<h2>Badges, auras & sheens</h2>
					</div>
					<span className="section-counter">05 / 05</span>
				</div>
				<div className="cosmetic-grid">
					<div className="cosmetic-card cosmetic-card--red">
						<Trophy aria-hidden="true" />
						<strong>Mission runner</strong>
						<small>Complete 3 weekly Missions</small>
					</div>
					<div className="cosmetic-card cosmetic-card--blue">
						<Radio aria-hidden="true" />
						<strong>Portal regular</strong>
						<small>Play on 7 daily maps</small>
					</div>
					<div className="cosmetic-card cosmetic-card--gold">
						<Sparkles aria-hidden="true" />
						<strong>Resource runner</strong>
						<small>Secure a bonus pickup</small>
					</div>
					<div className="cosmetic-card">
						<WandSparkles aria-hidden="true" />
						<strong>Signal aura</strong>
						<small>Premium cosmetic only</small>
					</div>
					<div className="cosmetic-card">
						<Crown aria-hidden="true" />
						<strong>Elite sheen</strong>
						<small>Skill-track reward</small>
					</div>
				</div>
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
					<div className="eyebrow">RANKED FIELD RECORD</div>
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
							{snapshot.leaderboards[key].map((entry) => (
								<div
									className={`leaderboard-entry ${entry.displayName === "Jax" ? "is-self" : ""}`}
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
							))}
						</div>
					</div>
				))}
			</div>
		</section>
	);
}

function MatchResultPanel({ snapshot }: { snapshot: PortalSnapshot }) {
	const run =
		snapshot.recentRuns.find((entry) => entry.completed) ??
		snapshot.recentRuns[0];
	const mapId = run?.mapId ?? snapshot.week.map.id;
	const map = findMapById(mapId);
	const stars = run?.stars ?? 5;
	const waveStars =
		run?.waveStars.length > 0 ? run.waveStars : [1, 2, 3, 3, 4, 4, 5, 5];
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
							{run?.mission ?? "Machine Massacre"} ·{" "}
							{run?.serverLabel ?? "Missions · Chicago"}
						</p>
					</div>
					<div className="match-result__stamp">CLEAR</div>
				</div>
				<div className="match-result__score">
					<StarRating stars={stars} />
					<strong>{stars} / 5 stars</strong>
					<span>Fast route bonus · ducks added to the skilled pass</span>
				</div>
				<div className="match-result__metrics">
					<span>
						<small>TIME</small>
						<strong>{formatDuration(run?.durationSeconds ?? 402)}</strong>
					</span>
					<span>
						<small>WAVE</small>
						<strong>{String(run?.wave ?? 8).padStart(2, "0")} / 08</strong>
					</span>
					<span>
						<small>CREDITS XP</small>
						<strong>+{formatNumber(18_420)}</strong>
					</span>
					<span>
						<small>DUCKS</small>
						<strong>+{run?.ducksEarned ?? 5}</strong>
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
						<div className="eyebrow">MVP BOARD</div>
						<div className="mvp-list">
							{MATCH_MVPS.map((player, index) => (
								<div
									className={"mvp-row mvp-row--" + player.tone}
									key={player.name}
								>
									<span className="mvp-row__rank">0{index + 1}</span>
									<span className="mvp-row__avatar">{player.initials}</span>
									<span className="mvp-row__copy">
										<strong>{player.name}</strong>
										<small>{player.role}</small>
									</span>
									<span className="mvp-row__metric">
										<strong>{player.metric}</strong>
										<small>{player.unit}</small>
									</span>
								</div>
							))}
						</div>
					</div>
				</div>
				<div className="match-result__footer">
					<span>Records synced · mission, wave, stats, and contracts</span>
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
			className="panel mission-contract-board"
			data-testid="mission-contract-board"
		>
			<div className="section-heading">
				<div>
					<div className="eyebrow">POPULATION CONTRACTS · SERVER CATALOG</div>
					<h2>Mission board</h2>
				</div>
				<span className="section-counter">
					{snapshot.missionCatalog.length} missions ·{" "}
					{snapshot.mapContracts.length} maps
				</span>
			</div>
			<p className="mission-contract-board__intro">
				The active map is detected from the TF2 map name and the live{" "}
				<code>tf_mvm_popfile</code>. Every population file gets a clear
				contract, a final-wave contract, and a contract for its signature
				pressure.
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
							<small>{entry.popfile}</small>
						</div>
					))}
				</div>
			</div>
			<div className="eyebrow">MAP SIGNATURES</div>
			<div className="mission-contract-board__map-contracts">
				{snapshot.mapContracts.map((contract) => (
					<div className="map-contract-chip" key={contract.id}>
						<strong>{contract.title}</strong>
						<small>{contract.description}</small>
					</div>
				))}
			</div>
			<div className="eyebrow">ALL POPULATION FILES</div>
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
									{entry.mapId} · {entry.popfile} · {entry.waves} waves
								</small>
							</div>
							<span className="mission-contract-row__goal">
								{contract?.title ?? "Mission clear"}
							</span>
							<a href={entry.sourceUrl} rel="noreferrer" target="_blank">
								POP
							</a>
						</div>
					);
				})}
			</div>
		</section>
	);
}

function IntelView({ snapshot }: { snapshot: PortalSnapshot }) {
	return (
		<div className="content-stack">
			<div className="page-heading">
				<div>
					<div className="eyebrow eyebrow--accent">SERVER TELEMETRY</div>
					<h1>Intel</h1>
					<p>
						Every wave, stat, contract, star, duck, and run record is captured
						on the server.
					</p>
				</div>
				<div className="heading-callout">
					<span>SYNC STATUS</span>
					<strong>SQLite → backend</strong>
					<small>Activity heartbeat healthy</small>
				</div>
			</div>
			<MatchResultPanel snapshot={snapshot} />
			<MissionContractBoard snapshot={snapshot} />
			<section className="panel stats-panel">
				<div className="section-heading">
					<div>
						<div className="eyebrow">CAREER STATISTICS</div>
						<h2>Field record</h2>
					</div>
					<span className="section-counter">{STAT_ORDER.length} metrics</span>
				</div>
				<div className="stats-grid">
					{STAT_ORDER.map((key) => (
						<div className="stat-card" key={key}>
							<small>{STAT_LABELS[key]}</small>
							<strong>
								{key === "timePlayedSeconds"
									? formatDuration(DEFAULT_STATS[key])
									: formatNumber(DEFAULT_STATS[key])}
							</strong>
							<span>{key === "deaths" ? "keep it tidy" : "career total"}</span>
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
									{run.mode === "rift"
										? "Mission"
										: run.mode === "aot"
											? "AOT"
											: "Expedition"}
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
					{DUCK_PASS_REWARDS.map((reward) => (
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
					<button className="text-button" type="button" />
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
					<div className="eyebrow">SOURCE SERVER PIPELINE</div>
					<h2>SQLite-first tracking</h2>
					<p>
						Stats, time, waves, matches, and contract progress are stored
						locally, then sent in signed snapshots. A missed sync never loses
						the record.
					</p>
				</div>
				<span className="status-pill status-pill--expedition">ONLINE</span>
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
	mode,
	onModeChange,
	onQueue,
	queueState,
	snapshot,
}: {
	mode: GameModeId;
	onModeChange: (mode: GameModeId) => void;
	onQueue: () => void;
	queueState: boolean;
	snapshot: PortalSnapshot;
}) {
	const modeItems: readonly {
		detail: string;
		id: GameModeId;
		icon: typeof Radio;
		label: string;
	}[] = [
		{
			detail: `${snapshot.week.map.label} · 8-wave route`,
			icon: Zap,
			id: "rift",
			label: "MISSIONS",
		},
		{
			detail: `${snapshot.today.map.label} · infinite waves`,
			icon: InfinityIcon,
			id: "expedition",
			label: "EXPEDITIONS",
		},
		{
			detail: "Normal maps · PvE breach",
			icon: Crosshair,
			id: "aot",
			label: "ATTACK ON TEUFORT",
		},
	];
	const onlinePlayers = snapshot.activity.reduce(
		(total, server) => total + server.players,
		0
	);
	return (
		<section aria-labelledby="tf2-menu-home-title" className="tf2-menu-home">
			<div className="tf2-menu-home__eyebrow">RENOWN.TF · SEASON 0</div>
			<h1 id="tf2-menu-home-title">START PLAYING</h1>
			<p>
				Pick a mode, join the field, and turn every MvM credit into career XP.
			</p>
			<div className="tf2-menu-home__modes">
				{modeItems.map(({ detail, icon: Icon, id, label }) => (
					<button
						className={`tf2-mode-choice ${mode === id ? "is-selected" : ""}`}
						key={id}
						onClick={() => onModeChange(id)}
						type="button"
					>
						<span className="tf2-mode-choice__icon">
							<Icon aria-hidden="true" />
						</span>
						<span>
							<strong>{label}</strong>
							<small>{detail}</small>
						</span>
					</button>
				))}
			</div>
			<div className="tf2-menu-home__status">
				<span>
					<strong>DAILY ROTATION</strong>
					<small>{snapshot.today.map.label}</small>
				</span>
				<span>
					<strong>WEEKLY MISSION</strong>
					<small>{snapshot.week.mission.title}</small>
				</span>
				<span>
					<strong>FIELD STATUS</strong>
					<small>{onlinePlayers} mercs online</small>
				</span>
			</div>
			<div className="tf2-menu-home__progression">
				<Image
					alt="Season badge"
					className="tf2-menu-home__progression-badge"
					height={54}
					src={localBadgeAsset(
						getSeasonLevelBadge(snapshot.progression.seasonPassLevel).imageUrl
					)}
					unoptimized
					width={86}
				/>
				<div>
					<span>CASUAL CURVE · SEASON XP</span>
					<strong>
						LVL {snapshot.progression.seasonPassLevel} ·{" "}
						{formatNumber(snapshot.progression.seasonXp)} XP
					</strong>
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
				</div>
			</div>
			<button className="tf2-start-button" onClick={onQueue} type="button">
				<span>{queueState ? "CANCEL SEARCH" : "FIND A GAME"}</span>
			</button>
		</section>
	);
}

type RenownPortalProps = {
	initialMode?: GameModeId;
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
	initialTab = "portal",
}: RenownPortalProps = {}) {
	const router = useRouter();
	const [tab, setTab] = useState<PortalTab>(initialTab);
	const [mode, setMode] = useState<GameModeId>(initialMode);
	const [snapshot, setSnapshot] = useState<PortalSnapshot>(() =>
		getPortalSnapshot(new Date())
	);
	const [inventory, setInventory] = useState<TokenInventory>(
		INITIAL_TOKEN_INVENTORY
	);
	const [queueState, setQueueState] = useState(false);
	const [spellShards, setSpellShards] = useState(snapshot.profile.spellShards);
	const [spellSlot, setSpellSlot] = useState<WeaponSlot>("primary");
	const [ownedSpellItems, setOwnedSpellItems] = useState<Set<string>>(
		() => new Set(snapshot.profile.ownedSpellItems)
	);
	const [showRoute, setShowRoute] = useState(
		initialTab !== "portal" || initialMode !== "rift"
	);
	function openHome() {
		setTab("portal");
		setShowRoute(false);
		router.push("/");
	}
	function openTab(nextTab: PortalTab) {
		setTab(nextTab);
		setShowRoute(true);
		router.push(TAB_ROUTES[nextTab]);
	}
	function openMode(nextMode: GameModeId) {
		setMode(nextMode);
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
					{ cache: "no-store", signal: controller.signal }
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
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
				}
			}
		}
		void load();
		return () => controller.abort();
	}, []);
	function queue() {
		setQueueState((current) => !current);
		toast.success(
			queueState
				? "Party search cancelled"
				: "Party search started · 4 mercs ready"
		);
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
								<Crown aria-hidden="true" />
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
							active={tab === "portal" && !showRoute}
							detail="Choose a mode and find a party"
							icon={Radio}
							label="START PLAYING"
							onClick={openHome}
						/>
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
						<h2 id="tf2-record-label">FIELD RECORD</h2>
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
						<div className="tf2-route-window">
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
										queueState={queueState}
										snapshot={snapshot}
									/>
								) : null}
								{tab === "arsenal" ? (
									<ArsenalView
										inventory={inventory}
										onInventoryChange={setInventory}
										snapshot={snapshot}
									/>
								) : null}
								{tab === "locker" ? <LockerView snapshot={snapshot} /> : null}
								{tab === "intel" ? <IntelView snapshot={snapshot} /> : null}
								{tab === "shop" ? (
									<ShopView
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
						<Tf2MenuHome
							mode={mode}
							onModeChange={setMode}
							onQueue={queue}
							queueState={queueState}
							snapshot={snapshot}
						/>
					)}
				</section>

				<div className="tf2-currency-dock tf2-item-counts">
					<span
						aria-label={`XP ${formatNumber(snapshot.progression.careerXp)} from MvM credits`}
						role="img"
						title="XP · MvM credits"
					>
						<Image
							alt=""
							className="tf2-currency-dock__image tf2-currency-dock__image--cash"
							height={18}
							src={MVM_CASH_IMAGE_URL}
							width={25}
						/>
						<strong>{formatNumber(snapshot.progression.careerXp)}</strong>
					</span>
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
						<strong>08</strong>
					</span>
				</div>
				<div className="tf2-account-dock">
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
						<span>
							<strong>
								{snapshot.profile.displayName.replace("Mercenary ", "")}
							</strong>
							<small>
								SEASON LVL {snapshot.progression.seasonLevel} · CAREER LVL{" "}
								{snapshot.progression.careerLevel}
							</small>
						</span>
					</button>
				</div>

				<button
					aria-label="Open notifications"
					className="tf2-mail-button"
					onClick={() => toast.info("No new field notices")}
					type="button"
				>
					<Radio aria-hidden="true" />
				</button>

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
							onClick={() => toast.info("No new field notices")}
							type="button"
						>
							<HeartPulse aria-hidden="true" />
						</button>
					</div>
					<button
						className="tf2-footer__button"
						onClick={() =>
							toast.info("Options are coming to the field console")
						}
						type="button"
					>
						<span>⚙</span> OPTIONS
					</button>
					<button
						className="tf2-footer__button tf2-footer__button--wide"
						onClick={() =>
							toast.info("Advanced options are coming to the field console")
						}
						type="button"
					>
						<span>⚙</span> ADV. OPTIONS
					</button>
				</footer>
			</div>
		</main>
	);
}

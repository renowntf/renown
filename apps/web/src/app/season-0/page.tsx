import { MVM_MISSIONS, PLAYLISTS, robotsOfMission } from "@renown/game-data";
import type { Metadata } from "next";
import Image from "next/image";

import { JoinSteps, PlayOrEnlistLink } from "@/components/enlist-cta";
import { GateNote } from "@/components/gate-note";
import { Glyph } from "@/components/portal/shared";
import { CrateDemo } from "@/components/season-0/crate-demo";
import { type NavPart, PartNav } from "@/components/season-0/part-nav";
import { SquadBoard } from "@/components/season-0/squad-board";
import { TokenCraft } from "@/components/season-0/token-craft";

import "../../styles/update.css";
import "../../styles/update-more.css";
import "../../styles/update-tour.css";

// The Season 0 major update page, in the shape of Valve's own TF2 update
// minisites: a painted header, a memo that says what this is, numbered parts
// with art, a case of new items, and the full list of changes at the end.

export const metadata: Metadata = {
	description:
		"Renown Season 0: The Foundry. Co-op Mann vs. Machine for Team Fortress 2, with four playlists, contracts, medals and a season to climb.",
	title: "Season 0: The Foundry",
};

const MEDALS = [
	["killfeed-regular", "Killfeed Regular", "Destroy 250 robots"],
	["giant-slayer", "Giant Slayer", "Destroy 18 giants"],
	["tank-buster", "Tank Buster", "Destroy 6 tanks"],
	["nest-breaker", "Nest Breaker", "Destroy 20 robot buildings"],
	["buster-control", "Buster Control", "Destroy 12 Sentry Busters"],
	["hatch-guardian", "Hatch Guardian", "Force 15 bomb resets"],
	["field-medic", "Field Medic", "Heal 100,000 health"],
	["heavy-hitter", "Heavy Hitter", "Deal 500,000 damage"],
	["boss-breaker", "Boss Breaker", "Deal 80,000 boss damage"],
	["clean-sightlines", "Clean Sightlines", "Land 75 headshots"],
	["backstab-bulletin", "Backstab Bulletin", "Land 30 backstabs"],
	["hold-the-line", "Hold the Line", "Revive 24 teammates"],
	["credit-runner", "Credit Runner", "Collect 5,000 credits"],
	["team-player", "Team Player", "Get 200 assists"],
	["rough-day", "Rough Day", "Take 100,000 damage"],
	["engineer-shift", "Engineer Shift", "Build 60 buildings"],
	["wave-sweep", "Wave Sweep", "Clear 40 waves"],
	["season-finisher", "Season Finisher", "Finish 10 missions"],
] as const;

const SPELLS = [
	["fireball", "Fireball"],
	["bats", "Bats"],
	["healing-aura", "Healing Aura"],
	["meteor-shower", "Meteor Shower"],
	["teleport", "Teleport"],
	["invisibility", "Invisibility"],
	["plague", "Plague"],
	["skeleton-horde", "Skeleton Horde"],
] as const;

/**
 * Renown against stock Mann vs. Machine, line by line. Only what the game does
 * today (checked against the plugin's defaults); later features stay out.
 */
const VERSUS: readonly (readonly [string, string, string])[] = [
	["The team", "6 mercs", "Up to 10 mercs on one team"],
	[
		"How it looks",
		"First person",
		"An over-the-shoulder third-person view, so you see your merc and the swarm around you",
	],
	[
		"Going down",
		"Wait out the respawn timer",
		"Teammates stand on your grave to bring you back. Two helpers do it faster",
	],
	[
		"The robots",
		"The same wave, the same spawn, every time",
		"Some robots roll a threat grade, Civilian to Elite: bigger, tougher, and dropped in away from the robot spawn",
	],
	[
		"Credits",
		"Spent on upgrades, gone when the mission ends",
		"Still spent on upgrades, and every credit you pick up is also XP. Living teammates get a share too",
	],
	[
		"Upgrades",
		"Stock Upgrade Station limits",
		"Tokens that robots drop push the limits further, and they stay with you",
	],
	["Spells", "Halloween events only", "A spell book on every map, all year"],
	[
		"Ways to play",
		"One mission, start to finish",
		"Four playlists: full Missions, endless Expeditions, 10-minute Blitz and Elite Ops with modifiers",
	],
	[
		"What a win is worth",
		"Boot Camp gives nothing; Mann Up loot needs a paid ticket",
		"Season and career levels, contracts that pay medals, up to five stars per clear",
	],
	[
		"The price",
		"Mann Up tickets cost money",
		"Free, and nothing in Renown is for sale",
	],
];

/**
 * The headline changes against stock MvM, each with a picture, for the cards
 * at the top. The full line-by-line table (VERSUS) sits folded under them.
 */
const CHANGES: readonly {
	art: ChangeArtId;
	line: string;
	stock: string;
	title: string;
}[] = [
	{
		art: "team",
		line: "Bring the whole crew: up to ten mercs on one team.",
		stock: "6 mercs",
		title: "Ten mercs, not six",
	},
	{
		art: "camera",
		line: "An over-the-shoulder view shows your merc and the swarm around you.",
		stock: "First person",
		title: "See your merc",
	},
	{
		art: "grave",
		line: "Stand on a fallen teammate's grave to bring them back. Two helpers are faster.",
		stock: "Wait out the respawn",
		title: "Revive at the grave",
	},
	{
		art: "robots",
		line: "Some robots roll a threat grade: bigger, tougher, dropped in somewhere new.",
		stock: "Same wave, same spawn",
		title: "Graded robots",
	},
	{
		art: "credits",
		line: "Still spent on upgrades, and every credit you grab also counts toward your level.",
		stock: "Gone after the mission",
		title: "Credits are XP",
	},
	{
		art: "tokens",
		line: "Tokens from robots push the Upgrade Station past its limits, for good.",
		stock: "Stock upgrade limits",
		title: "Upgrades past the cap",
	},
	{
		art: "spells",
		line: "A spell book on every map, all year. Equip one at a time.",
		stock: "Halloween only",
		title: "Spells all year",
	},
	{
		art: "free",
		line: "Every medal and title is earned in a match. Nobody can buy what you have.",
		stock: "Paid Mann Up tickets",
		title: "Free, nothing for sale",
	},
];

type ChangeArtId =
	| "camera"
	| "credits"
	| "free"
	| "grave"
	| "robots"
	| "spells"
	| "team"
	| "tokens";

const CLASS_ORDER = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
] as const;

/** Threat grade outline colours, Civilian to Elite. */
const GRADE_COLORS = [
	"#b0c3d9",
	"#5e98d9",
	"#4b69ff",
	"#8847ff",
	"#d32ce6",
	"#eb4b4b",
];

/** The picture on a change card, built from the game's own art. */
function ChangeArt({ art }: { art: ChangeArtId }) {
	switch (art) {
		case "team":
			return (
				<div className="s0-art s0-art--team">
					<b>10</b>
					<span>
						{CLASS_ORDER.map((id) => (
							<Image
								alt=""
								height={34}
								key={id}
								src={`/assets/tf2/class-${id}.png`}
								width={34}
							/>
						))}
					</span>
				</div>
			);
		case "camera":
			return (
				<div className="s0-art s0-art--camera">
					<Image alt="" fill sizes="300px" src="/assets/update/hero.webp" />
					<i aria-hidden="true" />
					<em>3rd person</em>
				</div>
			);
		case "grave":
			return (
				<div className="s0-art s0-art--grave">
					<span className="s0-art__stone">+</span>
					<Image
						alt=""
						height={46}
						src="/assets/tf2/class-medic.png"
						width={46}
					/>
					<span className="s0-art__ring" />
				</div>
			);
		case "robots":
			return (
				<div className="s0-art s0-art--robots">
					{GRADE_COLORS.map((color, index) => (
						<i
							aria-hidden="true"
							key={color}
							style={{ "--c": color, "--n": index } as React.CSSProperties}
						/>
					))}
					<Image
						alt=""
						height={150}
						src="/assets/tf2/character-mvm-heavy.png"
						width={150}
					/>
				</div>
			);
		case "credits":
			return (
				<div className="s0-art s0-art--credits">
					<Image
						alt=""
						height={96}
						src="/assets/tf2/mvm-credits-large.png"
						width={96}
					/>
					<span>= XP</span>
				</div>
			);
		case "tokens":
			return (
				<div className="s0-art s0-art--tokens">
					{["freelance", "commando", "elite"].map((tier) => (
						<Image
							alt=""
							height={84}
							key={tier}
							src={`/assets/renown/items/token-soldier-${tier}.webp`}
							width={84}
						/>
					))}
				</div>
			);
		case "spells":
			return (
				<div className="s0-art s0-art--tokens s0-art--spells">
					{["bats", "meteor-shower", "healing-aura"].map((id) => (
						<Image
							alt=""
							height={84}
							key={id}
							src={`/assets/renown/items/spell-${id}.webp`}
							width={84}
						/>
					))}
				</div>
			);
		default:
			return (
				<div className="s0-art s0-art--free">
					<Image
						alt=""
						height={96}
						src="/assets/tf2/australium-bar.png"
						width={96}
					/>
					<span className="s0-art__stamp">Not for sale</span>
				</div>
			);
	}
}

/** Highlights one word of a title, like a marker stroke. */
function Marked({ mark, text }: { mark?: string; text: string }) {
	if (!(mark && text.includes(mark))) {
		return <>{text}</>;
	}
	const at = text.indexOf(mark);
	return (
		<>
			{text.slice(0, at)}
			<mark className="s0-mark">{mark}</mark>
			{text.slice(at + mark.length)}
		</>
	);
}

const SAME = [
	"Valve's MvM maps and wave files",
	"The robots you know, Tanks and Sentry Busters included",
	"The Upgrade Station and canteens",
	"The TF2 you already have, nothing to install",
];

const NAV_PARTS: readonly NavPart[] = [
	{ id: "versus", label: "vs. MvM", number: 0 },
	{ id: "playlists", label: "Playlists", number: 1 },
	{ id: "squad", label: "Squads", number: 2 },
	{ id: "contracts", label: "Medals", number: 3 },
	{ id: "map", label: "The map", number: 4 },
	{ id: "extraction", label: "Extraction", number: 5 },
	{ id: "loadout", label: "Loadout", number: 6 },
	{ id: "debrief", label: "Loot", number: 7 },
	{ id: "book", label: "Collecting", number: 8 },
	{ id: "earned", label: "Metal", number: 9 },
	{ id: "community", label: "Community", number: 10 },
];

const MISSION_MAPS = new Set(MVM_MISSIONS.map((mission) => mission.mapId)).size;

// Counted from the game data where it can be: playlists and missions.
const NUMBERS: readonly (readonly [string, string, string])[] = [
	[String(PLAYLISTS.length), "Playlists", "on one schedule"],
	[String(MVM_MISSIONS.length), "Missions", `on ${MISSION_MAPS} maps`],
	[String(MEDALS.length), "Medals", "hand painted"],
	[String(SPELLS.length), "Spells", "in books on every map"],
	["48", "Tokens", "four tiers deep"],
	["87", "Mounts", "in the Collector's Book"],
];

/** An intercepted robot broadcast: the story between the parts. */
function Broadcast({
	lines,
	stamp,
}: {
	lines: readonly string[];
	stamp: string;
}) {
	return (
		<aside aria-label="Intercepted robot broadcast" className="s0-cast">
			<p className="s0-cast__head">
				<i aria-hidden="true" className="s0-cast__light" />
				Intercepted · Foundry broadcast · {stamp}
			</p>
			<div className="s0-cast__body">
				{lines.map((line) => (
					<p key={line}>{line}</p>
				))}
			</div>
			<span aria-hidden="true" className="s0-cast__stamp">
				Decoded
			</span>
		</aside>
	);
}

const PLAYLIST_PHOTOS: Readonly<Record<string, string>> = {
	blitz: "/assets/maps/mvm_bigrock.png",
	elite: "/assets/maps/mvm_mannhattan.png",
	expeditions: "/assets/maps/mvm_rottenburg.png",
	missions: "/assets/maps/mvm_coaltown.png",
};

function Part({
	children,
	id,
	kicker,
	mark,
	number,
	title,
	world,
}: {
	children: React.ReactNode;
	id: string;
	kicker: string;
	/** One word of the title to highlight. */
	mark?: string;
	number: number;
	title: string;
	/** The colour of the band behind the part. */
	world?: string;
}) {
	return (
		<section
			aria-labelledby={`${id}-title`}
			className="s0-part"
			data-world={world}
			id={id}
		>
			<header className="s0-part__head">
				<span className="s0-part__number">Part {number}</span>
				<h2 id={`${id}-title`}>
					<Marked mark={mark} text={title} />
				</h2>
				<p>{kicker}</p>
			</header>
			{children}
		</section>
	);
}

const GHOST_TOWN = "mvm_ghost_town";

/** Ghost Town, the haunted Halloween map, in Season 0. Every number is read
 * from its own mission file: one wave, every robot, every Tank. */
function GhostTown() {
	const mission = MVM_MISSIONS.find((entry) => entry.id === GHOST_TOWN);
	const robots = robotsOfMission(GHOST_TOWN);
	const fighters = robots.filter(
		({ robot }) => robot.kind !== "support" && robot.kind !== "tank"
	);
	const total = fighters.reduce((sum, { sighting }) => sum + sighting.count, 0);
	const tanks =
		robots.find(({ robot }) => robot.kind === "tank")?.sighting.count ?? 0;
	const giants = fighters
		.filter(({ robot }) => robot.kind === "giant" || robot.kind === "boss")
		.reduce((sum, { sighting }) => sum + sighting.count, 0);
	if (!mission) {
		return null;
	}
	return (
		<section aria-labelledby="ghost-title" className="s0-ghost" id="ghost-town">
			<div className="s0-ghost__photo">
				<Image
					alt="Ghost Town at night: a haunted mining town under green moonlight"
					fill
					sizes="(max-width: 900px) 100vw, 560px"
					src="/assets/maps/mvm_ghost_town.png"
				/>
				<span aria-hidden="true" className="s0-ghost__fog" />
				<span className="s0-ghost__wave">
					<small>Wave</small>666
				</span>
			</div>
			<div className="s0-ghost__copy">
				<p className="s0-ghost__kicker">Also in Season 0 · Nightmare</p>
				<h2 id="ghost-title">Ghost Town</h2>
				<p className="s0-ghost__lead">
					{mission.name}: one wave that never lets up. The robots keep coming,
					the dead walk the streets, and the bomb goes back to the start when
					its timer runs out. It is in the rotation all season.
				</p>
				<ul aria-label="Ghost Town by the numbers" className="s0-ghost__facts">
					<li>
						<b>1</b>
						<span>wave</span>
					</li>
					<li>
						<b>{total}</b>
						<span>robots</span>
					</li>
					<li>
						<b>{giants}</b>
						<span>giants</span>
					</li>
					<li>
						<b>{tanks}</b>
						<span>Tanks</span>
					</li>
				</ul>
				<ul aria-label="The robots it sends" className="s0-ghost__bar">
					{robots
						.filter(({ robot }) => robot.kind !== "support")
						.map(({ robot }) => (
							<li data-kind={robot.kind} key={robot.id} title={robot.name}>
								{/* biome-ignore lint/performance/noImgElement: small local icon */}
								<img
									alt={robot.name}
									height={36}
									src={`/assets/renown/robots/${robot.icon}.png`}
									width={36}
								/>
							</li>
						))}
				</ul>
				<p className="s0-ghost__where">
					Plays in <b>Missions</b>, <b>Expeditions</b> and <b>Elite Ops</b>.
					Clear it for its map stamp and the Ghost Town endurance contract.
				</p>
			</div>
		</section>
	);
}

export default function SeasonZeroPage() {
	return (
		<main className="s0">
			{/* ---------- Header: the painting, the logo, the title ---------- */}
			<header className="s0-hero">
				<Image
					alt="Mercenaries on a ledge watch a robot army march past the Foundry at dusk"
					className="s0-hero__art"
					fill
					priority
					sizes="100vw"
					src="/assets/update/hero.webp"
				/>
				<div className="s0-hero__title">
					<Image
						alt="Renown"
						className="s0-hero__mark"
						height={214}
						priority
						src="/assets/renown/logo/renown-emblem.webp"
						width={240}
					/>
					<p className="s0-hero__kicker">The Renown major update</p>
					<h1>
						<span>Season 0</span>
						<b>The Foundry</b>
					</h1>
					<div className="s0-hero__actions">
						<PlayOrEnlistLink className="s0-btn s0-btn--go" />
						<a className="s0-btn" href="#versus">
							What is Renown?
						</a>
					</div>
					<GateNote className="s0-hero__gate" />
				</div>
				<ul aria-label="The four playlists" className="s0-headliners">
					{PLAYLISTS.map((playlist, index) => (
						<li data-accent={playlist.accent} key={playlist.id}>
							<a href={`#pl-${playlist.id}`}>
								<span className="s0-headliners__photo">
									<Image
										alt=""
										fill
										priority={index < 2}
										sizes="(max-width: 760px) 45vw, 260px"
										src={
											PLAYLIST_PHOTOS[playlist.id] ??
											"/assets/maps/mvm_mannworks.png"
										}
									/>
								</span>
								<span className="rn-coin s0-headliners__coin">
									<Glyph name={playlist.id} />
								</span>
								<b>{playlist.label}</b>
								<small>{playlist.durationLabel}</small>
							</a>
						</li>
					))}
				</ul>
			</header>

			<PartNav parts={NAV_PARTS} />

			<div className="s0-page">
				{/* ---------- The hook: what Renown is, in two lines ---------- */}
				<section aria-label="What Renown is" className="s0-hook" id="memo">
					<p className="s0-hook__lead">
						The robots are back,
						<br />
						and this time it <mark className="s0-mark">counts</mark>.
					</p>
					<p className="s0-hook__sum">
						Co-op Mann vs. Machine with seasons: four playlists, up to ten
						mercs, graves instead of respawn timers, credits that count as XP
						and 18 medals to earn. Free, in the TF2 you already have.
					</p>
				</section>

				{/* ---------- By the numbers ---------- */}
				<ul aria-label="Season 0 by the numbers" className="s0-numbers">
					{NUMBERS.map(([value, label, note]) => (
						<li key={label}>
							<b>{value}</b>
							<span>{label}</span>
							<small>{note}</small>
						</li>
					))}
				</ul>

				{/* ---------- Renown against stock MvM ---------- */}
				<section
					aria-labelledby="versus-title"
					className="s0-versus"
					id="versus"
				>
					<header className="s0-versus__head">
						<span className="s0-part__number">Read this first</span>
						<h2 id="versus-title">What Renown changes</h2>
						<p>Played Mann vs. Machine before? These are the big ones.</p>
					</header>
					<ul className="s0-changes">
						{CHANGES.map((change) => (
							<li key={change.title}>
								<span className="s0-sticker">Changed</span>
								<ChangeArt art={change.art} />
								<h3>{change.title}</h3>
								<p>{change.line}</p>
								<small>
									<span>Normal MvM:</span> {change.stock}
								</small>
							</li>
						))}
					</ul>
					<div className="s0-versus__same">
						<b>Still the MvM you know</b>
						<ul>
							{SAME.map((item) => (
								<li key={item}>{item}</li>
							))}
						</ul>
					</div>
					<details className="s0-versus__more">
						<summary>Every change, line by line</summary>
						<table className="s0-versus__sheet">
							<thead>
								<tr>
									<th scope="col">
										<span className="s0-sr">What</span>
									</th>
									<th className="is-stock" scope="col">
										Normal MvM
									</th>
									<th className="is-renown" scope="col">
										Renown
									</th>
								</tr>
							</thead>
							<tbody>
								{VERSUS.map(([what, stock, renown]) => (
									<tr key={what}>
										<th scope="row">{what}</th>
										<td className="is-stock">{stock}</td>
										<td className="is-renown">{renown}</td>
									</tr>
								))}
							</tbody>
						</table>
					</details>
				</section>

				<Broadcast
					lines={[
						"FOUNDRY LINE THREE IS ONLINE. OUTPUT: FOUR THOUSAND UNITS A DAY.",
						"DESTINATION: THE BADLANDS.",
						"MERCENARY RESISTANCE IS ESTIMATED AT: NEGLIGIBLE.",
					]}
					stamp="Day 1"
				/>

				{/* ---------- Part 1: four playlists ---------- */}
				<Part
					id="playlists"
					kicker="One schedule, four ways to fight. Pick by the time you have."
					number={1}
					title="Four playlists"
					mark="Four"
				>
					<ol className="s0-tour">
						{PLAYLISTS.map((playlist, index) => (
							<li
								className="s0-stop"
								data-accent={playlist.accent}
								id={`pl-${playlist.id}`}
								key={playlist.id}
							>
								<figure className="s0-stop__photo">
									<Image
										alt=""
										fill
										sizes="(max-width: 860px) 94vw, 560px"
										src={
											PLAYLIST_PHOTOS[playlist.id] ??
											"/assets/maps/mvm_mannworks.png"
										}
									/>
									<span className="s0-stop__sign">
										<span className="rn-coin">
											<Glyph name={playlist.id} />
										</span>
										{playlist.label}
									</span>
								</figure>
								<div className="s0-stop__text">
									<div className="s0-stop__head">
										<span className="s0-stop__pin">{index + 1}</span>
										<span className="s0-sticker">New playlist</span>
									</div>
									<p className="s0-stop__tag">
										{playlist.tagline} · {playlist.durationLabel}
										{playlist.xpMultiplier > 1
											? ` · ${playlist.xpMultiplier}x XP`
											: ""}
									</p>
									<h3>{playlist.label}</h3>
									<p>{playlist.description}</p>
									<ul className="s0-ticks">
										{playlist.versusStock.map((line) => (
											<li key={line}>{line}</li>
										))}
									</ul>
								</div>
							</li>
						))}
					</ol>
				</Part>

				{/* ---------- Also in Season 0: Ghost Town ---------- */}
				<GhostTown />

				{/* ---------- Part 2: squads ---------- */}
				<Part
					id="squad"
					kicker="Bring your friends, pick the fights, and queue as one."
					number={2}
					title="Bring your squad"
					mark="squad"
					world="teal"
				>
					<div className="s0-copy s0-copy--wide">
						<p>
							Party up with Steam friends, up to six. Pick the missions, or only
							the ones nobody has cleared, and queue as one.
						</p>
					</div>
					<SquadBoard />
					<p className="s0-demo-note">
						Try it: a demo with example mercs.{" "}
						<span className="s0-note">Comes with the first servers</span>
					</p>
				</Part>

				<Broadcast
					lines={[
						"UPDATE. THE MERCENARIES NOW ARRIVE IN GROUPS.",
						"THIS IS UNFAIR. A COMPLAINT HAS BEEN FILED.",
					]}
					stamp="Day 9"
				/>

				{/* ---------- Part 3: contracts and medals ---------- */}
				<Part
					id="contracts"
					kicker="Do the job, get the medal. Eighteen of them this season."
					number={3}
					title="Contracts and medals"
					mark="medals"
					world="wine"
				>
					<div className="s0-split">
						<div className="s0-copy">
							<p>
								Every robot, heal and backstab counts toward a contract. Finish
								a season contract and its hand-painted medal is yours to keep.
							</p>
						</div>
						<ul className="s0-medals">
							{MEDALS.map(([id, name, goal]) => (
								<li key={id}>
									<button aria-label={`${name}: ${goal}`} type="button">
										<Image
											alt=""
											height={96}
											src={`/assets/renown/medals/${id}.webp`}
											width={96}
										/>
										<span aria-hidden="true" className="s0-medals__tip">
											<b>{name}</b>
											{goal}
										</span>
									</button>
								</li>
							))}
						</ul>
					</div>
				</Part>

				{/* ---------- Part 3: the Badlands ---------- */}
				<Part
					id="map"
					kicker="Every site on one sheet, laid out like Mann Co.'s own map."
					number={4}
					title="The Badlands, surveyed"
					mark="Badlands"
					world="sand"
				>
					<figure className="s0-figure s0-figure--map">
						<Image
							alt="The painted map of the Badlands with the Hale River, the Gravel Sea and Badwater Basin"
							height={1400}
							sizes="(max-width: 1040px) 94vw, 980px"
							src="/assets/art/badlands.webp"
							width={2000}
						/>
						<figcaption>
							Play is now a field map. This rotation's sites are pinned photos;
							the rest wait their turn.
						</figcaption>
					</figure>
				</Part>

				{/* ---------- Part 4: extraction ---------- */}
				<Part
					id="extraction"
					kicker="Expeditions now have a way out, and something to lose."
					number={5}
					title="Grab the haul, find the door"
					mark="haul"
					world="ember"
				>
					<div className="s0-split s0-split--art-left">
						<figure className="s0-figure s0-figure--tilt">
							<Image
								alt="A Heavy runs for a RED teleporter with a sack of cash as robots close in"
								height={1024}
								sizes="(max-width: 760px) 94vw, 520px"
								src="/assets/update/extraction.webp"
								width={1536}
							/>
						</figure>
						<ol className="s0-steps">
							<li>
								<b>Grab</b>
								<span>
									Every credit also fills your haul. It grows each wave you
									survive.
								</span>
							</li>
							<li>
								<b>Hold on</b>
								<span>A grave revive keeps it all. Respawning costs half.</span>
							</li>
							<li>
								<b>Get out</b>
								<span>
									Every 3 waves a RED Teleporter opens. Stand on it 6 seconds to
									bank it as XP.
								</span>
							</li>
						</ol>
					</div>
				</Part>

				{/* ---------- Part 5: loadout ---------- */}
				<Part
					id="loadout"
					kicker="Robots drop tokens. Tokens make your merc stronger, for good."
					number={6}
					title="The loadout, upgraded"
					mark="upgraded"
					world="steel"
				>
					<div className="s0-copy s0-copy--wide">
						<p>
							Robots drop class and weapon tokens. Craft them up four tiers to
							push the Upgrade Station past stock limits. Try it:
						</p>
					</div>
					<TokenCraft />
					<div className="s0-copy s0-copy--wide">
						<p>And a spell book on every map. Equip one at a time.</p>
					</div>
					<ul className="s0-spells">
						{SPELLS.map(([id, name]) => (
							<li key={id}>
								<Image
									alt=""
									height={72}
									src={`/assets/renown/items/spell-${id}.webp`}
									width={72}
								/>
								<span>{name}</span>
							</li>
						))}
					</ul>
				</Part>

				<Broadcast
					lines={[
						"UNIT LOSSES EXCEED ALL PROJECTIONS.",
						"THE MERCENARIES ARE KEEPING SCORE. THEY HAVE MEDALS FOR IT.",
						"RECOMMENDATION: TAKE AWAY THEIR MEDALS.",
					]}
					stamp="Day 23"
				/>

				{/* ---------- Part 7: the debrief ---------- */}
				<Part
					id="debrief"
					kicker="Mission complete. Now open the crates."
					number={7}
					title="Loot for the whole squad"
					mark="Loot"
					world="night"
				>
					<div className="s0-copy s0-copy--wide">
						<p>
							Every merc's loot, crate by crate. Meet the squad's{" "}
							<b>objectives</b> for extra rolls; a first clear doubles the{" "}
							<b>bonus</b>.
						</p>
					</div>
					<CrateDemo />
					<p className="s0-demo-note">
						Try it: example loot.{" "}
						<span className="s0-note">Comes with the first servers</span>
					</p>
				</Part>

				{/* ---------- Part 8: collecting and trading ---------- */}
				<Part
					id="book"
					kicker="A place for everything you earn, and a way to swap the spares."
					number={8}
					title="Collect and trade"
					mark="trade"
					world="olive"
				>
					<div className="s0-collect">
						<figure className="s0-binder">
							<div className="s0-binder__page">
								<p className="s0-binder__chapter">Chapter 1 · Medals</p>
								<ul>
									{MEDALS.slice(0, 8).map(([id, name], index) => (
										<li data-owned={index % 3 !== 2} key={id}>
											<Image
												alt=""
												height={72}
												src={`/assets/renown/medals/${id}.webp`}
												width={72}
											/>
											<small>
												{index % 3 !== 2 ? name : `No. ${index + 1}`}
											</small>
										</li>
									))}
								</ul>
							</div>
							<figcaption>
								<b>The Collector's Book.</b> Every medal, spell and token has a
								mount waiting for it, and a filled chapter gets its seal. It
								lives on the Items page, next to your backpack.
							</figcaption>
						</figure>
						<figure className="s0-waybill">
							<div className="s0-waybill__slip">
								<p className="s0-waybill__no">
									Offer No. 0043 <span>From Example Heavy</span>
								</p>
								<p className="s0-waybill__msg">
									&ldquo;Need Freelance tokens to craft up. Fair?&rdquo;
								</p>
								<div className="s0-waybill__load is-give">
									<span>You give</span>
									<Image
										alt="Soldier Freelance tokens"
										height={56}
										src="/assets/renown/items/token-soldier-freelance.webp"
										width={56}
									/>
									<Image
										alt="Heavy Freelance tokens"
										height={56}
										src="/assets/renown/items/token-heavy-freelance.webp"
										width={56}
									/>
								</div>
								<div className="s0-waybill__load is-get">
									<span>You get</span>
									<Image
										alt="A Soldier Mercenary token"
										height={56}
										src="/assets/renown/items/token-soldier-mercenary.webp"
										width={56}
									/>
								</div>
								<span className="s0-waybill__stamp">Accepted</span>
							</div>
							<figcaption>
								<b>Trading.</b> Send a trade offer the Steam way, or meet at the
								counter and trade live. Item for item: there is no money in it.{" "}
								<span className="s0-note">Coming later in Season 0</span>
							</figcaption>
						</figure>
					</div>
				</Part>

				{/* ---------- Part 9: earned, not bought ---------- */}
				<Part
					id="earned"
					kicker="No store full of shortcuts. No real money. Just metal."
					number={9}
					title="Earned, not bought"
					mark="Earned"
					world="iron"
				>
					<div className="s0-split">
						<div className="s0-copy">
							<p>
								Contracts, waves and hauls pay out in <b>metal</b>. Metal buys
								paints, titles, hats and effects. None of it touches combat, and
								none of it is sold for money.
							</p>
							<p className="s0-note">Coming later in Season 0.</p>
						</div>
						<div className="s0-metal">
							<span className="s0-metal__bar s0-metal__bar--scrap">Scrap</span>
							<span className="s0-metal__bar s0-metal__bar--reclaimed">
								Reclaimed
							</span>
							<span className="s0-metal__bar s0-metal__bar--refined">
								Refined
							</span>
							<p>3 Scrap make a Reclaimed. 3 Reclaimed make a Refined.</p>
						</div>
					</div>
				</Part>

				{/* ---------- Part 10: the community ---------- */}
				<Part
					id="community"
					kicker="The best MvM maps were never Valve's. Now their makers get the credit."
					number={10}
					title="Community maps and stamps"
					mark="stamps"
					world="moss"
				>
					<div className="s0-copy s0-copy--wide">
						<p>
							The best Workshop MvM maps join the rotation, makers named. Clear
							one and its <b>Map Stamp</b> goes in your book.
						</p>
					</div>
					<ul aria-label="Some of the community maps" className="s0-stamps">
						{[
							["mvm_metro_rc4", "Metro"],
							["mvm_downtown_final4b", "Downtown"],
							["mvm_giza_b7", "Giza"],
							["mvm_waterfront_rc4", "Waterfront"],
							["mvm_sequoia_rc8", "Sequoia"],
						].map(([file, label]) => (
							<li key={file}>
								<Image
									alt=""
									height={180}
									src={`/assets/maps/workshop/${file}.jpg`}
									width={240}
								/>
								<span>{label}</span>
							</li>
						))}
					</ul>
					<p className="s0-demo-note">
						<span className="s0-note">Coming later in Season 0</span>
					</p>
				</Part>

				{/* ---------- How to play ---------- */}
				<section aria-labelledby="join-title" className="s0-join">
					<h2 id="join-title">Report for duty</h2>
					{/* Before the servers open, these enlist; after, they play. */}
					<JoinSteps />
					<PlayOrEnlistLink
						className="s0-btn s0-btn--go s0-btn--big"
						enlistLabel="Enlist for Season 0"
						playLabel="Play Renown"
					/>
				</section>

				{/* ---------- The full list of changes ---------- */}
				<details className="s0-notes">
					<summary>The full list of changes</summary>
					<div className="s0-notes__body">
						<h3>Gameplay</h3>
						<ul>
							<li>
								Added four playlists on one schedule: Missions, Expeditions,
								Blitz and Elite Ops.
							</li>
							<li>
								Every MvM credit picked up is Renown XP for the merc who picked
								it up.
							</li>
							<li>
								Added season and career levels on TF2's Casual curve, with
								Casual badge shells.
							</li>
							<li>Added 18 season contracts, each paying a medal.</li>
							<li>
								Added class and weapon tokens in four tiers that extend Upgrade
								Station limits.
							</li>
							<li>
								Added spell books on every map, with one spell equipped at a
								time.
							</li>
							<li>
								Added five-star records for missions and waves. Stars become
								ducks for the Duck Pass.
							</li>
							<li>
								Added extraction to Expeditions: a haul, a RED Teleporter every
								three waves, and something to lose.
							</li>
						</ul>
						<h3>The website</h3>
						<ul>
							<li>
								New Play page: a painted field map of the Badlands, this
								rotation as postcards, and a live board while you are in a
								match.
							</li>
							<li>
								New Contracts page with filters, sorting and painted medals.
							</li>
							<li>New Items backpack with TF2-style info boxes.</li>
							<li>
								New Collector's Book on the Items page: a mount for every medal,
								spell and token, and a seal for every filled chapter.
							</li>
							<li>
								New Enlist page. The servers are not open yet: sign in with
								Steam or an email to hold your place and get a recruit number.
							</li>
							<li>
								Added TF2's own sounds for menus, the backpack, contracts and
								the live board. One click turns them off.
							</li>
							<li>
								The site works offline with what it last saw, and installs as an
								app.
							</li>
							<li>New Renown logo.</li>
						</ul>
						<h3>Coming later in Season 0</h3>
						<ul>
							<li>
								Metal, the Mann Co. Catalog and cosmetics: paints, titles,
								avatar hats, unusual effects and poses.
							</li>
							<li>Community Workshop maps, Map Stamps and creator profiles.</li>
							<li>
								Parties with your Steam friends, and a group queue over the
								missions you pick, or only the ones nobody has cleared. A server
								starts for the squad when you queue.
							</li>
							<li>
								The mission debrief: squad objectives, a completion bonus that
								doubles on a first clear, and every merc's loot revealed crate
								by crate.
							</li>
							<li>Trade offers and live trading, item for item.</li>
							<li>3D mercs in the Loadout.</li>
						</ul>
					</div>
				</details>

				<footer className="s0-foot">
					<Image
						alt=""
						height={64}
						src="/assets/renown/logo/renown-face-192.png"
						width={64}
					/>
					<p>
						Renown is a fan project and is not affiliated with Valve
						Corporation. Team Fortress, the Team Fortress logo and all related
						art are trademarks of Valve Corporation.
					</p>
				</footer>
			</div>
		</main>
	);
}

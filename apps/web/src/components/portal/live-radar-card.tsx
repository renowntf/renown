// The card a click on a radar marker opens (live-board-radar.tsx): who or
// what stands there and how it fares. A merc shows health, class, level and
// the scoreboard's numbers; a robot its kind and health; a Tank its health;
// the payload cart how far it went and who pushes it; a goal (the Civilian,
// the drop point, the Raid point, the Teleporter) its health or progress.
// It sits inside the map's frame, on the half the picked marker is not on,
// so it never hides what was picked. It only prints what the game server
// said: a server older than health on the radar gets no health line.

import { levelClassLabel } from "@renown/game-data";
import { type CSSProperties, useEffect, useRef } from "react";

import { STATS } from "./live-board-rules";
import type {
	RadarHp,
	RadarMarker,
	RadarPick,
	RadarRobotMarker,
} from "./live-radar-markers";
import { ObjectiveBody, objectiveCardWords } from "./live-radar-objective-card";
import { ObjectiveGlyph } from "./live-radar-objective-layer";
import { HealthBar, MercFace, RadarIcon } from "./live-radar-pin";
import { formatNumber } from "./shared";

function HealthLine({ health, unit }: { health: RadarHp; unit?: "percent" }) {
	const over = health.now - health.max;
	return (
		<p className="lv-card__hp">
			<span>Health</span>
			<HealthBar health={health} />
			<strong data-testid="radar-card-health">
				{unit === "percent" ? (
					`${health.now}%`
				) : (
					<>
						{formatNumber(health.now)}
						<small> / {formatNumber(health.max)}</small>
					</>
				)}
			</strong>
			{unit !== "percent" && over > 0 ? (
				<em>+{formatNumber(over)} overheal</em>
			) : null}
		</p>
	);
}

function mercFacts(marker: RadarMarker): string[] {
	const level = marker.player?.seasonLevel;
	return [
		marker.team === "blu" ? "BLU" : "RED",
		marker.classId ? levelClassLabel(marker.classId) : "Choosing a class",
		typeof level === "number" ? `Season ${level}` : null,
	].filter((fact): fact is string => fact !== null);
}

function MercBody({
	bomb,
	carried,
	marker,
}: {
	bomb: boolean;
	carried: string;
	marker: RadarMarker;
}) {
	const { player } = marker;
	return (
		<>
			{marker.health ? <HealthLine health={marker.health} /> : null}
			{player ? (
				<dl className="lv-card__stats">
					{STATS.map((stat) => (
						<div key={stat.key}>
							<dt>{stat.label}</dt>
							<dd>{formatNumber(player[stat.key])}</dd>
						</div>
					))}
					{typeof player.ping === "number" ? (
						<div>
							<dt>Ping</dt>
							<dd>{player.ping} ms</dd>
						</div>
					) : null}
				</dl>
			) : null}
			{bomb ? (
				<p className="lv-card__note">Carrying the {carried.toLowerCase()}</p>
			) : null}
		</>
	);
}

function robotName(robot: RadarRobotMarker): string {
	return `${robot.giant ? "Giant " : ""}${
		robot.classId ? levelClassLabel(robot.classId) : "Robot"
	}`;
}

/** The head's words for each kind of marker. */
function cardWords(
	pick: RadarPick,
	carried: string
): {
	chips: { text: string; tone: "gold" | "plain" | "red" }[];
	facts: string[];
	name: string;
	team: "blu" | "red";
} {
	if (pick.kind === "cart" || pick.kind === "goal") {
		return objectiveCardWords(pick);
	}
	if (pick.kind === "merc") {
		const { marker } = pick;
		const chips: { text: string; tone: "gold" | "plain" | "red" }[] = [];
		if (marker.isYou) {
			chips.push({ text: "You", tone: "gold" });
		}
		if (marker.bot) {
			chips.push({ text: "Bot", tone: "plain" });
		}
		if (!marker.alive) {
			chips.push({ text: "Down", tone: "red" });
		}
		return {
			chips,
			facts: mercFacts(marker),
			name: marker.label,
			team: marker.team,
		};
	}
	if (pick.kind === "robot") {
		return {
			chips: pick.robot.bomb ? [{ text: carried, tone: "gold" }] : [],
			facts: ["BLU", pick.robot.giant ? "Giant robot" : "Robot"],
			name: robotName(pick.robot),
			team: "blu",
		};
	}
	return { chips: [], facts: ["BLU", "Robot"], name: "Tank", team: "blu" };
}

function CardFace({ pick }: { pick: RadarPick }) {
	if (pick.kind === "merc") {
		return <MercFace marker={pick.marker} />;
	}
	if (pick.kind === "cart") {
		return (
			<span className="lv-cart">
				<ObjectiveGlyph kind="cart" />
			</span>
		);
	}
	if (pick.kind === "goal") {
		return (
			<span className={`lv-goal is-${pick.goal.kind}`}>
				{pick.goal.label ? (
					<b>{pick.goal.label}</b>
				) : (
					<ObjectiveGlyph kind={pick.goal.kind} />
				)}
			</span>
		);
	}
	if (pick.kind === "robot") {
		return (
			<span className={`lv-bot ${pick.robot.giant ? "is-giant" : ""}`}>
				{pick.robot.icon ? <RadarIcon icon={pick.robot.icon} /> : null}
			</span>
		);
	}
	return (
		<span
			className="lv-tank"
			style={{ "--lv-hp": pick.tank.health } as CSSProperties}
		>
			<RadarIcon icon="tank" />
		</span>
	);
}

export function RadarCard({
	carried = "Bomb",
	onClose,
	pick,
	top,
}: {
	/** What the robots carry: the bomb (the default), or RED's intel. */
	carried?: string;
	onClose: () => void;
	pick: RadarPick;
	/** Sit at the top of the map: the picked marker is in its lower half. */
	top: boolean;
}) {
	const words = cardWords(pick, carried);
	const card = useRef<HTMLElement>(null);
	// A card that opens past the edge of the screen comes into sight.
	useEffect(() => {
		card.current?.scrollIntoView({ block: "nearest" });
	}, []);
	return (
		<aside
			aria-label={`About ${words.name}`}
			className={`lv-card is-${words.team} ${top ? "is-top" : ""}`}
			data-testid="radar-card"
			ref={card}
		>
			<header className="lv-card__head">
				<span className="lv-card__face">
					<CardFace pick={pick} />
				</span>
				<div className="lv-card__who">
					<strong>{words.name}</strong>
					<p>
						{words.facts.map((fact) => (
							<span key={fact}>{fact}</span>
						))}
					</p>
				</div>
				{words.chips.map((chip) => (
					<em className={`is-${chip.tone}`} key={chip.text}>
						{chip.text}
					</em>
				))}
				<button
					aria-label="Close"
					className="lv-card__close"
					data-testid="radar-card-close"
					onClick={onClose}
					type="button"
				>
					<svg aria-hidden="true" viewBox="0 0 20 20">
						<path d="M4 4l12 12M16 4L4 16" />
					</svg>
				</button>
			</header>
			<div className="lv-card__body">
				{pick.kind === "merc" ? (
					<MercBody bomb={pick.bomb} carried={carried} marker={pick.marker} />
				) : null}
				{pick.kind === "robot" && pick.robot.health ? (
					<HealthLine health={pick.robot.health} />
				) : null}
				{pick.kind === "cart" || pick.kind === "goal" ? (
					<ObjectiveBody pick={pick} />
				) : null}
				{pick.kind === "tank" ? (
					<HealthLine
						health={{ max: 100, now: Math.round(pick.tank.health * 100) }}
						unit="percent"
					/>
				) : null}
			</div>
		</aside>
	);
}

// The faces of the live radar's markers (live-board-radar.tsx), the same on
// the map, in the key beside it and on the card a click opens
// (live-radar-card.tsx). A person wears their Steam picture with their class
// on its corner; a bot wears only its class. Both stand in a ring of their
// team's colour. A robot is its class icon in a ring on the map, so it never
// reads as a person, and its own head on the card (robot-head.tsx); the
// icons are TF2's scoreboard icons, by name (live-radar-icons.ts).

import { robotHeadStillUrl } from "@renown/game-data";
import Image from "next/image";

import { RobotHead } from "../robot-head";
import { radarClassIcon, radarIconUrl } from "./live-radar-icons";
import {
	healthGrade,
	healthShare,
	type RadarHp,
	type RadarMarker,
	type RadarRobotMarker,
} from "./live-radar-markers";

/** One scoreboard icon; the marker's styles size it. */
function RadarIcon({ icon }: { icon: string }) {
	return <Image alt="" height={32} src={radarIconUrl(icon)} width={32} />;
}

/** A head's still, filling the marker. */
function Head({ src }: { src: string }) {
	return (
		<Image
			alt=""
			className="lv-robohead"
			height={64}
			src={src}
			unoptimized
			width={64}
		/>
	);
}

/** A robot on the map: its class icon, as TF2's wave bar draws it. */
export function RobotIcon({
	robot,
}: {
	robot: Pick<RadarRobotMarker, "icon">;
}) {
	return robot.icon ? <RadarIcon icon={robot.icon} /> : null;
}

/** A robot's face on its card: its own head in its own cosmetics with its
 * wave icon as the badge, or the wave icon alone for a robot its mission
 * does not tell apart. */
export function RobotFace({
	robot,
}: {
	robot: Pick<RadarRobotMarker, "giant" | "head" | "icon" | "label">;
}) {
	if (robot.head) {
		return (
			<RobotHead
				badge={robot.icon ? radarIconUrl(robot.icon) : null}
				className="lv-robohead"
				kind={robot.giant ? "giant" : "robot"}
				loading="eager"
				name={robot.label}
				size={64}
				src={robot.head}
			/>
		);
	}
	return <RobotIcon robot={robot} />;
}

export function TankFace() {
	return <Head src={robotHeadStillUrl("tank")} />;
}

/** A merc's face. The styles around it set its size (--lv-face). */
export function MercFace({
	marker,
}: {
	marker: Pick<
		RadarMarker,
		"alive" | "avatarUrl" | "bot" | "classId" | "label" | "team"
	>;
}) {
	const icon = radarClassIcon(marker.classId);
	const state = `is-${marker.team} ${marker.alive ? "" : "is-down"}`;
	if (marker.avatarUrl && !marker.bot) {
		return (
			<span className={`lv-face has-avatar ${state}`}>
				{/* biome-ignore lint/performance/noImgElement: a Steam avatar from another host */}
				<img
					alt=""
					className="lv-face__avatar"
					height={64}
					loading="lazy"
					src={marker.avatarUrl}
					width={64}
				/>
				{icon ? (
					<i className="lv-face__class">
						<RadarIcon icon={icon} />
					</i>
				) : null}
			</span>
		);
	}
	return (
		<span className={`lv-face ${state}`}>
			{icon ? (
				<RadarIcon icon={icon} />
			) : (
				<b>{marker.label.slice(0, 1).toUpperCase()}</b>
			)}
		</span>
	);
}

/** A health bar: green, gold under half, red under a quarter. */
export function HealthBar({ health }: { health: RadarHp }) {
	const share = healthShare(health);
	return (
		<span
			aria-hidden="true"
			className={`lv-hp is-${healthGrade(share)}`}
			data-testid="radar-health"
		>
			<i style={{ width: `${Math.round(share * 100)}%` }} />
		</span>
	);
}

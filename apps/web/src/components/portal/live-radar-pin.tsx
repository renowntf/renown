// The faces of the live radar's markers (live-board-radar.tsx), the same on
// the map, in the key beside it and on the card a click opens
// (live-radar-card.tsx). A person wears their Steam picture with their class
// on its corner; a bot wears only its class. Both stand in a ring of their
// team's colour. The icons are TF2's scoreboard icons, by name
// (live-radar-icons.ts).

import Image from "next/image";

import { radarClassIcon, radarIconUrl } from "./live-radar-icons";
import {
	healthGrade,
	healthShare,
	type RadarHp,
	type RadarMarker,
} from "./live-radar-markers";

/** One scoreboard icon; the marker's styles size it. */
export function RadarIcon({ icon }: { icon: string }) {
	return <Image alt="" height={32} src={radarIconUrl(icon)} width={32} />;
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

// The faces of the live radar's markers (live-board-radar.tsx): TF2's
// scoreboard icons, by name (live-radar-icons.ts).

import Image from "next/image";

import type { RadarMarker } from "./live-board-radar";
import { radarClassIcon, radarIconUrl } from "./live-radar-icons";

/** One scoreboard icon; the marker's styles size it. */
export function RadarIcon({ icon }: { icon: string }) {
	return <Image alt="" height={32} src={radarIconUrl(icon)} width={32} />;
}

/** A merc's marker: the class's scoreboard icon with the key's number on
 * its corner, or only the number while the class is not known. */
export function PinFace({
	marker,
}: {
	marker: Pick<RadarMarker, "classId" | "number">;
}) {
	const icon = radarClassIcon(marker.classId);
	if (!icon) {
		return <b>{marker.number}</b>;
	}
	return (
		<>
			<b className="is-icon">
				<RadarIcon icon={icon} />
			</b>
			<small>{marker.number}</small>
		</>
	);
}

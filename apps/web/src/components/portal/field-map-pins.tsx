// The field map's labels over the sheet: a photo pin for each of the chosen
// playlist's sites (with its clear by round and who is on), and an inked
// label for every other site, a button when another playlist runs there.
// Every button filters the mission board by its map (field-map.tsx).

import type { PlaylistEntry } from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import Image from "next/image";

import { mapHeroImage } from "../playlist-data";
import { edgeOf, type Point, place } from "./field-map-sheet";
import type { OtherPlaylist } from "./field-map-sites";
import { Glyph } from "./shared";

/** A pin's clear by rotation round: this round, only an earlier one, none. */
type PinRound = "done" | "before" | "open";

const ROUND_WORDS: Record<PinRound, string> = {
	before: ", cleared before, open again",
	done: ", cleared this round",
	open: "",
};

const ROUND_CLASS: Record<PinRound, string> = {
	before: "is-before",
	done: "is-cleared",
	open: "",
};

function roundOf(
	entryId: string,
	cleared: ReadonlySet<string> | undefined,
	earlier: ReadonlySet<string>
): PinRound {
	if (cleared?.has(entryId)) {
		return "done";
	}
	return earlier.has(entryId) ? "before" : "open";
}

function siteLabel(mapId: string, entry?: PlaylistEntry): string {
	return findMapById(mapId)?.label ?? entry?.mapLabel ?? mapId;
}

/** The end of a site's spoken name when mercs are playing there. */
function onWords(here: number): string {
	return here > 0 ? `, ${here} on` : "";
}

/** The tick on a pin's corner: green and filled for this round, a hollow
 * sepia ring for a clear from an earlier round (clear-marks.css). */
function PinMark({ round }: { round: PinRound }) {
	if (round === "open") {
		return null;
	}
	return round === "done" ? (
		<span className="fm-pin__done" title="Cleared this round">
			<Glyph name="check" />
		</span>
	) : (
		<span
			className="fm-pin__done fm-pin__done--before"
			title="Cleared before. Open again this round."
		>
			<Glyph name="check" />
		</span>
	);
}

/** One of the chosen playlist's sites: a photo pin that filters by its map. */
export function SitePin({
	cleared,
	earlier,
	entry,
	here,
	isOn,
	mapId,
	onMap,
	point,
}: {
	cleared: ReadonlySet<string> | undefined;
	earlier: ReadonlySet<string>;
	entry: PlaylistEntry;
	here: number;
	/** True while the board shows this map's missions only. */
	isOn: boolean;
	mapId: string;
	onMap: (mapId: string) => void;
	point: Point;
}) {
	const round = roundOf(entry.id, cleared, earlier);
	return (
		<button
			aria-label={`${siteLabel(mapId, entry)}${ROUND_WORDS[round]}${onWords(here)}`}
			aria-pressed={isOn}
			className={`fm-pin ${isOn ? "is-on" : ""} ${ROUND_CLASS[round]}`}
			data-edge={edgeOf(point)}
			data-testid={`map-site-${mapId}`}
			onClick={() => onMap(mapId)}
			style={place(point)}
			type="button"
		>
			<span className="fm-pin__photo">
				<Image alt="" fill sizes="96px" src={mapHeroImage(mapId)} />
			</span>
			<span className="fm-pin__name">{siteLabel(mapId, entry)}</span>
			<PinMark round={round} />
			{here > 0 ? (
				<span className="rn-tag rn-tag--red fm-pin__live">{here} on</span>
			) : null}
		</button>
	);
}

/** Any other site: its name, the coins of the playlists there and whether
 * the chosen one arrives next. A button that filters by its map when another
 * playlist runs there. */
export function QuietSite({
	arrivesNext,
	here,
	isOn,
	mapId,
	onMap,
	point,
	present,
}: {
	arrivesNext: boolean;
	here: number;
	isOn: boolean;
	mapId: string;
	onMap: (mapId: string) => void;
	point: Point;
	present: readonly OtherPlaylist[];
}) {
	const marks = (
		<>
			<span className="fm-quiet__name">{siteLabel(mapId)}</span>
			{present.length > 0 ? (
				<span className="fm-quiet__coins">
					{present.map((other) => (
						<span className="rn-coin" key={other.id} title={other.label}>
							<Glyph name={other.id} />
						</span>
					))}
				</span>
			) : null}
			{arrivesNext ? <span className="rn-tag fm-quiet__next">Next</span> : null}
		</>
	);
	if (present.length === 0) {
		return (
			<span className="fm-quiet" style={place(point)}>
				{marks}
			</span>
		);
	}
	return (
		<button
			aria-label={`${siteLabel(mapId)}: ${present.map((other) => other.label).join(", ")}${onWords(here)}`}
			aria-pressed={isOn}
			className={`fm-quiet fm-quiet--go ${isOn ? "is-on" : ""}`}
			data-testid={`map-site-${mapId}`}
			onClick={() => onMap(mapId)}
			style={place(point)}
			type="button"
		>
			{marks}
		</button>
	);
}

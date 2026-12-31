import { formatRunTime } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard, ogOrdinal } from "@/lib/og";
import { countStat } from "@/lib/og-words";
import { loadRun, mapLabel } from "@/lib/share-data";
import { mapPhoto } from "@/lib/site";

export const alt = "A Renown run report";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({
	params,
}: {
	params: Promise<{ runId: string }>;
}) {
	// The param may still be percent-encoded ("%3A" for the colon in a run id).
	// Decoding once is harmless when it is not.
	let runId = (await params).runId;
	try {
		runId = decodeURIComponent(runId);
	} catch {
		// Not valid percent-encoding: use it as it came.
	}
	const run = await loadRun(runId);
	if (!run) {
		return ogCard({
			kicker: "Run report",
			lines: ["A timed Mann vs. Machine run, wave by wave."],
			title: "Renown records",
		});
	}
	const isRecord = run.record?.runId === run.runId;
	const map = mapLabel(run.mapId);
	return ogCard({
		art: mapPhoto(run.mapId),
		kicker: `Run report${map ? ` · ${map}` : ""}`,
		lines: [run.squad.map((member) => member.displayName).join(", ")],
		stamp: run.invalid ? "Invalid" : isRecord ? "World record" : undefined,
		stats: [
			{ label: "Time", value: formatRunTime(run.timeMs) },
			...(run.place && !isRecord
				? [{ label: "All time", value: ogOrdinal(run.place) }]
				: []),
			countStat(run.splitsMs.length, "Wave", "Waves"),
			{ label: "Squad", value: String(run.squad.length) },
		],
		title: run.title,
	});
}

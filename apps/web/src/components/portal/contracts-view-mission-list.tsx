"use client";

// The scrolling list of mission contracts, grouped by map when sorted by map.

import { useEffect, useRef } from "react";

import { Pips } from "./contracts-view-controls";
import {
	difficultyLabel,
	type MissionRow,
	waveCount,
} from "./contracts-view-model";
import { MapLink } from "./map-link";
import { Breakable } from "./shared";

export function MissionList({
	grouped,
	onPick,
	rows,
	selectedId,
}: {
	grouped: boolean;
	onPick: (id: string) => void;
	rows: readonly MissionRow[];
	selectedId: string;
}) {
	// Keep the picked mission in sight inside the list, without moving the page.
	const list = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const box = list.current;
		const picked = box?.querySelector<HTMLElement>(
			`[data-mission="${CSS.escape(selectedId)}"]`
		);
		if (!(box && picked)) {
			return;
		}
		const top = picked.offsetTop - box.offsetTop;
		const hidden =
			top < box.scrollTop ||
			top + picked.offsetHeight > box.scrollTop + box.clientHeight;
		if (hidden) {
			box.scrollTop = Math.max(0, top - 40);
		}
	}, [selectedId]);
	return (
		<div className="rn-rows ct-list__rows" ref={list}>
			{rows.map((row, position) => {
				const { entry } = row;
				const startsGroup =
					grouped && rows[position - 1]?.entry.mapId !== entry.mapId;
				let note = row.rotation ? "This week" : "";
				if (row.done) {
					note = "Paid";
				}
				return (
					<div className="ct-list__item" data-mission={entry.id} key={entry.id}>
						{startsGroup ? (
							<p className="ct-group">
								<MapLink fallback={row.mapLabel} mapId={entry.mapId} />
								<small>
									{
										rows.filter((other) => other.entry.mapId === entry.mapId)
											.length
									}
								</small>
							</p>
						) : null}
						<button
							aria-pressed={entry.id === selectedId}
							className={`rn-row ${entry.id === selectedId ? "is-on" : ""} ${row.done ? "is-done" : ""}`}
							onClick={() => onPick(entry.id)}
							type="button"
						>
							<span className="rn-row__name">
								<Breakable text={entry.name} />
								<small className="ct-list__meta">
									{row.mapLabel} ·{" "}
									<span className="ct-list__waves">
										{waveCount(entry.waves)}
									</span>
								</small>
							</span>
							<span className="rn-row__value">
								{difficultyLabel(entry.difficulty)}
								<small>
									{note ? <em>{note}</em> : null}
									<Pips level={row.level} />
								</small>
							</span>
						</button>
					</div>
				);
			})}
		</div>
	);
}

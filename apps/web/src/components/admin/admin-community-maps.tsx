"use client";

// Admin's Steam Workshop pool: the Community maps section and the Workshop
// missions of the mission pool. A map a season brings (season-community-maps.ts)
// is ticked unless Admin switched it off, and says when it joins the pool.

import type { RenownAdminConfig } from "@renown/game-data";
import {
	adminWorkshopMapOn,
	adminWorkshopMissionOn,
	seasonLineupOfMap,
	seasonMapStatus,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
	withAdminWorkshopMap,
	withAdminWorkshopMission,
	workshopCredit,
} from "@renown/game-data";
import type { Dispatch, SetStateAction } from "react";

interface PoolProps {
	config: RenownAdminConfig;
	setConfig: Dispatch<SetStateAction<RenownAdminConfig>>;
}

const DAY = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
	year: "numeric",
});

/** "Season 1 · in the pool", "Season 1 · from 1 Dec 2026", or null. */
function seasonNote(
	mapId: string,
	season: RenownAdminConfig["season"]
): string | null {
	const status = seasonMapStatus(mapId, season, new Date());
	if (!status) {
		return null;
	}
	const name = `Season ${status.lineup.season}`;
	if (status.on) {
		return `${name} · in the pool`;
	}
	return status.startsOn
		? `${name} · from ${DAY.format(new Date(`${status.startsOn}T00:00:00Z`))}`
		: `${name} · with its season`;
}

function missionCount(mapId: string): number {
	return WORKSHOP_MISSIONS.filter((mission) => mission.mapId === mapId).length;
}

export function AdminCommunityMaps({ config, setConfig }: PoolProps) {
	const ticked = WORKSHOP_MAPS.filter((map) =>
		adminWorkshopMapOn(config, map.id)
	);
	return (
		<section className="rn-panel admin-section">
			<div className="admin-section__heading">
				<div>
					<h2>Community maps</h2>
				</div>
				<span>
					{ticked.length} of {WORKSHOP_MAPS.length} enabled
				</span>
			</div>
			<p className="admin-section__note">
				A season&apos;s maps join the pool with all their missions on the day
				the season starts, and stay in later seasons. Untick one to keep it out.
			</p>
			<div className="admin-choice-grid">
				{WORKSHOP_MAPS.map((map) => {
					const note = seasonNote(map.id, config.season);
					return (
						<label className="admin-choice" key={map.id}>
							<input
								checked={adminWorkshopMapOn(config, map.id)}
								onChange={(event) => {
									const on = event.target.checked;
									setConfig((current) =>
										withAdminWorkshopMap(current, map.id, on)
									);
								}}
								type="checkbox"
							/>
							<span>
								<strong>{map.label}</strong>
								{note ? (
									<span className="rn-tag">{note}</span>
								) : null}
								<small>
									{map.id} · {missionCount(map.id)} missions{" "}
									{workshopCredit(map.authors)}
								</small>
							</span>
						</label>
					);
				})}
			</div>
		</section>
	);
}

/** How many missions a Workshop map adds to the Missions page: none while it
 *  is not ticked. */
export function workshopMissionsOf(
	config: RenownAdminConfig,
	mapId: string
): number {
	return adminWorkshopMapOn(config, mapId) ? missionCount(mapId) : 0;
}

/** The Workshop missions of one ticked map, for its group of tiles. */
export function AdminWorkshopMissions({
	config,
	mapId,
	setConfig,
}: PoolProps & { mapId: string }) {
	if (!adminWorkshopMapOn(config, mapId)) {
		return null;
	}
	const season = seasonLineupOfMap(mapId)?.season;
	return (
		<>
			{WORKSHOP_MISSIONS.filter((mission) => mission.mapId === mapId).map(
				(mission) => (
					<label className="admin-choice" key={mission.popfile}>
						<input
							checked={adminWorkshopMissionOn(config, mission)}
							onChange={(event) => {
								const on = event.target.checked;
								setConfig((current) =>
									withAdminWorkshopMission(current, mission, on)
								);
							}}
							type="checkbox"
						/>
						<span>
							<strong>{mission.name}</strong>
							<small>
								{season ? `Season ${season}` : "Workshop"} · {mission.waves}{" "}
								waves
							</small>
						</span>
					</label>
				)
			)}
		</>
	);
}

"use client";

// The pages of the Season area that edit the season through forms: the
// schedule, the playlist rules, the maps and the missions. None of them
// saves: they edit the one store (season-store.tsx) and the area's bar
// saves all of it at once.

import type { RenownAdminConfig } from "@renown/game-data";
import {
	AOT_ROUTES,
	adminWorkshopMapOn,
	adminWorkshopMissionOn,
	emptyAdminListProblem,
	MAPS,
	MVM_MISSIONS,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";
import type { Dispatch, ReactNode, SetStateAction } from "react";

import { AdminBirthdays } from "@/components/admin/admin-birthdays";
import {
	AdminCommunityMaps,
	AdminWorkshopMissions,
	workshopMissionsOf,
} from "@/components/admin/admin-community-maps";
import { AdminSeason } from "@/components/admin/admin-season";
import {
	type DropdownOption,
	TfDropdown,
} from "@/components/portal/tf-dropdown";

import { LoadFailed, LoadWait } from "./admin-wait";
import { useSeason } from "./season-store";

interface SectionProps {
	config: RenownAdminConfig;
	setConfig: Dispatch<SetStateAction<RenownAdminConfig>>;
}

type Operation = RenownAdminConfig["operation"];
type NumberRule = {
	[K in keyof Operation]: Operation[K] extends number ? K : never;
}[keyof Operation];

const ROTATION_POOLS: DropdownOption<Operation["rotationPool"]>[] = [
	{ label: "Stock + AOT", value: "mixed" },
	{ label: "Stock MvM first", value: "stock" },
	{ label: "AOT routes only", value: "aot" },
];

const NUMBER_RULES: readonly { key: NumberRule; label: string; max: number }[] =
	[
		{ key: "dailyExpeditionCount", label: "Daily Expeditions", max: 2 },
		{ key: "weeklyMissionCount", label: "Weekly Missions", max: 5 },
		{ key: "minPlayers", label: "Minimum mercs", max: 10 },
		{ key: "maxPlayers", label: "Maximum mercs", max: 10 },
	];

type PoolKey = "enabledMapIds" | "enabledMissionIds" | "enabledAotRouteIds";

function toggleValue(values: readonly string[], value: string): string[] {
	return values.includes(value)
		? values.filter((entry) => entry !== value)
		: [...values, value];
}

function PlaylistRules({ config, setConfig }: SectionProps) {
	const setOperation = (patch: Partial<Operation>) =>
		setConfig((current) => ({
			...current,
			operation: { ...current.operation, ...patch },
		}));
	return (
		<section className="rn-panel admin-section">
			<div className="admin-section__heading">
				<div>
					<h2>Rotation and party limits</h2>
				</div>
			</div>
			<div className="admin-number-grid">
				{NUMBER_RULES.map((rule) => (
					<label key={rule.key}>
						{rule.label}
						<input
							max={rule.max}
							min={1}
							onChange={(event) =>
								setOperation({ [rule.key]: Number(event.target.value) })
							}
							type="number"
							value={config.operation[rule.key]}
						/>
					</label>
				))}
				<TfDropdown
					label="Rotation pool"
					onChange={(next) => setOperation({ rotationPool: next })}
					options={ROTATION_POOLS}
					size="sm"
					value={config.operation.rotationPool}
				/>
			</div>
		</section>
	);
}

/** A season page once the configuration is read. */
function SeasonBody({
	children,
}: Readonly<{ children: (section: SectionProps) => ReactNode }>) {
	const { config, failed, retry, setConfig } = useSeason();
	if (!config) {
		return failed ? <LoadFailed onRetry={retry} /> : <LoadWait />;
	}
	return children({ config, setConfig });
}

/** /admin/season: the season's dates, and the birthdays. */
export function AdminSchedulePage() {
	return (
		<SeasonBody>
			{(section) => (
				<>
					<AdminSeason {...section} />
					<AdminBirthdays {...section} />
				</>
			)}
		</SeasonBody>
	);
}

/** /admin/season/playlists: the rotation and the party limits. */
export function AdminPlaylistsPage() {
	return <SeasonBody>{(section) => <PlaylistRules {...section} />}</SeasonBody>;
}

/** One tile of a pool: ticked is in it. */
function Choice({
	checked,
	note,
	onChange,
	title,
}: Readonly<{
	checked: boolean;
	note: string;
	onChange: () => void;
	title: string;
}>) {
	return (
		<label className="admin-choice">
			<input checked={checked} onChange={onChange} type="checkbox" />
			<span>
				<strong>{title}</strong>
				<small>{note}</small>
			</span>
		</label>
	);
}

function toggleIn(
	setConfig: SectionProps["setConfig"],
	key: PoolKey,
	value: string
) {
	setConfig((current) => ({
		...current,
		[key]: toggleValue(current[key], value),
	}));
}

/** Says that a pool has nothing ticked, before the save bar refuses it. */
function EmptyPool({
	config,
	pool,
}: Readonly<{ config: RenownAdminConfig; pool: PoolKey }>) {
	const problem = emptyAdminListProblem({ [pool]: config[pool] });
	return problem ? (
		<p className="admin-section__note" role="alert">
			{problem}
		</p>
	) : null;
}

/** /admin/season/maps: the maps in rotation and the Workshop's. */
export function AdminMapsPage() {
	return (
		<SeasonBody>
			{({ config, setConfig }) => (
				<>
					<section className="rn-panel admin-section">
						<div className="admin-section__heading">
							<div>
								<h2>Maps in rotation</h2>
							</div>
							<span>
								{
									MAPS.filter(({ id }) => config.enabledMapIds.includes(id))
										.length
								}{" "}
								enabled
							</span>
						</div>
						<EmptyPool config={config} pool="enabledMapIds" />
						<div className="admin-choice-grid">
							{MAPS.map((map) => (
								<Choice
									checked={config.enabledMapIds.includes(map.id)}
									key={map.id}
									note={map.id}
									onChange={() => toggleIn(setConfig, "enabledMapIds", map.id)}
									title={map.label}
								/>
							))}
						</div>
					</section>
					<AdminCommunityMaps config={config} setConfig={setConfig} />
				</>
			)}
		</SeasonBody>
	);
}

/** Every map that has a mission to tick, in the order of the Maps page. */
function missionMaps(
	config: RenownAdminConfig
): { id: string; label: string }[] {
	const labels = new Map<string, string>();
	for (const { id, label } of MAPS) {
		labels.set(id, label);
	}
	for (const { id, label } of WORKSHOP_MAPS) {
		if (adminWorkshopMapOn(config, id)) {
			labels.set(id, label);
		}
	}
	// A route or a mission on a map neither list names still gets its group.
	for (const { mapId } of [...MVM_MISSIONS, ...AOT_ROUTES]) {
		if (!labels.has(mapId)) {
			labels.set(mapId, mapId);
		}
	}
	return [...labels].map(([id, label]) => ({ id, label }));
}

function MapMissions({
	config,
	map,
	setConfig,
}: SectionProps & { map: { id: string; label: string } }) {
	const missions = MVM_MISSIONS.filter(({ mapId }) => mapId === map.id);
	const routes = AOT_ROUTES.filter(({ mapId }) => mapId === map.id);
	const workshop = workshopMissionsOf(config, map.id);
	if (missions.length + routes.length + workshop === 0) {
		return null;
	}
	return (
		<>
			<h3 className="rn-staff__group">{map.label}</h3>
			<div className="admin-choice-grid">
				{missions.map((mission) => (
					<Choice
						checked={config.enabledMissionIds.includes(mission.popfile)}
						key={mission.popfile}
						note={`${mission.waves} waves`}
						onChange={() =>
							toggleIn(setConfig, "enabledMissionIds", mission.popfile)
						}
						title={mission.name}
					/>
				))}
				<AdminWorkshopMissions
					config={config}
					mapId={map.id}
					setConfig={setConfig}
				/>
				{routes.map((route) => (
					<Choice
						checked={config.enabledAotRouteIds.includes(route.id)}
						key={route.id}
						note={`AOT route · ${route.waves} waves`}
						onChange={() => toggleIn(setConfig, "enabledAotRouteIds", route.id)}
						title={route.label}
					/>
				))}
			</div>
		</>
	);
}

/** How many missions and routes the whole page has ticked. */
function missionsOn(config: RenownAdminConfig): number {
	return (
		config.enabledMissionIds.length +
		config.enabledAotRouteIds.length +
		WORKSHOP_MISSIONS.filter(
			(mission) =>
				adminWorkshopMapOn(config, mission.mapId) &&
				adminWorkshopMissionOn(config, mission)
		).length
	);
}

/** /admin/season/missions: every mission and route, one group a map. */
export function AdminMissionsPage() {
	return (
		<SeasonBody>
			{({ config, setConfig }) => (
				<section className="rn-panel admin-section">
					<div className="admin-section__heading">
						<div>
							<h2>Stock and AOT routes</h2>
						</div>
						<span>{missionsOn(config)} enabled</span>
					</div>
					<EmptyPool config={config} pool="enabledMissionIds" />
					<EmptyPool config={config} pool="enabledAotRouteIds" />
					{missionMaps(config).map((map) => (
						<MapMissions
							config={config}
							key={map.id}
							map={map}
							setConfig={setConfig}
						/>
					))}
				</section>
			)}
		</SeasonBody>
	);
}

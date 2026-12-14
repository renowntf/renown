"use client";

// The Season and content pages that edit the season configuration through
// forms: the season and its playlist rules, and the map and mission pools.
// Each saves the whole configuration (admin-config.tsx).

import type { RenownAdminConfig } from "@renown/game-data";
import { AOT_ROUTES, MAPS, MVM_MISSIONS } from "@renown/game-data";
import type { Dispatch, SetStateAction } from "react";

import { AdminBirthdays } from "@/components/admin/admin-birthdays";
import {
	AdminCommunityMaps,
	AdminWorkshopMissions,
} from "@/components/admin/admin-community-maps";
import { AdminSeason } from "@/components/admin/admin-season";
import {
	type DropdownOption,
	TfDropdown,
} from "@/components/portal/tf-dropdown";

import { ConfigForm, useAdminConfig } from "./admin-config";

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
					<p className="rn-eyebrow">Playlist rules</p>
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

/** /admin/season: the season, its playlist rules and the birthdays. */
export function AdminSeasonPage() {
	const admin = useAdminConfig();
	return (
		<ConfigForm admin={admin}>
			{admin.config ? (
				<>
					<AdminSeason config={admin.config} setConfig={admin.setConfig} />
					<PlaylistRules config={admin.config} setConfig={admin.setConfig} />
					<AdminBirthdays config={admin.config} setConfig={admin.setConfig} />
				</>
			) : null}
		</ConfigForm>
	);
}

function Pools({ config, setConfig }: SectionProps) {
	const toggle = (key: PoolKey, value: string) =>
		setConfig((current) => ({
			...current,
			[key]: toggleValue(current[key], value),
		}));
	return (
		<>
			<section className="rn-panel admin-section">
				<div className="admin-section__heading">
					<div>
						<p className="rn-eyebrow">Map pool</p>
						<h2>Maps in rotation</h2>
					</div>
					<span>{config.enabledMapIds.length} enabled</span>
				</div>
				<div className="admin-choice-grid">
					{MAPS.map((map) => (
						<label className="admin-choice" key={map.id}>
							<input
								checked={config.enabledMapIds.includes(map.id)}
								onChange={() => toggle("enabledMapIds", map.id)}
								type="checkbox"
							/>
							<span>
								<strong>{map.label}</strong>
								<small>{map.id}</small>
							</span>
						</label>
					))}
				</div>
			</section>
			<AdminCommunityMaps config={config} setConfig={setConfig} />
			<section className="rn-panel admin-section">
				<div className="admin-section__heading">
					<div>
						<p className="rn-eyebrow">Mission pool</p>
						<h2>Stock and AOT routes</h2>
					</div>
					<span>{config.enabledMissionIds.length} enabled</span>
				</div>
				<div className="admin-choice-grid">
					{MVM_MISSIONS.map((mission) => (
						<label className="admin-choice" key={mission.popfile}>
							<input
								checked={config.enabledMissionIds.includes(mission.popfile)}
								onChange={() => toggle("enabledMissionIds", mission.popfile)}
								type="checkbox"
							/>
							<span>
								<strong>{mission.name}</strong>
								<small>
									{mission.mapId} · {mission.waves} waves
								</small>
							</span>
						</label>
					))}
					<AdminWorkshopMissions config={config} setConfig={setConfig} />
					{AOT_ROUTES.map((route) => (
						<label className="admin-choice" key={route.id}>
							<input
								checked={config.enabledAotRouteIds.includes(route.id)}
								onChange={() => toggle("enabledAotRouteIds", route.id)}
								type="checkbox"
							/>
							<span>
								<strong>{route.label}</strong>
								<small>
									{route.mapId} · AOT route · {route.waves} waves
								</small>
							</span>
						</label>
					))}
				</div>
			</section>
		</>
	);
}

/** /admin/season/pools: the maps, workshop maps, missions and AOT routes. */
export function AdminPoolsPage() {
	const admin = useAdminConfig();
	return (
		<ConfigForm admin={admin}>
			{admin.config ? (
				<Pools config={admin.config} setConfig={admin.setConfig} />
			) : null}
		</ConfigForm>
	);
}

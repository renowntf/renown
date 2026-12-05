"use client";

import { env } from "@renown/env/web";
import type { RenownAdminConfig } from "@renown/game-data";
import {
	AOT_ROUTES,
	DEFAULT_ADMIN_CONFIG,
	MAPS,
	MVM_MISSIONS,
} from "@renown/game-data";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";

import { AdminBirthdays } from "@/components/admin/admin-birthdays";
import { AdminChat } from "@/components/admin/admin-chat";
import {
	AdminCommunityMaps,
	AdminWorkshopMissions,
} from "@/components/admin/admin-community-maps";
import { AdminEnlistments } from "@/components/admin/admin-enlistments";
import { AdminSeason } from "@/components/admin/admin-season";
import { AdminServerCap } from "@/components/admin/admin-server-cap";
import { AdminAnnouncements } from "@/components/notifications/admin-announcements";
import { AdminMatchRatings } from "@/components/portal/admin-match-ratings";

function pretty(value: unknown): string {
	return JSON.stringify(value, null, 2);
}

function toggleValue(values: readonly string[], value: string): string[] {
	return values.includes(value)
		? values.filter((entry) => entry !== value)
		: [...values, value];
}

export default function AdminPage() {
	const [config, setConfig] = useState<RenownAdminConfig>(DEFAULT_ADMIN_CONFIG);
	const [contractsText, setContractsText] = useState(
		pretty(DEFAULT_ADMIN_CONFIG.contracts)
	);
	const [mapContractsText, setMapContractsText] = useState(
		pretty(DEFAULT_ADMIN_CONFIG.mapContracts)
	);
	const [seasonContractsText, setSeasonContractsText] = useState(
		pretty(DEFAULT_ADMIN_CONFIG.seasonContracts)
	);
	const [masteryContractsText, setMasteryContractsText] = useState(
		pretty(DEFAULT_ADMIN_CONFIG.masteryContracts)
	);
	const [seasonPassText, setSeasonPassText] = useState(
		pretty(DEFAULT_ADMIN_CONFIG.seasonPassRewards)
	);
	const [duckPassText, setDuckPassText] = useState(
		pretty(DEFAULT_ADMIN_CONFIG.duckPassRewards)
	);
	const [eventText, setEventText] = useState(
		pretty(DEFAULT_ADMIN_CONFIG.featuredEvent)
	);
	const [message, setMessage] = useState("Loading the Season 0 configuration");

	useEffect(() => {
		const controller = new AbortController();
		fetch(new URL("/api/renown/admin/config", env.NEXT_PUBLIC_SERVER_URL), {
			credentials: "include",
			signal: controller.signal,
		})
			.then(async (response) => {
				if (!response.ok) {
					throw new Error(
						response.status === 403
							? "Admin role required"
							: "Could not load configuration"
					);
				}
				const next = (await response.json()) as RenownAdminConfig;
				setConfig(next);
				setContractsText(pretty(next.contracts));
				setMapContractsText(pretty(next.mapContracts));
				setSeasonContractsText(pretty(next.seasonContracts));
				setMasteryContractsText(pretty(next.masteryContracts));
				setSeasonPassText(pretty(next.seasonPassRewards));
				setDuckPassText(pretty(next.duckPassRewards));
				setEventText(pretty(next.featuredEvent));
				setMessage("Season 0 configuration loaded. Nothing changed yet.");
			})
			.catch((error: unknown) => {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				setMessage(
					error instanceof Error
						? error.message
						: "Could not load configuration"
				);
			});
		return () => controller.abort();
	}, []);

	function setPoolValue(
		key: "enabledMapIds" | "enabledMissionIds" | "enabledAotRouteIds",
		value: string
	) {
		setConfig((current) => ({
			...current,
			[key]: toggleValue(current[key], value),
		}));
	}

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		try {
			const next = {
				...config,
				contracts: JSON.parse(contractsText),
				duckPassRewards: JSON.parse(duckPassText),
				featuredEvent: JSON.parse(eventText),
				mapContracts: JSON.parse(mapContractsText),
				masteryContracts: JSON.parse(masteryContractsText),
				seasonContracts: JSON.parse(seasonContractsText),
				seasonPassRewards: JSON.parse(seasonPassText),
			};
			const response = await fetch(
				new URL("/api/renown/admin/config", env.NEXT_PUBLIC_SERVER_URL),
				{
					body: JSON.stringify(next),
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					method: "POST",
				}
			);
			if (!response.ok) {
				throw new Error("Save rejected by the server");
			}
			const saved = (await response.json()) as RenownAdminConfig;
			setConfig(saved);
			setContractsText(pretty(saved.contracts));
			setMapContractsText(pretty(saved.mapContracts));
			setSeasonContractsText(pretty(saved.seasonContracts));
			setMasteryContractsText(pretty(saved.masteryContracts));
			setSeasonPassText(pretty(saved.seasonPassRewards));
			setDuckPassText(pretty(saved.duckPassRewards));
			setEventText(pretty(saved.featuredEvent));
			setMessage("Saved. Playlists and contracts use this configuration now.");
		} catch (error) {
			setMessage(
				error instanceof Error
					? error.message
					: "Save failed. Check each JSON editor."
			);
		}
	}

	return (
		<main className="rn-app rn-admin">
			<header className="rn-admin__head">
				<div>
					<p className="rn-eyebrow">Renown admin</p>
					<h1>Season control room</h1>
					<p className="rn-lede">
						Season 0 is seeded once. After that, every map, mission, contract,
						pass reward and live bonus below is edited here.
					</p>
				</div>
				<a className="rn-btn rn-btn--sm" href="/">
					Back to Play
				</a>
			</header>
			<AdminEnlistments />
			<AdminServerCap />
			<AdminAnnouncements />
			<AdminChat />
			<AdminMatchRatings />
			<form onSubmit={save}>
				<AdminSeason config={config} setConfig={setConfig} />

				<section className="rn-panel admin-section">
					<div className="admin-section__heading">
						<div>
							<p className="rn-eyebrow">Playlist rules</p>
							<h2>Rotation and party limits</h2>
						</div>
					</div>
					<div className="admin-number-grid">
						<label>
							Daily Expeditions
							<input
								max={2}
								min={1}
								onChange={(event) =>
									setConfig((current) => ({
										...current,
										operation: {
											...current.operation,
											dailyExpeditionCount: Number(event.target.value),
										},
									}))
								}
								type="number"
								value={config.operation.dailyExpeditionCount}
							/>
						</label>
						<label>
							Weekly Missions
							<input
								max={5}
								min={1}
								onChange={(event) =>
									setConfig((current) => ({
										...current,
										operation: {
											...current.operation,
											weeklyMissionCount: Number(event.target.value),
										},
									}))
								}
								type="number"
								value={config.operation.weeklyMissionCount}
							/>
						</label>
						<label>
							Minimum mercs
							<input
								max={10}
								min={1}
								onChange={(event) =>
									setConfig((current) => ({
										...current,
										operation: {
											...current.operation,
											minPlayers: Number(event.target.value),
										},
									}))
								}
								type="number"
								value={config.operation.minPlayers}
							/>
						</label>
						<label>
							Maximum mercs
							<input
								max={10}
								min={1}
								onChange={(event) =>
									setConfig((current) => ({
										...current,
										operation: {
											...current.operation,
											maxPlayers: Number(event.target.value),
										},
									}))
								}
								type="number"
								value={config.operation.maxPlayers}
							/>
						</label>
						<label>
							Rotation pool
							<select
								onChange={(event) =>
									setConfig((current) => ({
										...current,
										operation: {
											...current.operation,
											rotationPool: event.target.value as
												| "aot"
												| "mixed"
												| "stock",
										},
									}))
								}
								value={config.operation.rotationPool}
							>
								<option value="mixed">Stock + AOT</option>
								<option value="stock">Stock MvM first</option>
								<option value="aot">AOT routes only</option>
							</select>
						</label>
					</div>
				</section>

				<AdminBirthdays config={config} setConfig={setConfig} />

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
									onChange={() => setPoolValue("enabledMapIds", map.id)}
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
									onChange={() =>
										setPoolValue("enabledMissionIds", mission.popfile)
									}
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
									onChange={() => setPoolValue("enabledAotRouteIds", route.id)}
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

				<div className="admin-editors">
					<label>
						<span>Mission contracts JSON</span>
						<textarea
							onChange={(event) => setContractsText(event.target.value)}
							rows={12}
							value={contractsText}
						/>
					</label>
					<label>
						<span>Map contract assignments JSON</span>
						<textarea
							onChange={(event) => setMapContractsText(event.target.value)}
							rows={8}
							value={mapContractsText}
						/>
					</label>
					<label>
						<span>Season contracts JSON</span>
						<textarea
							onChange={(event) => setSeasonContractsText(event.target.value)}
							rows={8}
							value={seasonContractsText}
						/>
					</label>
					<label>
						<span>Mastery contracts JSON</span>
						<textarea
							onChange={(event) => setMasteryContractsText(event.target.value)}
							rows={8}
							value={masteryContractsText}
						/>
					</label>
					<label>
						<span>Season pass rewards JSON</span>
						<textarea
							onChange={(event) => setSeasonPassText(event.target.value)}
							rows={8}
							value={seasonPassText}
						/>
					</label>
					<label>
						<span>Duck pass rewards JSON</span>
						<textarea
							onChange={(event) => setDuckPassText(event.target.value)}
							rows={8}
							value={duckPassText}
						/>
					</label>
					<label>
						<span>Live bonus event JSON (use null for none)</span>
						<textarea
							onChange={(event) => setEventText(event.target.value)}
							rows={5}
							value={eventText}
						/>
					</label>
				</div>

				<div className="rn-admin__save">
					<p aria-live="polite" role="status">
						{message}
					</p>
					<button className="rn-btn rn-btn--go" type="submit">
						Save configuration
					</button>
				</div>
			</form>
		</main>
	);
}

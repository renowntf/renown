"use client";

import { env } from "@renown/env/web";
import type { RenownAdminConfig } from "@renown/game-data";
import {
	AOT_ROUTES,
	DEFAULT_ADMIN_CONFIG,
	MAPS,
	MVM_MISSIONS,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
	workshopCredit,
} from "@renown/game-data";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";

import { ENLIST_REGIONS } from "@/components/enlistment";

import "../../styles/enlist.css";

/** What the API counts on the enlistment list. */
type EnlistmentSummary = {
	byDay: { count: number; day: string }[];
	byRegion: Record<string, number>;
	total: number;
	withEmail: number;
	withSteam: number;
};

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
	const [enlistments, setEnlistments] = useState<EnlistmentSummary | null>(
		null
	);

	// Who signed up before the servers open. The panel stays away when the
	// answer is missing: an older API, or an account without the admin role.
	useEffect(() => {
		const controller = new AbortController();
		fetch(
			new URL("/api/renown/admin/enlistments", env.NEXT_PUBLIC_SERVER_URL),
			{
				credentials: "include",
				signal: controller.signal,
			}
		)
			.then(async (response) => {
				const summary = response.ok
					? ((await response.json()) as Partial<EnlistmentSummary>)
					: null;
				if (
					summary &&
					typeof summary.total === "number" &&
					summary.byRegion &&
					Array.isArray(summary.byDay)
				) {
					setEnlistments(summary as EnlistmentSummary);
				}
			})
			.catch(() => undefined);
		return () => controller.abort();
	}, []);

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

	// A Workshop map goes in or out of the rotation with all its missions.
	function setWorkshopMap(mapId: string, enabled: boolean) {
		const popfiles = WORKSHOP_MISSIONS.filter(
			(mission) => mission.mapId === mapId
		).map((mission) => mission.popfile);
		setConfig((current) => {
			const maps = current.enabledMapIds.filter((id) => id !== mapId);
			const missions = current.enabledMissionIds.filter(
				(id) => !popfiles.includes(id)
			);
			return {
				...current,
				enabledMapIds: enabled ? [...maps, mapId] : maps,
				enabledMissionIds: enabled ? [...missions, ...popfiles] : missions,
			};
		});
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
			{enlistments ? (
				<section className="rn-panel admin-section">
					<div className="admin-section__heading">
						<div>
							<p className="rn-eyebrow">Before the servers open</p>
							<h2>Enlistment list</h2>
						</div>
						<a
							className="rn-btn rn-btn--sm"
							href={new URL(
								"/api/renown/admin/enlistments?format=csv",
								env.NEXT_PUBLIC_SERVER_URL
							).toString()}
						>
							Notice list (CSV)
						</a>
					</div>
					<ul className="admin-enlist">
						<li>
							<b>{enlistments.total}</b>Enlisted
						</li>
						<li>
							<b>{enlistments.withSteam}</b>With Steam
						</li>
						<li>
							<b>{enlistments.withEmail}</b>Want an email
						</li>
						<li>
							<b>{enlistments.byDay.at(-1)?.count ?? 0}</b>Today (UTC)
						</li>
						{ENLIST_REGIONS.map((region) => (
							<li key={region.id}>
								<b>{enlistments.byRegion[region.id] ?? 0}</b>
								{region.label}
							</li>
						))}
						<li>
							<b>{enlistments.byRegion.unset ?? 0}</b>No region yet
						</li>
					</ul>
				</section>
			) : null}
			<form onSubmit={save}>
				<section className="rn-panel admin-section">
					<div className="admin-section__heading">
						<div>
							<p className="rn-eyebrow">Season</p>
							<h2>{config.season.label}</h2>
						</div>
						<label htmlFor="end-date">
							End date
							<input
								id="end-date"
								onChange={(event) =>
									setConfig((current) => ({
										...current,
										season: {
											...current.season,
											endDate: event.target.value || null,
										},
									}))
								}
								type="date"
								value={config.season.endDate ?? ""}
							/>
						</label>
					</div>
				</section>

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

				<section className="rn-panel admin-section">
					<div className="admin-section__heading">
						<div>
							<p className="rn-eyebrow">Steam Workshop</p>
							<h2>Community maps</h2>
						</div>
						<span>
							{
								WORKSHOP_MAPS.filter((map) =>
									config.enabledMapIds.includes(map.id)
								).length
							}{" "}
							of {WORKSHOP_MAPS.length} enabled
						</span>
					</div>
					<div className="admin-choice-grid">
						{WORKSHOP_MAPS.map((map) => (
							<label className="admin-choice" key={map.id}>
								<input
									checked={config.enabledMapIds.includes(map.id)}
									onChange={(event) =>
										setWorkshopMap(map.id, event.target.checked)
									}
									type="checkbox"
								/>
								<span>
									<strong>{map.label}</strong>
									<small>
										{map.id} ·{" "}
										{
											WORKSHOP_MISSIONS.filter(
												(mission) => mission.mapId === map.id
											).length
										}{" "}
										missions {workshopCredit(map.authors)}
									</small>
								</span>
							</label>
						))}
					</div>
				</section>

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
						{WORKSHOP_MISSIONS.filter((mission) =>
							config.enabledMapIds.includes(mission.mapId)
						).map((mission) => (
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
										{mission.mapId} · Workshop · {mission.waves} waves
									</small>
								</span>
							</label>
						))}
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
